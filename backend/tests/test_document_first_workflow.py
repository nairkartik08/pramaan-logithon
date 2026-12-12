"""Automated regression tests for PRAMAAN's strict document-first, validation-gated workflow (Tests 1-17)."""

from __future__ import annotations

import sys
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

import fitz  # PyMuPDF

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings
from app.database import get_connection, init_db
from app.schemas import ShipmentTwin, ShipmentUpdateRequest
from app.services.benefit_iq import evaluate_benefits
from app.services.doc_dna import analyze_and_persist_shipment_documents
from app.services.hs_classifier import verify_declared_hs_or_classify
from app.services.impex_export import approve_passport, assemble_passport, export_live_impex_json, export_passport_pdf
from app.services.intake_hs import (
    add_documents_to_owned_shipment,
    confirm_hs,
    get_owned_shipment,
    parse_intake,
    update_owned_shipment,
    validate_shipment_for_approval,
)
from app.services.workflow_gate import WorkflowBlockedError, require_workflow_stage


def _pdf(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 60), text)
    raw = doc.tobytes()
    doc.close()
    return raw


def _setup(tmp_dir: Path) -> Path:
    db_path = tmp_dir / "wf_test.db"
    uploads = tmp_dir / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    settings.UPLOADS_DIR = uploads
    init_db(db_path)
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(db_path)
    try:
        conn.execute(
            "INSERT OR IGNORE INTO users (id, username, password_hash, role, active, created_at, updated_at) "
            "VALUES ('USR-EXP', 'exporter_wf', 'x', 'Exporter', 1, ?, ?)",
            (now, now),
        )
        conn.execute(
            "INSERT OR IGNORE INTO users (id, username, password_hash, role, active, created_at, updated_at) "
            "VALUES ('USR-REV', 'reviewer_wf', 'x', 'Compliance Reviewer', 1, ?, ?)",
            (now, now),
        )
        conn.commit()
    finally:
        conn.close()
    return db_path


def _inv_pdf(*, hs: str | None = "73241000", qty: int = 1200, exporter: str = "Aarav Engineering Exports Pvt Ltd", desc: str = "Stainless steel kitchen sinks") -> bytes:
    hs_line = f"HS Code: {hs}\n" if hs else ""
    return _pdf(
        f"COMMERCIAL INVOICE\n"
        f"Exporter: {exporter}\n"
        f"IEC: AABCA7824K\n"
        f"Invoice Number: AEE-2026-089\n"
        f"Invoice Date: 2026-12-12\n"
        f"Importer: Emirates Kitchen Solutions LLC\n"
        f"Importer Country: AE\n"
        f"Country of Origin: India (IN)\n"
        f"Destination Country: UAE (AE)\n"
        f"Incoterm: FOB\n"
        f"Payment Terms: LC\n"
        f"Shipment Date: 2026-12-28\n"
        f"Product description: {desc}\n"
        f"{hs_line}"
        f"Quantity: {qty} PCS\n"
        f"Unit Price: INR 3500\n"
        f"FOB Value: INR {qty * 3500}\n"
        f"Net Weight: 6000 KG\n"
        f"Gross Weight: 6600 KG\n"
        f"Total Packages: 120 Cartons\n"
    )


def _pkl_pdf(*, hs: str | None = "73241000", qty: int = 1200, exporter: str = "Aarav Engineering Exports Pvt Ltd", desc: str = "Stainless steel kitchen sinks", net: float = 6000.0, gross: float = 6600.0, pkgs: int = 120) -> bytes:
    hs_line = f"HS Code: {hs}\n" if hs else ""
    return _pdf(
        f"PACKING LIST\n"
        f"Exporter: {exporter}\n"
        f"IEC: AABCA7824K\n"
        f"Invoice Number: AEE-2026-089\n"
        f"Importer: Emirates Kitchen Solutions LLC\n"
        f"Importer Country: AE\n"
        f"Country of Origin: India (IN)\n"
        f"Destination Country: UAE (AE)\n"
        f"Incoterm: FOB\n"
        f"Product description: {desc}\n"
        f"{hs_line}"
        f"Quantity: {qty} PCS\n"
        f"Net Weight: {net:g} KG\n"
        f"Gross Weight: {gross:g} KG\n"
        f"Total Packages: {pkgs} Cartons\n"
    )


def _supporting_docs(tag: str = "wf") -> list[tuple[str, str, bytes]]:
    return [
        ("buyer_po", f"po_{tag}.pdf", _pdf(f"Buyer PO {tag}")),
        ("supplier_invoice", f"sup_{tag}.pdf", _pdf(f"Supplier Inv {tag}")),
        ("production_technical_specification", f"spec_{tag}.pdf", _pdf(f"Tech Spec {tag}")),
        ("manufacturer_declaration", f"mfg_{tag}.pdf", _pdf(f"Mfg Decl {tag}")),
        ("bill_of_lading", f"bol_{tag}.pdf", _pdf(f"B/L {tag}")),
        ("country_of_origin_marking_evidence", f"origin_{tag}.pdf", _pdf(f"Origin Marking {tag}")),
    ]


def _complete_compliance(sid: str, db_path: Path, **extra):
    return update_owned_shipment(
        sid,
        owner_user_id="USR-EXP",
        actor="exporter_wf",
        update=ShipmentUpdateRequest(
            exporter_type="Manufacturer Exporter",
            gst_route="LUT",
            input_sourcing="Domestic",
            **extra,
        ),
        db_path=db_path,
    )


def test_01_documents_only_intake(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t01"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    assert res.shipment.exporter_name == "Aarav Engineering Exports Pvt Ltd"
    assert res.shipment.quantity == 1200.0
    assert res.shipment.hs_code == "73241000"
    assert res.hs_candidates == []  # No premature AI HS regeneration on Intake!
    assert "exporter_type" in res.missing_fields
    assert res.workflow_gate is not None
    assert res.workflow_gate.stages["document_dna"].unlocked is False

    completed = _complete_compliance(res.shipment.shipment_id, db_path)
    assert completed.missing_fields == []
    assert completed.workflow_gate is not None
    assert completed.workflow_gate.stages["document_dna"].unlocked is True


def test_02_text_and_documents_agree(tmp_path: Path):
    db_path = _setup(tmp_path)
    prompt = (
        "Exporter Legal Name: Aarav Engineering Exports Pvt Ltd, IEC: AABCA7824K, "
        "Exporter Category: Manufacturer Exporter, GST Route: LUT, Input Sourcing: Domestic, "
        "Product: Stainless steel kitchen sinks, HS Code: 73241000, Quantity: 1200 PCS, "
        "Origin: Ahmedabad, India (IN), Destination: Dubai, UAE (AE), FOB Value: ₹42,00,000, "
        "Incoterm: FOB, Payment Terms: LC, Shipment Date: 2026-12-28, "
        "Invoice Number: AEE-2026-089, Invoice Date: 2026-12-12, "
        "Importer: Emirates Kitchen Solutions LLC, Importer Country: AE."
    )
    res = parse_intake(
        prompt_text=prompt,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t02"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    assert res.extraction_conflicts == []
    assert res.missing_fields == []
    dna = analyze_and_persist_shipment_documents(res.shipment.shipment_id, db_path=db_path)
    assert dna["document_stage_passed"] is True
    assert dna["workflow_gate"]["stages"]["hs_intelligence"]["unlocked"] is True


def test_03_shipment_text_contradicts_documents_and_resolves(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text="5000 PCS stainless steel kitchen sinks, FOB INR 4200000, LC, shipment date 2026-12-28",
        invoice_file_bytes=_inv_pdf(qty=3000),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(qty=3000),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t03"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    assert any(c.field == "quantity" for c in res.extraction_conflicts)
    _complete_compliance(sid, db_path)

    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["document_stage_passed"] is False
    qty_rule = next(r for r in dna["rules"] if r["check"] == "quantity")
    assert qty_rule["status"] == "MISMATCH"
    assert qty_rule["discrepancy_type"] == "TYPE_A_SHIPMENT_DISCREPANCY"

    # HS Intelligence must remain blocked
    twin = get_owned_shipment(sid, "USR-EXP", db_path=db_path).shipment
    try:
        require_workflow_stage(twin, required_stage="hs_intelligence", requested_operation="HS check", db_path=db_path)
        assert False, "Expected WorkflowBlockedError"
    except WorkflowBlockedError:
        pass

    # Correct Twin quantity to match documents -> re-run Document DNA -> unlocks!
    update_owned_shipment(
        sid,
        owner_user_id="USR-EXP",
        actor="exporter_wf",
        update=ShipmentUpdateRequest(quantity=3000, fob_value=3000 * 3500),
        db_path=db_path,
    )
    dna2 = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna2["document_stage_passed"] is True


def test_04_invoice_and_packing_list_disagree_and_replace_single_doc(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(qty=5000),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(qty=4800),
        packing_list_filename="pkl_wrong.pdf",
        extra_documents=_supporting_docs("t04"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)
    dna_fail = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna_fail["document_stage_passed"] is False
    qty_rule = next(r for r in dna_fail["rules"] if r["check"] == "quantity")
    assert qty_rule["discrepancy_type"] == "TYPE_B_DOCUMENT_DISCREPANCY"

    # Replace ONLY Packing List (Commercial Invoice preserved!)
    replaced = add_documents_to_owned_shipment(
        sid,
        owner_user_id="USR-EXP",
        actor="exporter_wf",
        replace_existing=True,
        packing_list_file_bytes=_pkl_pdf(qty=5000),
        packing_list_filename="pkl_fixed.pdf",
        db_path=db_path,
    )
    active_names = {d.doc_type: d.original_filename for d in replaced.shipment.source_documents}
    assert active_names["commercial_invoice"] == "inv.pdf"
    assert active_names["packing_list"] == "pkl_fixed.pdf"

    # Update twin quantity if manual conflict existed -> rerun DNA
    update_owned_shipment(sid, "USR-EXP", "exporter_wf", ShipmentUpdateRequest(quantity=5000), db_path=db_path)
    dna_pass = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna_pass["document_stage_passed"] is True


def test_05_matching_declared_hs_verifies_without_generation(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(hs="73241000"),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(hs="73241000"),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t05"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)
    analyze_and_persist_shipment_documents(sid, db_path=db_path)

    twin = get_owned_shipment(sid, "USR-EXP", db_path=db_path).shipment
    hs_res = verify_declared_hs_or_classify(twin)
    assert hs_res.hs_mode == "declared_verification"
    assert hs_res.banner_label == "HS Code Already Present in Documents"
    assert hs_res.declared_hs_info is not None
    assert hs_res.declared_hs_info.catalogue_valid is True
    assert hs_res.declared_hs_info.product_compatible is True
    assert hs_res.declared_hs_info.verification_status == "VERIFIED"
    assert len(hs_res.candidates) == 1

    confirmed = confirm_hs(sid, "73241000", confirmed_by="exporter_wf", db_path=db_path)
    assert confirmed.hs_confirmed is True
    assert confirmed.hs_revalidation_required is False


def test_06_conflicting_declared_hs_blocks_hs_stage(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(hs="73241000"),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(hs="73239390"),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t06"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)
    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["document_stage_passed"] is False
    hs_rule = next(r for r in dna["rules"] if r["check"] == "hs_code")
    assert hs_rule["status"] == "MISMATCH"

    try:
        confirm_hs(sid, "73241000", confirmed_by="exporter_wf", db_path=db_path)
        assert False, "Expected HS confirmation blocked on HS doc mismatch"
    except WorkflowBlockedError:
        pass


def test_07_absent_hs_uses_ai_generation_and_enforces_revalidation(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(hs=None),
        invoice_filename="inv_no_hs.pdf",
        packing_list_file_bytes=_pkl_pdf(hs=None),
        packing_list_filename="pkl_no_hs.pdf",
        extra_documents=_supporting_docs("t07"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)
    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["hs_classification_pending"] is True
    assert dna["document_stage_passed"] is True

    twin = get_owned_shipment(sid, "USR-EXP", db_path=db_path).shipment
    hs_res = verify_declared_hs_or_classify(twin)
    assert hs_res.hs_mode == "ai_generation"
    assert hs_res.candidates[0].hs_code == "73241000"

    confirmed = confirm_hs(sid, "73241000", confirmed_by="exporter_wf", db_path=db_path)
    assert confirmed.hs_confirmed is True
    assert confirmed.hs_revalidation_required is True
    reqs = validate_shipment_for_approval(confirmed, db_path=db_path)
    assert any("revalidate" in r.lower() for r in reqs)


def test_08_same_invalid_or_incompatible_hs_blocked(tmp_path: Path):
    db_path = _setup(tmp_path)
    # Valid-format 61091000 (Cotton T-shirts) declared for Stainless steel kitchen sinks!
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(hs="61091000", desc="Stainless steel kitchen sinks"),
        invoice_filename="inv_bad_hs.pdf",
        packing_list_file_bytes=_pkl_pdf(hs="61091000", desc="Stainless steel kitchen sinks"),
        packing_list_filename="pkl_bad_hs.pdf",
        extra_documents=_supporting_docs("t08"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)
    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["document_stage_passed"] is False
    compat = next(r for r in dna["rules"] if r["check"] == "hs_product_compatibility")
    assert compat["status"] in {"MISMATCH", "REVIEW_REQUIRED"}

    twin = get_owned_shipment(sid, "USR-EXP", db_path=db_path).shipment
    ver = verify_declared_hs_or_classify(twin)
    assert ver.declared_hs_info is not None
    assert ver.declared_hs_info.verification_status == "INVALID_OR_INCOMPATIBLE"


def test_09_and_10_mandatory_vs_optional_fields(tmp_path: Path):
    db_path = _setup(tmp_path)
    # In test_09, test_11 uses default parse_intake with 2 docs first to test 7/8 -> wait we added helper on t01/t02, let's also add on t09/t11 cleanly!
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t09"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    # Missing exporter_type/gst_route/input_sourcing -> optional trade_agreement/gstin unset
    assert res.shipment.trade_agreement is None
    assert res.workflow_gate.stages["document_dna"].unlocked is False

    # Completing ONLY mandatory fields (leaving trade_agreement/gstin None) unlocks Document DNA!
    completed = _complete_compliance(sid, db_path)
    assert completed.workflow_gate.stages["document_dna"].unlocked is True
    assert completed.shipment.trade_agreement is None


def test_11_and_12_route_bypass_and_document_replacement_invalidation(tmp_path: Path):
    db_path = _setup(tmp_path)
    res = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl.pdf",
        extra_documents=_supporting_docs("t11"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid = res.shipment.shipment_id
    _complete_compliance(sid, db_path)

    # Bypass check BEFORE Document DNA runs -> blocked!
    twin_pre = get_owned_shipment(sid, "USR-EXP", db_path=db_path).shipment
    for stage in ("hs_intelligence", "benefitiq", "passport"):
        try:
            require_workflow_stage(twin_pre, required_stage=stage, requested_operation=stage, db_path=db_path)
            assert False, f"Bypass should fail for {stage}"
        except WorkflowBlockedError:
            pass

    analyze_and_persist_shipment_documents(sid, db_path=db_path)
    confirm_hs(sid, "73241000", confirmed_by="exporter_wf", db_path=db_path)

    # Replace commercial invoice -> invalidates Document DNA cleanly!
    replaced = add_documents_to_owned_shipment(
        sid,
        owner_user_id="USR-EXP",
        actor="exporter_wf",
        replace_existing=True,
        invoice_file_bytes=_inv_pdf(qty=1200, exporter="Aarav Engineering Exports Pvt Ltd"),
        invoice_filename="inv_v2.pdf",
        db_path=db_path,
    )
    assert replaced.shipment.doc_dna_passed is False
    assert replaced.shipment.doc_dna_stale is True
    assert replaced.workflow_gate.stages["hs_intelligence"].unlocked is False


def test_13_to_17_multilingual_isolation_ocr_and_full_e2e(tmp_path: Path):
    db_path = _setup(tmp_path)

    # Shipment A (Hindi + English docs) -> passes Document DNA & full Passport Approval
    res_a = parse_intake(
        prompt_text=(
            "अहमदाबाद से दुबई UAE में 1200 stainless steel kitchen sinks निर्यात करने हैं, "
            "FOB 42 लाख रुपये, payment terms LC, shipment date 2026-12-28."
        ),
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv_a.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl_a.pdf",
        extra_documents=_supporting_docs("t13a"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid_a = res_a.shipment.shipment_id
    _complete_compliance(sid_a, db_path)
    dna_a = analyze_and_persist_shipment_documents(sid_a, db_path=db_path)
    assert dna_a["document_stage_passed"] is True
    confirm_hs(sid_a, "73241000", confirmed_by="exporter_wf", db_path=db_path)

    # Shipment B (gross < net weight sanity fail) -> blocked independently of Shipment A!
    res_b = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv_b.pdf",
        packing_list_file_bytes=_pkl_pdf(net=6600.0, gross=6000.0),
        packing_list_filename="pkl_b.pdf",
        extra_documents=_supporting_docs("t13b"),
        db_path=db_path,
        owner_user_id="USR-EXP",
    )
    sid_b = res_b.shipment.shipment_id
    _complete_compliance(sid_b, db_path)
    try:
        analyze_and_persist_shipment_documents(sid_b, db_path=db_path)
        assert False, "Expected WorkflowBlockedError on gross < net intake failure"
    except WorkflowBlockedError:
        pass

    # Shipment A remains unlocked & passes Passport + Reviewer Approval + IMPEX Export
    reloaded_a = get_owned_shipment(sid_a, "USR-EXP", db_path=db_path)
    assert reloaded_a.workflow_gate.stages["passport"].unlocked is True
    passport = assemble_passport(sid_a, db_path=db_path)
    assert passport["approval_requirements"] == []
    approved = approve_passport(sid_a, "reviewer_wf", "APPROVE", "Compliance Reviewer", db_path=db_path)
    assert approved["approval_status"] == "approved"
    impex = export_live_impex_json(sid_a, db_path=db_path)
    assert Path(impex["file_path"]).exists()
    pdf_path = export_passport_pdf(sid_a, db_path=db_path)
    assert Path(pdf_path).exists()

    # Empty intake rejected cleanly
    try:
        parse_intake(prompt_text="", db_path=db_path, owner_user_id="USR-EXP")
        assert False, "Empty intake should be rejected"
    except ValueError:
        pass


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        tests = [
            test_01_documents_only_intake,
            test_02_text_and_documents_agree,
            test_03_shipment_text_contradicts_documents_and_resolves,
            test_04_invoice_and_packing_list_disagree_and_replace_single_doc,
            test_05_matching_declared_hs_verifies_without_generation,
            test_06_conflicting_declared_hs_blocks_hs_stage,
            test_07_absent_hs_uses_ai_generation_and_enforces_revalidation,
            test_08_same_invalid_or_incompatible_hs_blocked,
            test_09_and_10_mandatory_vs_optional_fields,
            test_11_and_12_route_bypass_and_document_replacement_invalidation,
            test_13_to_17_multilingual_isolation_ocr_and_full_e2e,
        ]
        for fn in tests:
            sub = root / fn.__name__
            sub.mkdir(parents=True, exist_ok=True)
            fn(sub)
            print(f"PASS {fn.__name__}")
        print(f"ALL {len(tests)} DOCUMENT-FIRST WORKFLOW TESTS PASSED")
