import fitz  # PyMuPDF
import json
import os
from pathlib import Path
from fastapi.testclient import TestClient

os.environ.setdefault("JWT_SECRET", "test-only-secret-change-in-production")
os.environ.setdefault("JWT_EXPIRE_MINUTES", "30")

from app.database import init_db
from app.main import app
from app.database import get_connection
from app.auth import hash_password
from app.auth import AuthUser, create_access_token
from jose import jwt
from app.config import settings


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


init_db()
client = TestClient(app)


def _login(username: str, password: str, role: str):
    conn = get_connection()
    row = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        now = "2026-12-11T00:00:00+00:00"
        conn.execute(
            """
            INSERT INTO users (
                id, username, password_hash, role, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 1, ?, ?)
            """,
            (
                f"USR-{username.upper()}",
                username,
                hash_password(password),
                role,
                now,
                now,
            ),
        )
        conn.commit()
    conn.close()
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()


def test_prompt_intake_and_missing_slots():
    resp = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "Exporting 1000 pcs knitted cotton t-shirts to Germany for INR 450000, shipment date 2026-12-18"
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["shipment"]["confirmed_hs8"] is None
    assert body["shipment"]["hs_confirmed"] is False
    assert body["shipment"]["destination_country"] == "DE"
    assert "iec_code" in body["missing_fields"]
    assert len(body["slot_questions"]) >= 1
    assert len(body["hs_candidates"]) >= 1


def test_invalid_manual_text_is_rejected_without_creating_shipment():
    conn = get_connection()
    before = conn.execute("SELECT COUNT(*) FROM shipments").fetchone()[0]
    conn.close()
    for prompt in ("Hello, how are you?", "asdf123xyz", "An unrelated essay about holidays."):
        response = client.post("/api/v1/intake/parse", data={"prompt": prompt})
        assert response.status_code == 422
    conn = get_connection()
    after = conn.execute("SELECT COUNT(*) FROM shipments").fetchone()[0]
    conn.close()
    assert after == before


def test_genuine_incomplete_manual_description_is_saved_as_draft():
    response = client.post(
        "/api/v1/intake/parse", data={"prompt": "500 mangoes from India"}
    )
    assert response.status_code == 200
    shipment = response.json()["shipment"]
    assert shipment["status"] == "draft"
    assert shipment["shipment_date"] is None
    assert shipment["quantity"] == 500


def test_contradictory_quantity_description_is_rejected():
    conn = get_connection()
    before = conn.execute("SELECT COUNT(*) FROM shipments").fetchone()[0]
    conn.close()
    response = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "500 kg mangoes, but quantity is 700 kg, shipment to Germany"},
    )
    assert response.status_code == 422
    conn = get_connection()
    after = conn.execute("SELECT COUNT(*) FROM shipments").fetchone()[0]
    conn.close()
    assert after == before


def test_pdf_intake_preserves_upload():
    pdf_bytes = _make_pdf_bytes(
        "Exporter: Alpha Textiles Pvt Ltd\nIEC: ABCDE1234F\n500 pcs woven cotton shirts to USA INR 320000 LUT Manufacturer Exporter Domestic inputs\nShipment date: 2026-12-18"
    )
    resp = client.post(
        "/api/v1/intake/parse",
        files={"file": ("invoice.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["shipment"]["destination_country"] == "US"
    assert body["shipment"]["iec_code"] == "ABCDE1234F"
    assert body["missing_fields"] == []


def test_manual_intake_parses_varied_shipment_descriptions():
    cases = [
        (
            "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18",
            "cotton knit T-shirts",
            5000,
            "PCS",
            "DE",
            5000000,
            "INR",
            "2026-12-18",
        ),
        (
            "2,500 kg fresh Alphonso mangoes from Ratnagiri to Germany, FOB INR 18,50,000, shipment date 18/12/2026",
            "fresh Alphonso mangoes",
            2500,
            "KG",
            "DE",
            1850000,
            "INR",
            "2026-12-18",
        ),
        (
            "400 instantaneous gas water heaters from Pune to UAE, FOB ₹32,00,000, shipment date 18 Dec 2026",
            "instantaneous gas water heaters",
            400,
            "PCS",
            "AE",
            3200000,
            "INR",
            "2026-12-18",
        ),
    ]

    for prompt, product, quantity, unit, destination, amount, currency, shipment_date in cases:
        response = client.post(
            "/api/v1/intake/parse",
            data={"prompt": prompt},
        )
        assert response.status_code == 200
        shipment = response.json()["shipment"]
        assert shipment["product_description"] == product
        assert shipment["quantity"] == quantity
        assert shipment["unit"] == unit
        assert shipment["destination_country"] == destination
        assert shipment["fob_value"] == amount
        assert shipment["fob_currency"] == currency
        assert shipment["shipment_date"] == shipment_date
        assert shipment["origin_country"] == "IN"
        assert shipment["origin_city"] is not None


def test_manual_intake_normalizes_currency_weights_and_payment_terms():
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "Product: dried herbs; Origin: Ahmedabad, India; Destination: France; "
                "Quantity: 1,200 cartons; Net weight: 1.5 MT; Gross weight: 1,700 kg; "
                "FOB value: USD 12,500; Payment terms: D/P; Shipment date: Dec 31, 2026"
            )
        },
    )
    assert response.status_code == 200
    shipment = response.json()["shipment"]
    assert shipment["origin_city"] == "Ahmedabad"
    assert shipment["origin_country_inferred"] is False
    assert shipment["origin_country_verified"] is True
    assert shipment["destination_country"] == "FR"
    assert shipment["quantity"] == 1200
    assert shipment["unit"] == "CARTONS"
    assert shipment["net_weight_kg"] == 1500
    assert shipment["gross_weight_kg"] == 1700
    assert shipment["fob_value"] == 12500
    assert shipment["fob_currency"] == "USD"
    assert shipment["payment_terms"] == "DP"
    assert shipment["incoterm"] == "FOB"
    assert shipment["trade_agreement"] is None
    assert shipment["shipment_date"] == "2026-12-31"


def test_fob_is_an_incoterm_not_a_payment_term():
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "100 cotton shirts from Pune to France, FOB INR 250000, "
                "shipment date 2026-12-18"
            )
        },
    )
    assert response.status_code == 200
    shipment = response.json()["shipment"]
    assert shipment["incoterm"] == "FOB"
    assert shipment["payment_terms"] is None


def test_trade_agreement_is_extracted_and_persisted_separately():
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "500 PCS cotton shirts from Pune to UAE under India-UAE CEPA, "
                "FOB INR 250000, payment terms LC, shipment date 2026-12-18"
            )
        },
    )
    assert response.status_code == 200
    shipment = response.json()["shipment"]
    assert shipment["incoterm"] == "FOB"
    assert shipment["payment_terms"] == "LC"
    assert shipment["trade_agreement"] == "India-UAE CEPA"

    conn = get_connection()
    stored = conn.execute(
        """
        SELECT incoterm, payment_terms, trade_agreement,
               origin_country_inferred, origin_country_verified
        FROM shipments WHERE id = ?
        """,
        (shipment["shipment_id"],),
    ).fetchone()
    conn.close()
    assert stored["incoterm"] == "FOB"
    assert stored["payment_terms"] == "LC"
    assert stored["trade_agreement"] == "India-UAE CEPA"
    assert stored["origin_country_inferred"] == 1
    assert stored["origin_country_verified"] == 0

    other_agreement = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "500 PCS cotton shirts from Pune to Australia, trade agreement: "
                "India-Australia ECTA, FOB INR 250000, shipment date 2026-12-18"
            )
        },
    )
    assert other_agreement.status_code == 200
    assert other_agreement.json()["shipment"]["trade_agreement"] == (
        "India-Australia ECTA"
    )


def test_missing_exporter_details_are_reported_without_defaults():
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "10 cartons of tea from Assam to France, shipment date 2026-12-18"
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["shipment"]["exporter_name"] == ""
    assert body["shipment"]["payment_terms"] is None
    assert body["shipment"]["origin_country_inferred"] is True
    assert body["shipment"]["origin_country_verified"] is False
    assert "exporter_name" in body["missing_fields"]
    assert "iec_code" in body["missing_fields"]


def test_owned_shipment_updates_are_persisted_and_private():
    owner = _login("shipment-owner", "secure-password-123", "Exporter")
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    created = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "20 instantaneous gas water heaters from Pune to UAE, FOB INR 120000, "
                "shipment date 2026-12-18"
            )
        },
        headers=owner_headers,
    )
    assert created.status_code == 200
    shipment_id = created.json()["shipment"]["shipment_id"]
    conn = get_connection()
    conn.execute(
        """
        INSERT INTO assessments (
            id, shipment_id, rule_snapshot_id, passport_json, readiness_score,
            approval_status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
        """,
        (
            f"ASM-{shipment_id}",
            shipment_id,
            "RULE-SNAPSHOT-TEST",
            "{}",
            0,
            "2026-12-18T00:00:00+00:00",
        ),
    )
    conn.commit()
    conn.close()

    other_user = _login("different-owner", "secure-password-123", "Exporter")
    other_headers = {"Authorization": f"Bearer {other_user['access_token']}"}
    assert (
        client.get(f"/api/v1/intake/{shipment_id}", headers=other_headers).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/intake/{shipment_id}",
            json={"exporter_name": "Unauthorized Exporter"},
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/intake/{shipment_id}",
            json={"exporter_name": "Unauthenticated Exporter"},
        ).status_code
        == 401
    )

    updated = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={
            "exporter_name": "Sahyadri Thermal Systems LLP",
            "exporter_type": "Manufacturer Exporter",
            "iec_code": "ABCDE1234F",
            "gst_route": "LUT",
            "input_sourcing": "Domestic",
            "quantity": 20,
            "unit": "NOS",
            "incoterm": "FOB",
            "payment_terms": "LC",
            "trade_agreement": "India-UAE CEPA",
            "fob_value": 120000,
            "fob_currency": "INR",
        },
        headers=owner_headers,
    )
    assert updated.status_code == 200
    result = updated.json()
    assert result["missing_fields"] == []
    assert result["shipment"]["quantity"] == 20
    assert result["shipment"]["unit"] == "NOS"
    assert result["shipment"]["incoterm"] == "FOB"
    assert result["shipment"]["payment_terms"] == "LC"
    assert result["shipment"]["trade_agreement"] == "India-UAE CEPA"

    compliance_update = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={
            "exporter_name": "Sahyadri Thermal Systems LLP",
            "exporter_type": "Manufacturer Exporter",
            "iec_code": "ABCDE1234F",
            "gst_route": "LUT",
            "input_sourcing": "Domestic",
        },
        headers=owner_headers,
    )
    detail_update = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={"quantity": 20, "unit": "NOS", "incoterm": "FOB"},
        headers=owner_headers,
    )
    assert compliance_update.status_code == detail_update.status_code == 200
    assert compliance_update.json()["shipment"]["shipment_id"] == shipment_id
    assert detail_update.json()["shipment"]["shipment_id"] == shipment_id
    assert detail_update.json()["shipment"]["unit"] == "NOS"

    refreshed = client.get(
        f"/api/v1/intake/{shipment_id}", headers=owner_headers
    ).json()
    assert refreshed["shipment"] == result["shipment"]
    assert refreshed["missing_fields"] == []
    owned_list = client.get("/api/v1/intake/shipments", headers=owner_headers)
    assert owned_list.status_code == 200
    assert any(
        record["shipment"]["shipment_id"] == shipment_id
        for record in owned_list.json()
    )
    assert {field["field"] for field in refreshed["required_fields"]} == {
        "exporter_name",
        "exporter_type",
        "iec_code",
        "gst_route",
        "input_sourcing",
    }

    conn = get_connection()
    row = conn.execute(
        """
        SELECT owner_user_id, exporter_name, incoterm, payment_terms,
               trade_agreement, twin_json
        FROM shipments WHERE id = ?
        """,
        (shipment_id,),
    ).fetchone()
    audit = conn.execute(
        """
        SELECT actor, action, details_json FROM audit_logs
        WHERE shipment_id = ? ORDER BY id DESC LIMIT 1
        """,
        (shipment_id,),
    ).fetchone()
    assessment = conn.execute(
        "SELECT approval_status FROM assessments WHERE shipment_id = ?",
        (shipment_id,),
    ).fetchone()
    conn.close()
    persisted_twin = json.loads(row["twin_json"])
    assert row["owner_user_id"] == owner["user"]["id"]
    assert row["exporter_name"] == "Sahyadri Thermal Systems LLP"
    assert row["incoterm"] == "FOB"
    assert row["payment_terms"] == "LC"
    assert row["trade_agreement"] == "India-UAE CEPA"
    assert persisted_twin["quantity"] == 20
    assert persisted_twin["unit"] == "NOS"
    assert persisted_twin["iec_code"] == "ABCDE1234F"
    assert persisted_twin["input_sourcing"] == "Domestic"
    assert audit["actor"] == "shipment-owner"
    assert audit["action"] == "SHIPMENT_UPDATED"
    assert assessment["approval_status"] == "stale"


def test_inferred_origin_confirmation_is_owner_scoped_and_persisted():
    owner = _login("origin-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    created = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "500 PCS cotton shirts to Germany, shipment date 2026-12-18"
        },
        headers=headers,
    )
    assert created.status_code == 200
    shipment_id = created.json()["shipment"]["shipment_id"]
    assert created.json()["shipment"]["origin_country_inferred"] is True
    assert created.json()["shipment"]["origin_country_verified"] is False

    confirmed = client.post(
        f"/api/v1/intake/{shipment_id}/confirm-origin-country",
        headers=headers,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["shipment"]["origin_country_inferred"] is True
    assert confirmed.json()["shipment"]["origin_country_verified"] is True

    conn = get_connection()
    stored = conn.execute(
        """
        SELECT origin_country_inferred, origin_country_verified, twin_json
        FROM shipments WHERE id = ?
        """,
        (shipment_id,),
    ).fetchone()
    audit = conn.execute(
        """
        SELECT action FROM audit_logs
        WHERE shipment_id = ? ORDER BY id DESC LIMIT 1
        """,
        (shipment_id,),
    ).fetchone()
    conn.close()
    assert stored["origin_country_inferred"] == 1
    assert stored["origin_country_verified"] == 1
    assert '"origin_country_verified":true' in stored["twin_json"]
    assert audit["action"] == "ORIGIN_COUNTRY_CONFIRMED"


def test_invoice_and_packing_list_extract_and_preserve_originals():
    invoice = _make_pdf_bytes(
        "Exporter legal name: Alpha Textiles Pvt Ltd\n"
        "Product description: Cotton knit T-shirts\n"
        "Destination: Germany\n"
        "FOB value: INR 5000000\n"
        "IEC: ABCDE1234F\n"
        "Shipment date: 2026-12-18"
    )
    packing_list = _make_pdf_bytes(
        "Product description: Cotton knit T-shirts\n"
        "Quantity: 5000 PCS\n"
        "Net Weight: 1,250 kg\n"
        "Gross Weight: 1,320 kg"
    )
    response = client.post(
        "/api/v1/intake/parse",
        files={
            "commercial_invoice": ("invoice.pdf", invoice, "application/pdf"),
            "packing_list": ("packing-list.pdf", packing_list, "application/pdf"),
        },
    )
    assert response.status_code == 200
    body = response.json()
    shipment = body["shipment"]
    assert shipment["exporter_name"] == "Alpha Textiles Pvt Ltd"
    assert shipment["destination_country"] == "DE"
    assert shipment["quantity"] == 5000
    assert shipment["unit"] == "PCS"
    assert shipment["net_weight_kg"] == 1250
    assert shipment["gross_weight_kg"] == 1320
    assert shipment["fob_value"] == 5000000
    assert shipment["fob_currency"] == "INR"

    conn = get_connection()
    rows = conn.execute(
        "SELECT doc_type, stored_path FROM shipment_documents WHERE shipment_id = ?",
        (shipment["shipment_id"],),
    ).fetchall()
    conn.close()
    assert {row["doc_type"] for row in rows} == {
        "commercial_invoice",
        "packing_list",
    }
    assert {Path(row["stored_path"]).read_bytes() for row in rows} == {
        invoice,
        packing_list,
    }


def test_manual_values_win_and_conflicts_are_returned():
    invoice = _make_pdf_bytes(
        "Product description: Cotton knit T-shirts\n"
        "Destination: Germany\n"
        "FOB value: INR 5000000\n"
        "Shipment date: 2026-12-18"
    )
    packing_list = _make_pdf_bytes("Quantity: 5000 PCS\nNet Weight: 1250 kg")
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "4,500 cotton knit T-shirts from Tirupur to Germany, FOB ₹49,00,000, shipment date 2026-12-18"
        },
        files={
            "commercial_invoice": ("invoice.pdf", invoice, "application/pdf"),
            "packing_list": ("packing-list.pdf", packing_list, "application/pdf"),
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["shipment"]["quantity"] == 4500
    assert body["shipment"]["fob_value"] == 4900000
    assert any(conflict["field"] == "quantity" for conflict in body["extraction_conflicts"])
    assert any(conflict["field"] == "fob_value" for conflict in body["extraction_conflicts"])


def test_invoice_and_packing_list_can_be_added_to_an_existing_shipment():
    owner = _login("pdf-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    created = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "5000 PCS cotton knit T-shirts from Tirupur to Germany, "
                "FOB INR 5000000, shipment date 2026-12-18"
            )
        },
        headers=headers,
    )
    assert created.status_code == 200
    shipment_id = created.json()["shipment"]["shipment_id"]

    invoice = _make_pdf_bytes(
        "Invoice No: INV-2026-001\n"
        "Invoice Date: 2026-11-20\n"
        "Exporter legal name: Kaveri Knitwear Exports Pvt Ltd\n"
        "Importer: Berlin Textile GmbH\n"
        "Importer Country: Germany\n"
        "Product description: Cotton knit T-shirts\n"
        "Quantity: 5100 PCS\n"
        "Destination: Germany\n"
        "FOB value: INR 5000000"
    )
    invoice_result = client.post(
        f"/api/v1/intake/{shipment_id}/documents",
        files={"commercial_invoice": ("invoice.pdf", invoice, "application/pdf")},
        headers=headers,
    )
    assert invoice_result.status_code == 200
    invoice_twin = invoice_result.json()["shipment"]
    assert invoice_twin["shipment_id"] == shipment_id
    assert invoice_twin["quantity"] == 5000
    assert invoice_twin["invoice_number"] == "INV-2026-001"
    assert invoice_twin["invoice_date"] == "2026-11-20"
    assert invoice_twin["importer_name"] == "Berlin Textile GmbH"
    assert invoice_twin["importer_country"] == "DE"
    assert any(
        conflict["field"] == "quantity"
        for conflict in invoice_twin["extraction_conflicts"]
    )

    packing_list = _make_pdf_bytes(
        "Product description: Cotton knit T-shirts\n"
        "Quantity: 5000 PCS\n"
        "Net Weight: 1250 kg\n"
        "Gross Weight: 1320 kg"
    )
    packing_result = client.post(
        f"/api/v1/intake/{shipment_id}/documents",
        files={"packing_list": ("packing-list.pdf", packing_list, "application/pdf")},
        headers=headers,
    )
    assert packing_result.status_code == 200
    packed_twin = packing_result.json()["shipment"]
    assert packed_twin["shipment_id"] == shipment_id
    assert packed_twin["quantity"] == 5000
    assert packed_twin["net_weight_kg"] == 1250
    assert packed_twin["gross_weight_kg"] == 1320
    assert len(packed_twin["source_documents"]) == 2
    assert len(packed_twin["extraction_conflicts"]) == 1

    other_user = _login("pdf-other-owner", "secure-password-123", "Exporter")
    other_headers = {"Authorization": f"Bearer {other_user['access_token']}"}
    assert (
        client.post(
            f"/api/v1/intake/{shipment_id}/documents",
            files={"packing_list": ("other.pdf", packing_list, "application/pdf")},
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/intake/{shipment_id}/documents",
            files={"packing_list": ("other.pdf", packing_list, "application/pdf")},
        ).status_code
        == 401
    )

    refreshed = client.get(
        f"/api/v1/intake/{shipment_id}", headers=headers
    ).json()["shipment"]
    assert refreshed["extraction_conflicts"] == packed_twin["extraction_conflicts"]
    assert refreshed["source_documents"] == packed_twin["source_documents"]

    correction = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={"quantity": 5100},
        headers=headers,
    )
    assert correction.status_code == 200
    assert correction.json()["shipment"]["quantity"] == 5100
    assert correction.json()["shipment"]["extraction_conflicts"] == []
    assert (
        correction.json()["shipment"]["field_sources"]["quantity"]
        == "User correction"
    )

    conn = get_connection()
    rows = conn.execute(
        "SELECT original_filename, stored_path FROM shipment_documents WHERE shipment_id = ?",
        (shipment_id,),
    ).fetchall()
    conn.close()
    assert len(rows) == 2
    assert {Path(row["stored_path"]).read_bytes() for row in rows} == {
        invoice,
        packing_list,
    }


def test_scanned_pdf_is_not_misreported_as_ocr_supported():
    scanned_pdf = _make_pdf_bytes("")
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "500 PCS cotton shirts from India to Germany, FOB INR 250000, "
                "shipment date 2026-12-18"
            )
        },
        files={
            "commercial_invoice": (
                "scanned-invoice.pdf",
                scanned_pdf,
                "application/pdf",
            )
        },
    )
    assert response.status_code == 200
    assert any(
        "no readable text" in warning.lower() or "ocr" in warning.lower()
        for warning in response.json()["shipment"]["extraction_warnings"]
    )


def test_invalid_shipment_date_is_rejected_and_missing_date_saves_draft():
    invalid = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "500 PCS cotton shirts to Germany, shipment date 31/13/2026"},
    )
    missing = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "500 PCS cotton shirts to Germany"},
    )
    assert invalid.status_code == 422
    assert "Invalid shipment date" in invalid.json()["detail"]
    assert missing.status_code == 200
    shipment = missing.json()["shipment"]
    assert shipment["status"] == "draft"
    assert shipment["shipment_date"] is None

    conn = get_connection()
    stored = conn.execute(
        "SELECT shipment_date FROM shipments WHERE id = ?",
        (shipment["shipment_id"],),
    ).fetchone()
    conn.close()
    assert stored["shipment_date"] is None


def test_selected_date_overrides_prompt_and_is_persisted():
    response = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "500 PCS cotton shirts to Germany, shipment date 2026-12-18",
            "shipment_date": "2026-12-20",
        },
    )
    assert response.status_code == 200
    body = response.json()
    shipment = body["shipment"]
    assert shipment["shipment_date"] == "2026-12-20"
    assert any(
        conflict["field"] == "shipment_date"
        and conflict["value_a"] == "2026-12-18"
        and conflict["value_b"] == "2026-12-20"
        and conflict["message"]
        == "The selected shipment date overrides the date in the description."
        for conflict in body["extraction_conflicts"]
    )
    assert any(
        "selected date is used" in warning
        for warning in body["extraction_warnings"]
    )

    conn = get_connection()
    stored = conn.execute(
        "SELECT shipment_date, twin_json FROM shipments WHERE id = ?",
        (shipment["shipment_id"],),
    ).fetchone()
    conn.close()
    assert stored["shipment_date"] == "2026-12-20"
    assert '"shipment_date":"2026-12-20"' in stored["twin_json"]


def test_new_intake_response_does_not_reuse_previous_shipment():
    first = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "400 gas water heaters from Pune to UAE, FOB INR 3200000, shipment date 2026-12-18"
        },
    ).json()["shipment"]
    second = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": "5000 cotton knit T-shirts from Tirupur to Germany, FOB INR 5000000, shipment date 2026-12-20"
        },
    ).json()["shipment"]

    assert first["shipment_id"] != second["shipment_id"]
    assert second["product_description"] == "cotton knit T-shirts"
    assert second["origin_city"] == "Tirupur"
    assert second["destination_country"] == "DE"
    assert second["quantity"] == 5000
    assert second["shipment_date"] == "2026-12-20"


def test_ambiguous_cotton_shirt_disambiguation():
    login = _login("hs-apparel-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    shipment = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "500 cotton shirts for men from India to Germany, shipment date 2026-12-18"},
        headers=headers,
    ).json()["shipment"]
    resp = client.post(
        "/api/v1/hs/classify",
        json={"shipment_id": shipment["shipment_id"]},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["disambiguation_prompt"] is not None
    assert body["escalate_to_expert"] is True


def test_scomet_escalation():
    login = _login("hs-scomet-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    shipment = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 100 dual-use SCOMET nuclear valves from India to Germany"},
        headers=headers,
    ).json()["shipment"]
    resp = client.post(
        "/api/v1/hs/classify",
        json={"shipment_id": shipment["shipment_id"]},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["escalate_to_expert"] is True
    assert "SCOMET" in (body["escalation_reason"] or "")


def test_heater_classification_uses_saved_text_and_never_returns_apparel():
    login = _login("hs-heater-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    created = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "400 instantaneous gas water heaters from Pune to UAE, shipment date 2026-12-18"},
        headers=headers,
    ).json()["shipment"]
    classified = client.post(
        "/api/v1/hs/classify",
        json={"shipment_id": created["shipment_id"], "product_description": "cotton shirts"},
        headers=headers,
    )
    assert classified.status_code == 200
    body = classified.json()
    assert body["candidates"]
    assert {candidate["hs_code"] for candidate in body["candidates"]} == {"84191110"}
    assert all("apparel" not in candidate["description"].lower() for candidate in body["candidates"])
    assert all("knit" not in question["question"].lower() for question in body["attribute_questions"])
    assert [question["field"] for question in body["attribute_questions"]] == ["end_use"]

    saved = client.patch(
        f"/api/v1/intake/{created['shipment_id']}",
        json={"classification_attributes": {"end_use": "domestic"}},
        headers=headers,
    )
    assert saved.status_code == 200
    refreshed = client.get(f"/api/v1/intake/{created['shipment_id']}", headers=headers).json()
    assert refreshed["shipment"]["classification_attributes"] == {"end_use": "domestic"}
    classified_again = client.post(
        "/api/v1/hs/classify", json={"shipment_id": created["shipment_id"]}, headers=headers
    ).json()
    assert classified_again["attribute_questions"] == []


def test_incompatible_master_hs_code_rejected_for_shipment():
    login = _login("hs-mismatch-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    shipment = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "400 instantaneous gas water heaters from Pune to UAE, shipment date 2026-12-18"},
        headers=headers,
    ).json()["shipment"]
    response = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment["shipment_id"], "hs_code": "61091000"},
        headers=headers,
    )
    assert response.status_code == 400
    assert "not compatible" in response.json()["detail"]


def test_hs_confirmation_locks_confirmed_hs8():
    login = _login("exporter-test", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    intake_resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 500 pcs knitted cotton t-shirts to Germany INR 250000, shipment date 2026-12-18"},
        headers=headers,
    )
    shipment_id = intake_resp.json()["shipment"]["shipment_id"]

    confirm_resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment_id, "hs_code": "61091000", "confirmed_by": "qa_tester"},
        headers=headers,
    )
    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["confirmed_hs8"] == "61091000"
    assert confirmed["hs_confirmed"] is True
    assert confirmed["status"] == "hs_confirmed"


def test_hs_override_requires_authenticated_reviewer():
    intake_resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 500 pcs knitted cotton t-shirts to Germany INR 250000, shipment date 2026-12-18"},
    )
    shipment_id = intake_resp.json()["shipment"]["shipment_id"]

    login = _login("exporter-test", "secure-password-123", "Exporter")
    confirm_resp = client.post(
        "/api/v1/hs/confirm",
        json={
            "shipment_id": shipment_id,
            "hs_code": "99999999",
            "confirmed_by": "Compliance Reviewer",
            "override": True,
        },
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )

    assert confirm_resp.status_code == 403


def test_unauthenticated_hs_confirmation_is_rejected():
    resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": "missing", "hs_code": "61091000"},
    )
    assert resp.status_code == 401


def test_invalid_login_credentials_are_rejected():
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": "missing-user", "password": "wrong-password"},
    )
    assert resp.status_code == 401


def test_invalid_jwt_is_rejected():
    resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": "missing", "hs_code": "61091000"},
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert resp.status_code == 401


def test_expired_jwt_is_rejected():
    expired_payload = {
        "sub": "expired-test",
        "user_id": "expired-test",
        "role": "Exporter",
        "iat": 0,
        "exp": 1,
        "iss": settings.JWT_ISSUER,
        "aud": "pramaan-api",
    }
    expired_token = jwt.encode(
        expired_payload,
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )
    resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": "missing", "hs_code": "61091000"},
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert resp.status_code == 401


def test_compliance_reviewer_can_authorize_override():
    intake_resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 500 pcs nuclear dual-use equipment, shipment date 2026-12-18"},
    )
    shipment_id = intake_resp.json()["shipment"]["shipment_id"]
    login = _login("reviewer-test", "reviewer-password-123", "Compliance Reviewer")

    confirm_resp = client.post(
        "/api/v1/hs/confirm",
        json={
            "shipment_id": shipment_id,
            "hs_code": "84191110",
            "confirmed_by": "attacker-selected-name",
            "override": True,
        },
        headers={"Authorization": f"Bearer {login['access_token']}"},
    )

    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["confirmed_hs8"] == "84191110"
    assert confirmed["hs_confirmed"] is True

    conn = get_connection()
    audit = conn.execute(
        "SELECT actor, details_json FROM audit_logs WHERE shipment_id = ? ORDER BY id DESC LIMIT 1",
        (shipment_id,),
    ).fetchone()
    conn.close()
    assert audit["actor"] == "reviewer-test"


def test_schedule_hs_classification_and_pdf_table_extraction():
    owner = _login("hs-sink-owner", "secure-password-123", "Exporter")
    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    prompt = (
        "Exporter Legal Name: Aarav Engineering Exports Pvt Ltd, IEC: AABCA7824K, "
        "Exporter Category: Manufacturer Exporter, GST Route: LUT, Input Sourcing: Domestic, "
        "Product: Stainless steel kitchen sinks, HS Code: 73241000, Quantity: 1200 PCS, "
        "Origin: Ahmedabad, India (IN), Destination: Dubai, UAE (AE), FOB Value: ₹42,00,000, "
        "Incoterm: FOB, Payment Terms: LC, Trade Agreement: India-UAE CEPA, "
        "Shipment Date: 2026-12-28, Invoice Number: AEE-2026-089, Invoice Date: 2026-12-12, "
        "Importer: Emirates Kitchen Solutions LLC, Importer Country: UAE (AE)."
    )
    invoice_pdf = _make_pdf_bytes(
        "Commercial Invoice\n"
        "Exporter\nAarav Engineering Exports Pvt Ltd\nIEC: AABCA7824K\n"
        "Invoice No. & Date\nAEE-2026-089 | 12-12-2026\nShipment date: 28-12-2026\n"
        "Consignee\nEmirates Kitchen Solutions LLC\nCountry of Final destination\nUAE (AE)\n"
        "120 CARTONS\n10 PCS / carton\nStainless steel kitchen sinks\nHS CODE: 73241000\n"
        "Total Quantity: 1200 PCS\nTotal INR\n4200000.00\n"
        "Exporter Category: Manufacturer Exporter (DTA)\nGST Route: LUT | Input Sourcing: Domestic"
    )
    intake_resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": prompt},
        files={"commercial_invoice": ("invoice.pdf", invoice_pdf, "application/pdf")},
        headers=headers,
    )
    assert intake_resp.status_code == 200
    body = intake_resp.json()
    shipment = body["shipment"]
    assert shipment["destination_country"] == "AE"
    assert shipment["origin_city"] == "Ahmedabad"
    assert shipment["importer_name"] == "Emirates Kitchen Solutions LLC"
    assert shipment["hs_code"] == "73241000"
    assert shipment["hs_confirmed"] is False
    assert any(c["hs_code"] == "73241000" for c in body["hs_candidates"])

    classify_resp = client.post(
        "/api/v1/hs/classify",
        json={"shipment_id": shipment["shipment_id"]},
        headers=headers,
    )
    assert classify_resp.status_code == 200
    assert classify_resp.json()["candidates"][0]["hs_code"] == "73241000"

    confirm_resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment["shipment_id"], "hs_code": "73241000"},
        headers=headers,
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["confirmed_hs8"] == "73241000"
    assert confirm_resp.json()["hs_confirmed"] is True

