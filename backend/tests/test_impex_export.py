from pathlib import Path

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app

init_db()
client = TestClient(app)


def test_export_gating_approval_and_pdf_json_generation():
    intake = client.post(
        "/api/v1/intake/parse",
        data={"prompt": "Exporting 1000 pcs knitted cotton t-shirts to Germany INR 200000"},
    ).json()
    shp_id = intake["shipment"]["shipment_id"]
    client.post(
        "/api/v1/hs/confirm",
        json={"shipment_id": shp_id, "hs_code": "61091000", "confirmed_by": "qa"},
    )

    # Assemble passport
    p_resp = client.get(f"/api/v1/passport/{shp_id}")
    assert p_resp.status_code == 200
    assert p_resp.json()["approval_status"] == "pending"

    # Export before approval must be gated (403)
    gated_json = client.get(f"/api/v1/passport/{shp_id}/export/json")
    assert gated_json.status_code == 403

    # Approve passport
    app_resp = client.post(
        f"/api/v1/passport/{shp_id}/approve",
        json={"actor": "senior_cha", "decision": "APPROVE", "notes": "Verified"},
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["approval_status"] == "approved"

    # Export JSON & PDF now succeed
    json_resp = client.get(f"/api/v1/passport/{shp_id}/export/json")
    assert json_resp.status_code == 200
    assert "pramaan_audit_meta" in json_resp.json()["payload"]
    assert Path(json_resp.json()["file_path"]).exists()

    pdf_resp = client.get(f"/api/v1/passport/{shp_id}/export/pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
