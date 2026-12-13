from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import app


def test_e2e_5_features_flow(tmp_path, monkeypatch):
    db_file = tmp_path / "e2e.db"
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    init_db(db_file)
    client = TestClient(app)
    shp_id = "SHP-E2E-01"

    # 1. Truth Ledger: PO beats Invoice
    client.post(
        f"/api/v1/truth-ledger/shipments/{shp_id}/documents",
        json={"doc_type": "invoice", "claims": [{"field": "price", "value": "420", "unit": "USD_CENTS", "confidence": 0.95}]},
    )
    client.post(
        f"/api/v1/truth-ledger/shipments/{shp_id}/documents",
        json={"doc_type": "accepted_po", "claims": [{"field": "price", "value": "405", "unit": "USD_CENTS", "confidence": 0.98}]},
    )
    ledger = client.get(f"/api/v1/truth-ledger/shipments/{shp_id}/ledger").json()
    assert ledger["facts"][0]["value"] == "405"

    # 2. Minimum-Repair Solver
    rep = client.post(
        "/api/v1/amendments/repair",
        json={
            "claims": [
                {"field": "quantity", "value": 12000, "authority_weight": 3.0, "confidence": 0.98},
                {"field": "cartons", "value": 499, "authority_weight": 1.0, "confidence": 0.90},
                {"field": "price_cents", "value": 405, "authority_weight": 3.0, "confidence": 0.98},
                {"field": "price_cents", "value": 420, "authority_weight": 1.0, "confidence": 0.90},
                {"field": "line_value_cents", "value": 4860000, "authority_weight": 3.0, "confidence": 0.98},
                {"field": "net_mass_g", "value": 2160000, "authority_weight": 2.0, "confidence": 0.95},
                {"field": "gross_mass_g", "value": 2600000, "authority_weight": 3.0, "confidence": 0.98},
            ],
            "units_per_carton": 24,
            "approved_facts": {"quantity": 12000},
        },
    ).json()
    assert rep["status"] == "OPTIMAL"
    assert rep["solution"]["cartons"] == 500

    # 3. Amendment Ripple (12,000 -> 10,800)
    prev = client.post(
        f"/api/v1/amendments/shipments/{shp_id}/changes/preview",
        json={"old_qty": 12000, "new_qty": 10800, "units_per_carton": 24},
    ).json()
    assert prev["new_cartons"] == 450
    app_res = client.post(f"/api/v1/amendments/changes/{prev['change_id']}/apply").json()
    assert app_res["status"] == "applied"

    # 4. Incentive Money Gate
    gate = client.post(
        "/api/v1/amendments/incentive-gate",
        json={"confirmed_hs8": "61091000", "dest_country": "DE", "leo_date": "2026-12-30", "shipping_bill_claim_declared": True},
    ).json()
    assert gate["decision"] == "PASS"

    # 5. Paper-to-Cargo Gate
    cargo = client.post(
        "/api/v1/cargo-gate/check",
        json={
            "container_no": "CSQU3054383",
            "container_type": "20FT",
            "cargo_weight_kg": 2600.0,
            "packing_weight_kg": 50.0,
            "tare_weight_kg": 2200.0,
            "weighbridge_slip_kg": 4850.0,
            "cargo_volume_cbm": 30.0,
        },
    ).json()
    assert cargo["decision"] == "RELEASE"
