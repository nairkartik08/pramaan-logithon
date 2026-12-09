import fitz  # PyMuPDF
from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


init_db()
client = TestClient(app)


def test_prompt_intake_and_missing_slots():
    resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 1000 pcs knitted cotton t-shirts to Germany for INR 450000"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["shipment"]["confirmed_hs8"] is None
    assert body["shipment"]["hs_confirmed"] is False
    assert body["shipment"]["destination_country"] == "DE"
    assert "iec_code" in body["missing_fields"]
    assert len(body["slot_questions"]) >= 1
    assert len(body["hs_candidates"]) >= 1


def test_pdf_intake_preserves_upload():
    pdf_bytes = _make_pdf_bytes(
        "Exporter: Alpha Textiles Pvt Ltd\nIEC: ABCDE1234F\n500 pcs woven cotton shirts to USA INR 320000 LUT Manufacturer Domestic"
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


def test_ambiguous_cotton_shirt_disambiguation():
    resp = client.post(
        "/api/v1/hs/classify",
        json={"shipment_id": "SHP-TEST01", "product_description": "cotton shirt for men"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["disambiguation_prompt"] is not None
    assert body["escalate_to_expert"] is True


def test_scomet_escalation():
    resp = client.post(
        "/api/v1/hs/classify",
        json={
            "shipment_id": "SHP-TEST02",
            "product_description": "dual-use SCOMET nuclear valve assembly",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["escalate_to_expert"] is True
    assert "SCOMET" in (body["escalation_reason"] or "")


def test_hs_confirmation_locks_confirmed_hs8():
    intake_resp = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 500 pcs knitted cotton t-shirts to Germany INR 250000"},
    )
    shipment_id = intake_resp.json()["shipment"]["shipment_id"]

    confirm_resp = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment_id, "hs_code": "61091000", "confirmed_by": "qa_tester"},
    )
    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["confirmed_hs8"] == "61091000"
    assert confirmed["hs_confirmed"] is True
    assert confirmed["status"] == "hs_confirmed"
