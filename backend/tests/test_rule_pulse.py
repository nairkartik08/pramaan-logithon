from datetime import date

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app

init_db()
client = TestClient(app)


def test_rulepulse_simulate_open_shipment_delta():
    # Create and confirm an open shipment
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"username": "exporter-test", "password": "secure-password-123"},
    )
    assert login_resp.status_code == 200
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}
    intake = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 1000 pcs knitted cotton t-shirts to Germany INR 100000, shipment date 2026-12-18"},
        headers=headers,
    ).json()
    shp_id = intake["shipment"]["shipment_id"]
    client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shp_id, "hs_code": "61091000", "confirmed_by": "qa"},
        headers=headers,
    )

    resp = client.post(
        "/api/v1/rulepulse/simulate",
        json={
            "notification_no": "DGFT-99/2026",
            "effective_date": "2026-12-20",
            "target_hs_prefix": "6109",
            "new_rate_pct": 2.1,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["supersedes"] == "ROSCTL-61091000-2026"
    assert body["closed_assessments_untouched"] is True
    assert any(s["shipment_id"] == shp_id and s["delta_inr"] == -1000.0 for s in body["affected_open_shipments"])
