from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.services.benefit_iq import evaluate_benefits, run_what_if

client = TestClient(app)


def test_optimal_multi_scheme_calculation():
    # HS 61091000: RoSCTL (3.1%) + AIR Drawback (1.9%) = 5.0% > Special AA (4.5%)
    res = evaluate_benefits(
        shipment_id="SHP-OPT-01",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
    )
    assert res.solver_status == "OPTIMAL"
    codes = {s.code for s in res.optimal_bundle}
    assert codes == {"610901", "610901B"}
    assert res.total_benefit_inr == 5000.0


def test_per_unit_cap_enforcement():
    # 100 pcs * 18 INR cap = 1800 INR (even though 3.1% of 100,000 = 3100)
    # 100 pcs * 12 INR cap = 1200 INR (even though 1.9% of 100,000 = 1900)
    res = evaluate_benefits(
        shipment_id="SHP-CAP-01",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=100.0,
        shipment_date=date(2026, 12, 15),
        forced_schemes=["610901", "610901B"],
    )
    assert res.solver_status == "OPTIMAL"
    assert res.total_benefit_inr == 3000.0


def test_mutual_exclusion_infeasibility():
    # Forcing RoSCTL (610901) + Special AA (610901D) must be INFEASIBLE
    res = evaluate_benefits(
        shipment_id="SHP-INF-01",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
        forced_schemes=["610901", "610901D"],
    )
    assert res.solver_status == "INFEASIBLE"
    assert res.total_benefit_inr == 0.0
    assert res.optimal_bundle == []


def test_expired_shipment_date_2027_excludes_rosctl():
    # On 2027-01-05, RoSCTL (valid_to 2026-12-31) is expired; AIR Drawback & Special AA remain
    res = evaluate_benefits(
        shipment_id="SHP-EXP-01",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2027, 1, 5),
    )
    assert res.solver_status == "OPTIMAL"
    codes = {s.code for s in res.optimal_bundle}
    assert "610901" not in codes
    assert "610901D" in codes
    assert res.total_benefit_inr == 4500.0


def test_whatif_endpoint_fresh_model_isolation():
    r1 = client.post(
        "/api/v1/benefitiq/whatif",
        json={
            "hs_code": "61091000",
            "dest_country": "DE",
            "fob_value_inr": 100000.0,
            "quantity": 1000.0,
            "shipment_date": "2026-12-15",
            "use_advance_authorisation": True,
        },
    )
    assert r1.status_code == 200
    assert r1.json()["total_benefit_inr"] == 4500.0

    r2 = run_what_if(
        shipment_id="WHATIF-2",
        hs_code="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
        use_advance_authorisation=False,
    )
    assert r2.total_benefit_inr == 5000.0
