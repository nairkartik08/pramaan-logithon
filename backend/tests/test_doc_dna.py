from fastapi.testclient import TestClient

from app.main import app
from app.services.doc_dna import reconcile_documents, run_8_checks
from app.services.hold_risk import predict_hold_risk

client = TestClient(app)


def test_8_check_mismatch_detection():
    invoice = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 5000,
        "uqc": "PCS",
        "net_weight_kg": 1250.0,
        "incoterm": "FOB",
        "currency": "INR",
        "fob_value_inr": 1500000.0,
        "origin_country": "IN",
        "origin_declaration": "Indian Origin",
    }
    packing_list = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 4950,
        "uqc": "PCS",
        "net_weight_kg": 1238.0,
    }
    res = run_8_checks(invoice, packing_list)
    assert res["checks_run"] == 8
    assert res["status"] == "ACTION REQUIRED"
    assert res["readiness_score"] < 80.0
    assert res["passed"] is False


def test_one_click_draft_reconciliation_preserves_original():
    invoice = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 5000,
        "uqc": "PCS",
        "net_weight_kg": 1250.0,
        "incoterm": "FOB",
        "currency": "INR",
        "fob_value_inr": 1500000.0,
        "origin_country": "IN",
    }
    packing_list = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 4950,
        "uqc": "PCS",
        "net_weight_kg": 1238.0,
    }
    res = reconcile_documents(
        invoice,
        packing_list,
        fixes={"quantity": 5000, "net_weight_kg": 1250.0, "generate_origin_declaration": True},
    )
    assert res["original_preserved"] is True
    assert packing_list["quantity"] == 4950  # original untouched
    assert res["after"]["readiness_score"] >= 96.0
    assert res["after"]["status"] == "READY FOR APPROVAL"
    assert "DRAFT - NOT AN OFFICIAL CERTIFICATE" in res["draft_invoice"]["origin_declaration"]


def test_cif_missing_insurance_med_severity():
    invoice = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 1000,
        "uqc": "PCS",
        "net_weight_kg": 250.0,
        "incoterm": "CIF",
        "currency": "INR",
        "fob_value_inr": 300000.0,
        "origin_country": "IN",
        "origin_declaration": "Indian Origin",
    }
    packing_list = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "hs_code": "61091000",
        "quantity": 1000,
        "uqc": "PCS",
        "net_weight_kg": 250.0,
    }
    res = run_8_checks(invoice, packing_list)
    cif_findings = [f for f in res["findings"] if f["check"] == "incoterm_insurance"]
    assert len(cif_findings) == 1
    assert cif_findings[0]["severity"] == "MED"


def test_experimental_xgboost_shap_hold_risk():
    res = predict_hold_risk(
        qty_mismatch_ratio=0.05,
        weight_mismatch_ratio=0.04,
        missing_origin_decl=1,
        missing_cif_insurance=0,
    )
    assert res["experimental_synthetic"] is True
    assert 0.0 <= res["hold_probability"] <= 1.0
    assert len(res["shap_drivers"]) == 4

    api_resp = client.post(
        "/api/v1/documents/hold-risk",
        json={"qty_mismatch_ratio": 0.05, "missing_origin_decl": 1},
    )
    assert api_resp.status_code == 200
    assert api_resp.json()["experimental_synthetic"] is True
