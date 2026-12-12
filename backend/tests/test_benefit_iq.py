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
    # On 2027-01-05, RoSCTL (valid_to 2026-12-31) is expired; AIR Drawback remains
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
    assert "610901B" in codes
    assert res.total_benefit_inr == 1900.0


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


def test_arbitrary_hs_code_dta_vs_aa_eou_sez_4re_and_citations():
    # Arbitrary HS code 52094200 (not in rules_seed.yaml) gets Appendix 4R for DTA and 4RE for EOU/AA
    dta = evaluate_benefits(
        shipment_id="SHP-5209-DTA",
        confirmed_hs8="52094200",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 8, 10),
        exporter_category="DTA",
        quantity_uqc="m2",
    )
    assert dta.total_benefit_inr == 3600.0
    assert dta.optimal_bundle[0].schedule == "Appendix 4R"
    assert dta.calculation_verification_status == "partial_unverified"
    assert len(dta.verification_warnings) >= 1

    aa = evaluate_benefits(
        shipment_id="SHP-5209-AA",
        confirmed_hs8="52094200",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 8, 10),
        use_advance_authorisation=True,
        quantity_uqc="m2",
    )
    assert aa.total_benefit_inr == 2200.0
    assert aa.optimal_bundle[0].schedule == "Appendix 4RE"
    assert aa.optimal_bundle[0].citation is not None
    assert aa.optimal_bundle[0].citation.schedule == "Appendix 4RE"


def test_uqc_mismatch_and_invalid_fob_quantity_and_db_exclusions(tmp_path):
    import pytest
    from app.database import init_db
    from app.services.policy_repo import create_policy_draft, publish_policy, seed_policies_if_empty, verify_policy_source

    with pytest.raises(ValueError):
        evaluate_benefits("SHP-NEG", "61091000", "DE", -100.0, 10.0, date(2026, 8, 10))

    # UQC mismatch: 52094200 is m2 in consolidated schedule, passing kg skips cap and warns
    uqc_res = evaluate_benefits(
        shipment_id="SHP-UQC",
        confirmed_hs8="52094200",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=10.0,
        shipment_date=date(2026, 8, 10),
        exporter_category="DTA",
        quantity_uqc="kg",
    )
    assert any("UQC mismatch" in w for w in uqc_res.verification_warnings)
    assert uqc_res.calculation_verification_status != "verified"

    # Pilot rules in DB are unverified -> demo_estimate (never verified)
    db = tmp_path / "biq_test.db"
    init_db(db)
    seed_policies_if_empty(db)
    pilot_res = evaluate_benefits(
        shipment_id="SHP-PILOT",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
        db_path=db,
    )
    assert pilot_res.calculation_verification_status == "demo_estimate"

    # DB-stored mutually_exclusive_with is enforced for newly published policies
    p1 = create_policy_draft(
        policy_name="Custom Scheme A", scheme="Custom A", code="CA01", hs_prefix="73181500",
        rate_pct=2.0, cap_inr_per_unit=None, valid_from="2026-01-01", valid_to="2026-12-31",
        notification_no="DGFT-01/2026", notification_date="2026-01-01",
        source_url="https://www.dgft.gov.in/CP/", mutually_exclusive_with=["CB01"], db_path=db,
    )
    p2 = create_policy_draft(
        policy_name="Custom Scheme B", scheme="Custom B", code="CB01", hs_prefix="73181500",
        rate_pct=3.0, cap_inr_per_unit=None, valid_from="2026-01-01", valid_to="2026-12-31",
        notification_no="DGFT-02/2026", notification_date="2026-01-01",
        source_url="https://www.dgft.gov.in/CP/", mutually_exclusive_with=["CA01"], db_path=db,
    )
    for pid in (p1["version_id"], p2["version_id"]):
        verify_policy_source(pid, actor="rev_1", source_document="DGFT.pdf", reviewer_attestation="Verified against DGFT.", db_path=db)
        publish_policy(pid, actor="rev_1", db_path=db)

    excl_res = evaluate_benefits(
        shipment_id="SHP-EXCL",
        confirmed_hs8="73181500",
        dest_country="DE",
        fob_value_inr=100000.0,
        quantity=100.0,
        shipment_date=date(2026, 6, 1),
        forced_schemes=["CA01", "CB01"],
        db_path=db,
    )
    assert excl_res.solver_status == "INFEASIBLE"
