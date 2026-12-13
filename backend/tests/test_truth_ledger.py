from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import app


def test_truth_ledger_authority_confidence_and_changed_input(tmp_path, monkeypatch):
    db_file = tmp_path / "truth.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    init_db(db_file)
    client = TestClient(app)

    shp_id = "SHP-TL-01"

    # 1. Upload invoice with price 420 cents (4.20 USD) and low confidence gross_mass_g
    r1 = client.post(
        f"/api/v1/truth-ledger/shipments/{shp_id}/documents",
        json={
            "doc_type": "invoice",
            "claims": [
                {"field": "price", "value": "420", "unit": "USD_CENTS", "page": 1, "bbox": [10, 20, 100, 40], "confidence": 0.95},
            ],
        },
    )
    assert r1.status_code == 200

    # 2. Upload accepted_po with price 405 cents (4.05 USD) -> accepted_po wins over invoice
    r2 = client.post(
        f"/api/v1/truth-ledger/shipments/{shp_id}/documents",
        json={
            "doc_type": "accepted_po",
            "claims": [
                {"field": "price", "value": "405", "unit": "USD_CENTS", "page": 1, "bbox": [12, 22, 102, 42], "confidence": 0.98},
                {"field": "quantity", "value": "12000", "unit": "PCS", "page": 1, "confidence": 0.70},  # < 0.85 cannot auto-approve
            ],
        },
    )
    assert r2.status_code == 200

    ledger = client.get(f"/api/v1/truth-ledger/shipments/{shp_id}/ledger").json()
    facts = {f["field"]: f for f in ledger["facts"]}
    assert facts["price"]["value"] == "405"
    assert facts["price"]["source_doc_type"] == "accepted_po"
    assert facts["price"]["approved_by"] == "auto_authority"
    assert facts["quantity"]["approved_by"] is None  # < 0.85 confidence

    # 3. Human approve/override quantity
    r3 = client.post(
        "/api/v1/truth-ledger/facts/approve",
        json={
            "shipment_id": shp_id,
            "field": "quantity",
            "approved_by": "qa_reviewer",
            "reason": "Verified against dispatch tally",
            "override_value": "10800",
        },
    )
    assert r3.status_code == 200
    assert r3.json()["value"] == "10800"
    assert r3.json()["approved_by"] == "qa_reviewer"
