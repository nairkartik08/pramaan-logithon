from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_minimum_repair_fixes_499_cartons_and_420_price():
    # Planted errors: invoice price 420 cents (instead of 405) & packing list 499 cartons (instead of 500)
    claims = [
        {"field": "quantity", "value": 12000, "authority_weight": 3.0, "confidence": 0.98},
        {"field": "cartons", "value": 499, "authority_weight": 1.0, "confidence": 0.90},
        {"field": "price_cents", "value": 405, "authority_weight": 3.0, "confidence": 0.98},
        {"field": "price_cents", "value": 420, "authority_weight": 1.0, "confidence": 0.90},
        {"field": "line_value_cents", "value": 4860000, "authority_weight": 3.0, "confidence": 0.98},
        {"field": "net_mass_g", "value": 2160000, "authority_weight": 2.0, "confidence": 0.95},
        {"field": "gross_mass_g", "value": 2600000, "authority_weight": 3.0, "confidence": 0.98},
    ]
    resp = client.post(
        "/api/v1/amendments/repair",
        json={"claims": claims, "units_per_carton": 24, "approved_facts": {"quantity": 12000}},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "OPTIMAL"
    assert body["applied"] is False
    assert body["solution"]["cartons"] == 500
    assert body["solution"]["price_cents"] == 405
