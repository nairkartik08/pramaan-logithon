from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import app


@pytest.fixture()
def isolated_client(tmp_path, monkeypatch):
    db_file = tmp_path / "phase2_3.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    monkeypatch.setattr(settings, "DEMO_CACHE", True)
    init_db(db_file)
    return TestClient(app)


def test_policy_lifecycle_create_verify_publish_and_immutable_edit(isolated_client):
    admin_headers = {"X-User-Role": "policy_admin", "X-User-Id": "admin_1"}

    # 1. Create draft
    c_resp = isolated_client.post(
        "/api/v1/policies",
        headers=admin_headers,
        json={
            "policy_name": "RoSCTL Cotton Knit Revision",
            "scheme": "RoSCTL",
            "code": "610901",
            "hs_prefix": "61091000",
            "rate_pct": 3.5,
            "cap_inr_per_unit": 20.0,
            "valid_from": "2026-12-01",
            "valid_to": "2027-06-30",
            "notification_no": "DGFT-101/2026",
            "source_url": "https://dgft.gov.in/CP/?opt=rosctl",
        },
    )
    assert c_resp.status_code == 200
    v1_id = c_resp.json()["version_id"]
    assert c_resp.json()["status"] == "draft"
    assert c_resp.json()["verification_status"] == "unverified"

    # 2. Cannot publish unverified policy
    p_fail = isolated_client.post(f"/api/v1/policies/{v1_id}/publish", headers=admin_headers)
    assert p_fail.status_code == 400

    # 3. Verify source requires official source validation, source document, and explicit reviewer attestation
    v_fail = isolated_client.post(f"/api/v1/policies/{v1_id}/verify", headers=admin_headers)
    assert v_fail.status_code == 400

    v_resp = isolated_client.post(
        f"/api/v1/policies/{v1_id}/verify",
        headers=admin_headers,
        json={
            "source_document": "DGFT_Notification_101_2026.pdf",
            "issuing_authority": "DGFT / Ministry of Commerce & Industry",
            "document_hash": "a" * 64,
            "reviewer_attestation": "Cross-checked rate and cap against signed DGFT Gazette PDF.",
        },
    )
    assert v_resp.status_code == 200
    assert v_resp.json()["verification_status"] == "verified"
    assert v_resp.json()["source_document"] == "DGFT_Notification_101_2026.pdf"
    assert v_resp.json()["issuing_authority"] == "DGFT / Ministry of Commerce & Industry"
    assert v_resp.json()["document_hash"] == "a" * 64

    # 4. Publish
    p_resp = isolated_client.post(f"/api/v1/policies/{v1_id}/publish", headers=admin_headers)
    assert p_resp.status_code == 200
    assert p_resp.json()["status"] == "published"

    # 5. Editing published policy creates a new immutable draft version
    e_resp = isolated_client.put(
        f"/api/v1/policies/{v1_id}",
        headers=admin_headers,
        json={"rate_pct": 3.8},
    )
    assert e_resp.status_code == 200
    assert e_resp.json()["version_id"] != v1_id
    assert e_resp.json()["status"] == "draft"
    assert e_resp.json()["version_number"] == 2


def test_security_non_admin_blocked(isolated_client):
    resp = isolated_client.post(
        "/api/v1/policies",
        headers={"X-User-Role": "MSME Exporter"},
        json={
            "policy_name": "Unauthorized",
            "scheme": "RoSCTL",
            "code": "610901",
            "hs_prefix": "6109",
            "rate_pct": 2.0,
            "valid_from": "2026-12-01",
            "notification_no": "DGFT-00",
            "source_url": "https://dgft.gov.in",
        },
    )
    assert resp.status_code == 403


def test_manual_government_notification_ingestion(isolated_client):
    admin_headers = {"X-User-Role": "policy_admin", "X-User-Id": "admin_1"}
    resp = isolated_client.post(
        "/api/v1/policies/ingest",
        headers=admin_headers,
        json={
            "notification_title": "CBIC Drawback Schedule Update",
            "source_url": "https://cbic-gst.gov.in/duty-drawback.html",
            "notification_no": "CBIC-88/2026",
            "notification_date": "2026-12-10",
            "scheme": "AIR Drawback",
            "code": "610901B",
            "hs_prefix": "61091000",
            "rate_pct": 2.1,
            "cap_inr_per_unit": 15.0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["source_mode"] == "manual_ingested"
    assert body["status"] == "draft"
    assert body["verification_status"] == "unverified"


def test_pilot_seed_unverified_and_no_84191110_duplicate(isolated_client):
    resp = isolated_client.get("/api/v1/policies")
    assert resp.status_code == 200
    policies = resp.json()["policies"]
    assert len(policies) > 0
    for pol in policies:
        assert pol["verification_status"] == "unverified"
        assert pol["verified_by"] is None

    rodtep_8419 = [p for p in policies if p["hs_prefix"] == "84191110" and p["scheme"] == "RoDTEP"]
    assert len(rodtep_8419) == 1
    assert rodtep_8419[0]["code"] == "RODTEPY"


def test_extracted_and_pilot_rates_cannot_verify_without_validation(isolated_client):
    admin_headers = {"X-User-Role": "policy_admin", "X-User-Id": "reviewer_1"}

    # Create extracted_unverified draft
    c_resp = isolated_client.post(
        "/api/v1/policies",
        headers=admin_headers,
        json={
            "policy_name": "Extracted RoDTEP 52094200",
            "scheme": "RoDTEP",
            "code": "4R",
            "hs_prefix": "52094200",
            "rate_pct": 3.6,
            "cap_inr_per_unit": 10.3,
            "valid_from": "2024-10-10",
            "notification_no": "Appendix 4R",
            "source_url": "https://example.com/unofficial.pdf",
            "initial_verification_status": "extracted_unverified",
        },
    )
    assert c_resp.status_code == 200
    v_id = c_resp.json()["version_id"]
    assert c_resp.json()["verification_status"] == "extracted_unverified"

    # Transition to pending_review
    r_resp = isolated_client.post(
        f"/api/v1/policies/{v_id}/submit-review",
        headers=admin_headers,
        json={"notes": "Queued for legal verification"},
    )
    assert r_resp.status_code == 200
    assert r_resp.json()["verification_status"] == "pending_review"

    # Non-official source URL must be rejected
    bad_url = isolated_client.post(
        f"/api/v1/policies/{v_id}/verify",
        headers=admin_headers,
        json={
            "source_document": "Appendix_4R.pdf",
            "reviewer_attestation": "Checked against PDF table.",
        },
    )
    assert bad_url.status_code == 400

    # Missing source_document or attestation must be rejected
    no_doc = isolated_client.post(
        f"/api/v1/policies/{v_id}/verify",
        headers=admin_headers,
        json={
            "source_url": "https://www.dgft.gov.in/CP/?opt=rodtep",
            "reviewer_attestation": "Checked against PDF table.",
        },
    )
    assert no_doc.status_code == 400

    # Reject flow records reason and preserves history
    rej_resp = isolated_client.post(
        f"/api/v1/policies/{v_id}/reject",
        headers=admin_headers,
        json={"reason": "Rate mismatch with signed Gazette"},
    )
    assert rej_resp.status_code == 200
    assert rej_resp.json()["verification_status"] == "rejected"
    assert rej_resp.json()["rejection_reason"] == "Rate mismatch with signed Gazette"

    # Rejected/unverified policy cannot be published
    pub_fail = isolated_client.post(f"/api/v1/policies/{v_id}/publish", headers=admin_headers)
    assert pub_fail.status_code == 400

    # Full valid verification succeeds and preserves citation metadata & history
    ok_resp = isolated_client.post(
        f"/api/v1/policies/{v_id}/verify",
        headers=admin_headers,
        json={
            "source_url": "https://www.dgft.gov.in/CP/?opt=rodtep",
            "notification_no": "DGFT Notification No. 32/2024-25",
            "source_document": "Appendix+4R+wef+10th+October+2024.pdf",
            "issuing_authority": "DGFT",
            "document_hash": "b" * 64,
            "reviewer_attestation": "Verified HS 52094200 rate 3.6% and cap 10.3 against official DGFT Appendix 4R PDF.",
        },
    )
    assert ok_resp.status_code == 200
    verified = ok_resp.json()
    assert verified["verification_status"] == "verified"
    assert verified["verified_by"] == "reviewer_1"
    assert verified["source_url"] == "https://www.dgft.gov.in/CP/?opt=rodtep"
    assert verified["issuing_authority"] == "DGFT"
    assert verified["document_hash"] == "b" * 64
    assert "rejected" in verified["verification_history_json"]
    assert "verified" in verified["verification_history_json"]
