from datetime import date
from pathlib import Path

import pytest

from app.config import settings
from app.database import init_db
from app.services.benefit_iq import evaluate_benefits
from app.services.doc_dna import reconcile_documents, run_8_checks
from app.services.impex_export import (
    approve_passport,
    assemble_passport,
    export_live_impex_json,
)
from app.services.intake_hs import classify_hs_bm25, confirm_hs, parse_intake
from app.services.rule_pulse import simulate_rule_update
from app.services.trade_graph import compare_market_routes, filter_active_rules


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    db_file = tmp_path / "test_pramaan.db"
    uploads = tmp_path / "uploads"
    generated = tmp_path / "generated"
    uploads.mkdir()
    generated.mkdir()
    monkeypatch.setattr(settings, "DATABASE_PATH", db_file)
    monkeypatch.setattr(settings, "UPLOADS_DIR", uploads)
    monkeypatch.setattr(settings, "GENERATED_DIR", generated)
    monkeypatch.setattr(settings, "DEMO_CACHE", True)
    init_db(db_file)
    return db_file


# Case 1: 61091000, DE, 5,000 pcs, INR 50L FOB -> RoSCTL + AIR Drawback optimal, RoDTEP not included
def test_case_01_61091000_de_optimal_stack():
    res = evaluate_benefits(
        shipment_id="CASE-01",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=5_000_000.0,
        quantity=5000.0,
        shipment_date=date(2026, 12, 15),
    )
    assert res.solver_status == "OPTIMAL"
    codes = {s.code for s in res.optimal_bundle}
    assert codes == {"610901", "610901B"}
    assert "RODTEPY" not in codes
    assert res.total_benefit_inr == 150000.0


# Case 2: Forcing RoSCTL + RoDTEP for covered cotton apparel -> CP-SAT infeasible
def test_case_02_force_rosctl_and_rodtep_infeasible():
    res = evaluate_benefits(
        shipment_id="CASE-02",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=500_000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
        forced_schemes=["610901", "RODTEPY"],
    )
    assert res.solver_status == "INFEASIBLE"
    assert res.total_benefit_inr == 0.0


# Case 3: Ambiguous "cotton shirt" -> top-3 candidates + knit/woven disambiguation prompt
def test_case_03_ambiguous_cotton_shirt():
    res = classify_hs_bm25("CASE-03", "cotton shirt for men", top_k=3)
    assert len(res.candidates) == 2
    assert res.disambiguation_prompt is not None
    assert res.escalate_to_expert is True


# Case 4: Shipment date 2027-01-05 -> RoSCTL expiry detected against 2026-12-31
def test_case_04_expired_2027_rosctl_excluded():
    filtered = filter_active_rules("61091000", "DE", date(2027, 1, 5))
    active_ids = {r["rule_id"] for r in filtered["active_rules"]}
    expired_ids = {r["rule_id"] for r in filtered["expired_rules"]}
    assert "ROSCTL-61091000-2026" not in active_ids
    assert "ROSCTL-61091000-2026" in expired_ids


# Case 5: 84191110, US -> evaluates seeded RoDTEP cleanly
def test_case_05_84191110_us_rodtep():
    res = evaluate_benefits(
        shipment_id="CASE-05",
        confirmed_hs8="84191110",
        dest_country="US",
        fob_value_inr=1_000_000.0,
        quantity=200.0,
        shipment_date=date(2026, 12, 15),
    )
    assert res.solver_status == "OPTIMAL"
    codes = {s.code for s in res.optimal_bundle}
    assert "RODTEPY" in codes


# Case 6: Advance Authorisation on 61091000 -> 610901B blocked, 610901D evaluated
def test_case_06_advance_authorisation_61091000():
    res = evaluate_benefits(
        shipment_id="CASE-06",
        confirmed_hs8="61091000",
        dest_country="DE",
        fob_value_inr=100_000.0,
        quantity=1000.0,
        shipment_date=date(2026, 12, 15),
        use_advance_authorisation=True,
    )
    assert res.solver_status == "OPTIMAL"
    codes = {s.code for s in res.optimal_bundle}
    assert "610901D" in codes
    assert "610901B" not in codes


# Case 7: Alphonso mangoes to AE -> APEDA / CEPA destination requirements surfaced
def test_case_07_mangoes_ae_marketroute():
    routes = compare_market_routes("08045020", date(2026, 12, 15))
    ae_route = next(r for r in routes["routes"] if r["destination_country"] == "AE")
    assert "CEPA" in ae_route["fta_status"]
    assert any(s["scheme"].startswith("APEDA") for s in ae_route["active_schemes"])


# Case 8: Invoice 5,000 vs Packing List 4,950 and net weight 1,250 vs 1,238 kg -> ACTION REQUIRED
def test_case_08_doc_dna_mismatch_action_required():
    inv = {
        "exporter_name": "Alpha",
        "hs_code": "61091000",
        "quantity": 5000,
        "uqc": "PCS",
        "net_weight_kg": 1250.0,
        "incoterm": "FOB",
        "currency": "INR",
        "fob_value_inr": 500000.0,
        "origin_country": "IN",
        "origin_declaration": "Indian Origin",
    }
    pkl = {"exporter_name": "Alpha", "hs_code": "61091000", "quantity": 4950, "uqc": "PCS", "net_weight_kg": 1238.0}
    res = run_8_checks(inv, pkl)
    assert res["status"] == "ACTION REQUIRED"
    assert res["readiness_score"] < 80.0


# Case 9: Applying reconciliation draft -> Readiness >= 96 without overwriting original
def test_case_09_reconcile_draft_preserves_original():
    inv = {
        "exporter_name": "Alpha",
        "hs_code": "61091000",
        "quantity": 5000,
        "uqc": "PCS",
        "net_weight_kg": 1250.0,
        "incoterm": "FOB",
        "currency": "INR",
        "fob_value_inr": 500000.0,
        "origin_country": "IN",
    }
    pkl = {"exporter_name": "Alpha", "hs_code": "61091000", "quantity": 4950, "uqc": "PCS", "net_weight_kg": 1238.0}
    res = reconcile_documents(inv, pkl, {"quantity": 5000, "net_weight_kg": 1250.0, "generate_origin_declaration": True})
    assert res["original_preserved"] is True
    assert pkl["quantity"] == 4950
    assert res["after"]["readiness_score"] >= 96.0


# Case 10: CIF shipment with no insurance reference -> MED severity finding
def test_case_10_cif_missing_insurance_med():
    inv = {
        "exporter_name": "Alpha",
        "hs_code": "61091000",
        "quantity": 1000,
        "uqc": "PCS",
        "net_weight_kg": 250.0,
        "incoterm": "CIF",
        "currency": "INR",
        "fob_value_inr": 100000.0,
        "origin_country": "IN",
        "origin_declaration": "Indian Origin",
    }
    pkl = {"exporter_name": "Alpha", "hs_code": "61091000", "quantity": 1000, "uqc": "PCS", "net_weight_kg": 250.0}
    res = run_8_checks(inv, pkl)
    assert any(f["check"] == "incoterm_insurance" and f["severity"] == "MED" for f in res["findings"])


# Case 11: Missing IEC -> slot-filling question surfaced
def test_case_11_missing_iec_slot_question(isolated_env):
    intake = parse_intake(prompt_text="Exporting 500 pcs knitted cotton t-shirts to Germany INR 100000", selected_date="2026-12-18", db_path=isolated_env)
    assert "iec_code" in intake.missing_fields
    assert any("IEC" in q for q in intake.slot_questions)


# Case 12: Restricted/SCOMET keyword -> escalate_to_expert triggered
def test_case_12_scomet_escalation():
    res = classify_hs_bm25("CASE-12", "dual-use SCOMET nuclear valve")
    assert res.escalate_to_expert is True


# Case 13: Unknown/unmatched HS query -> empty active rules without inventing rate
def test_case_13_unknown_hs_no_invented_rule():
    filtered = filter_active_rules("99999999", "DE", date(2026, 12, 15))
    assert filtered["active_rules"] == []


# Case 14: RulePulse update for 6109* -> open shipments impacted, closed untouched
def test_case_14_rulepulse_open_vs_closed(isolated_env):
    intake = parse_intake(prompt_text="Exporting 1000 pcs knitted cotton t-shirts to Germany INR 100000", selected_date="2026-12-18", db_path=isolated_env)
    shp_id = intake.shipment.shipment_id
    confirm_hs(shp_id, "61091000", "qa", db_path=isolated_env)

    pulse = simulate_rule_update("DGFT-99/2026", date(2026, 12, 20), "6109", 2.1, db_path=isolated_env)
    assert pulse["closed_assessments_untouched"] is True
    assert any(s["shipment_id"] == shp_id for s in pulse["affected_open_shipments"])


# Case 15: Approved Live IMPEX export -> required fields present after reviewer approval
def test_case_15_approved_live_impex_export(isolated_env):
    intake = parse_intake(
        prompt_text=(
            "Exporter: Test Textiles Pvt Ltd, Exporter category: Manufacturer Exporter, "
            "IEC: ABCDE1234F, LUT, Domestic inputs, Exporting 1000 pcs knitted "
            "cotton t-shirts from India to Germany INR 200000"
        ),
        selected_date="2026-12-18",
        db_path=isolated_env,
    )
    shp_id = intake.shipment.shipment_id
    confirm_hs(shp_id, "61091000", "qa", db_path=isolated_env)
    assemble_passport(shp_id, db_path=isolated_env)
    approve_passport(
        shp_id,
        "senior_cha",
        "APPROVE",
        authenticated_role="Compliance Reviewer",
        db_path=isolated_env,
    )

    exported = export_live_impex_json(shp_id, db_path=isolated_env)
    payload = exported["payload"]
    assert "scheme_code" in payload
    assert "pramaan_audit_meta" in payload
    assert Path(exported["file_path"]).exists()
