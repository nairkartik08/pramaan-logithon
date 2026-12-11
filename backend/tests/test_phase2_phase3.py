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

    # 3. Verify source
    v_resp = isolated_client.post(f"/api/v1/policies/{v1_id}/verify", headers=admin_headers)
    assert v_resp.status_code == 200
    assert v_resp.json()["verification_status"] == "verified"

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
