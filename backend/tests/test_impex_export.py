from pathlib import Path
import uuid

from fastapi.testclient import TestClient

from app.auth import hash_password
from app.database import get_connection, init_db
from app.main import app

init_db()
client = TestClient(app)


def _login_as(username: str, password: str, role: str):
    conn = get_connection()
    existing = conn.execute(
        "SELECT id FROM users WHERE username = ?", (username,)
    ).fetchone()
    if not existing:
        now = "2026-12-11T00:00:00+00:00"
        conn.execute(
            """
            INSERT INTO users (
                id, username, password_hash, role, full_name, company_name, email, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                f"USR-{uuid.uuid4().hex[:12]}",
                username,
                hash_password(password),
                role,
                username,
                "PRAMAAN Test",
                f"{username}@pramaan.test",
                now,
                now,
            ),
        )
        conn.commit()
    conn.close()
    conn.close()
    response = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200
    return response.json()


def test_export_gating_approval_and_pdf_json_generation():
    owner = client.post(
        "/api/v1/auth/login",
        json={"username": "exporter-test", "password": "secure-password-123"},
    ).json()
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    intake = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "Exporter: Test Textiles Pvt Ltd, Exporter category: Manufacturer Exporter, "
                "IEC: ABCDE1234F, LUT, Domestic inputs, Exporting 1000 pcs knitted "
                "cotton t-shirts from India to Germany INR 200000, shipment date 2026-12-18"
            )
        },
        headers=owner_headers,
    ).json()
    shp_id = intake["shipment"]["shipment_id"]
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"username": "exporter-test", "password": "secure-password-123"},
    )
    assert login_resp.status_code == 200
    client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shp_id, "hs_code": "61091000", "confirmed_by": "qa"},
        headers=owner_headers,
    )

    # Assemble passport
    p_resp = client.get(f"/api/v1/passport/{shp_id}", headers=owner_headers)
    assert p_resp.status_code == 200
    assert p_resp.json()["approval_status"] == "pending"

    # Export before approval must be gated (403)
    gated_json = client.get(
        f"/api/v1/passport/{shp_id}/export/json", headers=owner_headers
    )
    assert gated_json.status_code == 403

    # Approve passport
    reviewer = _login_as(
        "passport-reviewer", "reviewer-password-123", "Compliance Reviewer"
    )
    app_resp = client.post(
        f"/api/v1/passport/{shp_id}/approve",
        json={"actor": "attacker-selected-name", "decision": "APPROVE", "notes": "Verified"},
        headers={"Authorization": f"Bearer {reviewer['access_token']}"},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["approval_status"] == "approved"
    assert app_resp.json()["approved_by"] == "passport-reviewer"
    assert any(
        entry["action"] == "PASSPORT_APPROVED"
        and entry["actor"] == "passport-reviewer"
        for entry in app_resp.json()["audit_log"]
    )

    # Export JSON & PDF now succeed
    json_resp = client.get(
        f"/api/v1/passport/{shp_id}/export/json", headers=owner_headers
    )
    assert json_resp.status_code == 200
    assert "pramaan_audit_meta" in json_resp.json()["payload"]
    assert Path(json_resp.json()["file_path"]).exists()

    pdf_resp = client.get(
        f"/api/v1/passport/{shp_id}/export/pdf", headers=owner_headers
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"


def test_approval_is_blocked_until_required_compliance_details_are_present():
    owner = client.post(
        "/api/v1/auth/login",
        json={"username": "exporter-test", "password": "secure-password-123"},
    ).json()
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    intake = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "Exporting 1000 pcs knitted cotton t-shirts to Germany INR 200000, "
                "shipment date 2026-12-18"
            )
        },
        headers=owner_headers,
    ).json()
    shipment_id = intake["shipment"]["shipment_id"]
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "exporter-test", "password": "secure-password-123"},
    )
    assert login.status_code == 200
    confirm = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment_id, "hs_code": "61091000"},
        headers=owner_headers,
    )
    assert confirm.status_code == 200
    assert (
        client.get(f"/api/v1/passport/{shipment_id}", headers=owner_headers).status_code
        == 200
    )

    reviewer = _login_as(
        "passport-reviewer", "reviewer-password-123", "Compliance Reviewer"
    )
    approval = client.post(
        f"/api/v1/passport/{shipment_id}/approve",
        json={"actor": "forged-reviewer", "decision": "APPROVE"},
        headers={"Authorization": f"Bearer {reviewer['access_token']}"},
    )
    assert approval.status_code == 400
    assert "exporter_name" in approval.json()["detail"]


def test_missing_shipment_date_is_allowed_on_draft_but_blocks_final_approval():
    owner = _login_as("date-draft-owner", "secure-password-123", "Exporter")
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    reviewer = _login_as(
        "date-draft-reviewer", "reviewer-password-123", "Compliance Reviewer"
    )
    reviewer_headers = {"Authorization": f"Bearer {reviewer['access_token']}"}

    intake = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "500 PCS cotton shirts from India to Germany"},
        headers=owner_headers,
    )
    assert intake.status_code == 200
    shipment = intake.json()["shipment"]
    assert shipment["status"] == "draft"
    assert shipment["shipment_date"] is None

    attributes = client.patch(
        f"/api/v1/intake/{shipment['shipment_id']}",
        json={"classification_attributes": {"construction": "knitted"}},
        headers=owner_headers,
    )
    assert attributes.status_code == 200

    confirmation = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment["shipment_id"], "hs_code": "61091000"},
        headers=owner_headers,
    )
    assert confirmation.status_code == 200

    assessment = client.get(
        f"/api/v1/passport/{shipment['shipment_id']}", headers=owner_headers
    )
    assert assessment.status_code == 200
    assert "Provide a shipment date" in assessment.json()["approval_requirements"]

    approval = client.post(
        f"/api/v1/passport/{shipment['shipment_id']}/approve",
        json={"actor": "reviewer", "decision": "APPROVE"},
        headers=reviewer_headers,
    )
    assert approval.status_code == 400
    assert "Provide a shipment date" in approval.json()["detail"]


def test_backend_approval_checks_missing_conflicting_and_unverified_values():
    owner = _login_as("approval-owner", "secure-password-123", "Exporter")
    owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
    reviewer = _login_as(
        "approval-reviewer", "reviewer-password-123", "Compliance Reviewer"
    )
    reviewer_headers = {"Authorization": f"Bearer {reviewer['access_token']}"}
    other_owner = _login_as("approval-other", "secure-password-123", "Exporter")
    other_headers = {"Authorization": f"Bearer {other_owner['access_token']}"}

    intake = client.post(
        "/api/v1/intake/parse",
        data={
            "prompt": (
                "500 PCS cotton shirts from Tirupur to Germany, FOB INR 250000, "
                "shipment date 2026-12-18"
            )
        },
        headers=owner_headers,
    )
    assert intake.status_code == 200
    shipment_id = intake.json()["shipment"]["shipment_id"]
    attributes = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={"classification_attributes": {"construction": "knitted"}},
        headers=owner_headers,
    )
    assert attributes.status_code == 200
    confirmation = client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shipment_id, "hs_code": "61091000"},
        headers=owner_headers,
    )
    assert confirmation.status_code == 200
    assert client.get(
        f"/api/v1/passport/{shipment_id}", headers=other_headers
    ).status_code == 404

    assessment = client.get(
        f"/api/v1/passport/{shipment_id}", headers=owner_headers
    )
    assert assessment.status_code == 200
    initial_requirements = assessment.json()["approval_requirements"]
    assert any("exporter_name" in item for item in initial_requirements)
    assert "Confirm the inferred origin country" in initial_requirements

    blocked = client.post(
        f"/api/v1/passport/{shipment_id}/approve",
        json={"actor": "forged", "decision": "APPROVE"},
        headers=reviewer_headers,
    )
    assert blocked.status_code == 400
    assert "Confirm the inferred origin country" in blocked.json()["detail"]

    updated = client.patch(
        f"/api/v1/intake/{shipment_id}",
        json={
            "exporter_name": "Tirupur Cotton Exports",
            "exporter_type": "Manufacturer Exporter",
            "iec_code": "ABCDE1234F",
            "gst_route": "LUT",
            "input_sourcing": "Domestic",
        },
        headers=owner_headers,
    )
    assert updated.status_code == 200
    confirmed_origin = client.post(
        f"/api/v1/intake/{shipment_id}/confirm-origin-country",
        headers=owner_headers,
    )
    assert confirmed_origin.status_code == 200

    refreshed_assessment = client.get(
        f"/api/v1/passport/{shipment_id}", headers=owner_headers
    )
    assert refreshed_assessment.status_code == 200
    assert refreshed_assessment.json()["approval_requirements"] == []

    approved = client.post(
        f"/api/v1/passport/{shipment_id}/approve",
        json={"actor": "forged", "decision": "APPROVE", "notes": "review complete"},
        headers=reviewer_headers,
    )
    assert approved.status_code == 200
    assert approved.json()["approval_status"] == "approved"
    assert approved.json()["approved_by"] == "approval-reviewer"

    other_user_approval = client.post(
        f"/api/v1/passport/{shipment_id}/approve",
        json={"actor": "attacker", "decision": "APPROVE"},
        headers=other_headers,
    )
    assert other_user_approval.status_code == 403

    conn = get_connection()
    stored = conn.execute(
        "SELECT status, twin_json FROM shipments WHERE id = ?", (shipment_id,)
    ).fetchone()
    audit = conn.execute(
        """
        SELECT actor, action FROM audit_logs
        WHERE shipment_id = ? AND action = 'PASSPORT_APPROVED'
        ORDER BY id DESC LIMIT 1
        """,
        (shipment_id,),
    ).fetchone()
    conn.close()
    assert stored["status"] == "approved"
    assert '"status":"approved"' in stored["twin_json"]
    assert audit["actor"] == "approval-reviewer"
