"""Automated regression tests for PRAMAAN's 8 Mandatory Document Upload & Progression Gate."""

from __future__ import annotations

import io
import os
import sys
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

import fitz  # PyMuPDF
from fastapi import HTTPException
from PIL import Image

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

os.environ.setdefault("JWT_SECRET", "test-only-secret-change-in-production")
os.environ.setdefault("JWT_EXPIRE_MINUTES", "30")

from app.auth import AuthUser
from app.api.benefit_iq import evaluate_shipment_endpoint
from app.api.documents import analyze_shipment_documents_endpoint
from app.api.hs import classify_hs_endpoint, confirm_hs_endpoint
from app.api.intake import download_shipment_document_endpoint
from app.api.passport import get_passport_endpoint
from app.config import settings
from app.database import get_connection, init_db
import app.services.doc_dna as doc_dna_mod
import app.services.doc_extractor as doc_extractor_mod
import app.services.intake_hs as intake_hs_mod
import app.services.ocr_pipeline as ocr_pipeline_mod
from app.schemas import HSClassifyRequest, HSConfirmationRequest, ShipmentUpdateRequest
from app.services.doc_dna import analyze_and_persist_shipment_documents, evaluate_document_dna
from app.services.intake_hs import (
    add_documents_to_owned_shipment,
    confirm_hs,
    get_owned_shipment,
    parse_intake,
    remove_owned_shipment_document,
    update_owned_shipment,
)
from app.services.workflow_gate import MANDATORY_DOCUMENT_SPECS, WorkflowBlockedError, require_workflow_stage


def _pdf(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 60), text)
    raw = doc.tobytes()
    doc.close()
    return raw


def _png_bytes(color: tuple[int, int, int] = (20, 80, 140)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def _jpeg_bytes(color: tuple[int, int, int] = (180, 90, 20)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="JPEG")
    return buf.getvalue()


def _setup(tmp_dir: Path) -> Path:
    db_path = tmp_dir / "supp_docs.db"
    uploads = tmp_dir / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    settings.DATABASE_PATH = db_path
    settings.UPLOADS_DIR = uploads
    init_db(db_path)
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(db_path)
    try:
        for uid, uname, role in (
            ("USR-EXP-1", "exp_one", "Exporter"),
            ("USR-EXP-2", "exp_two", "Exporter"),
            ("USR-REV-1", "rev_one", "Compliance Reviewer"),
        ):
            conn.execute(
                "INSERT OR IGNORE INTO users (id, username, password_hash, role, active, created_at, updated_at) "
                "VALUES (?, ?, 'x', ?, 1, ?, ?)",
                (uid, uname, role, now, now),
            )
        conn.commit()
    finally:
        conn.close()
    return db_path


def _inv_pdf() -> bytes:
    return _pdf(
        "COMMERCIAL INVOICE\n"
        "Exporter: Aarav Engineering Exports Pvt Ltd\n"
        "IEC: AABCA7824K\n"
        "Invoice Number: AEE-2026-089\n"
        "Invoice Date: 2026-12-12\n"
        "Importer: Emirates Kitchen Solutions LLC\n"
        "Importer Country: AE\n"
        "Country of Origin: India (IN)\n"
        "Destination Country: UAE (AE)\n"
        "Incoterm: FOB\n"
        "Payment Terms: LC\n"
        "Shipment Date: 2026-12-28\n"
        "Product description: Stainless steel kitchen sinks\n"
        "HS Code: 73241000\n"
        "Quantity: 1200 PCS\n"
        "Unit Price: INR 3500\n"
        "FOB Value: INR 4200000\n"
        "Net Weight: 6000 KG\n"
        "Gross Weight: 6600 KG\n"
        "Total Packages: 120 Cartons\n"
    )


def _pkl_pdf() -> bytes:
    return _pdf(
        "PACKING LIST\n"
        "Exporter: Aarav Engineering Exports Pvt Ltd\n"
        "IEC: AABCA7824K\n"
        "Invoice Number: AEE-2026-089\n"
        "Importer: Emirates Kitchen Solutions LLC\n"
        "Importer Country: AE\n"
        "Country of Origin: India (IN)\n"
        "Destination Country: UAE (AE)\n"
        "Incoterm: FOB\n"
        "Product description: Stainless steel kitchen sinks\n"
        "HS Code: 73241000\n"
        "Quantity: 1200 PCS\n"
        "Net Weight: 6000 KG\n"
        "Gross Weight: 6600 KG\n"
        "Total Packages: 120 Cartons\n"
    )


def _supporting_six(tag: str = "s1") -> list[tuple[str, str, bytes]]:
    # Intentionally inject decoy commercial values inside supporting docs to verify they are NEVER parsed or used!
    return [
        (
            "BUYER_PURCHASE_ORDER",
            f"buyer_po_{tag}.pdf",
            _pdf(f"PO-FAKE-{tag}\nProduct: DECOY WOODEN CHAIRS\nQuantity: 99999\nFOB: USD 888888"),
        ),
        (
            "SUPPLIER_INVOICE",
            f"supplier_inv_{tag}.pdf",
            _pdf(f"SUP-FAKE-{tag}\nProduct: DECOY ALUMINIUM\nHS Code: 99999999"),
        ),
        (
            "PRODUCTION_TECHNICAL_SPECIFICATION",
            f"tech_spec_{tag}.pdf",
            _pdf(f"SPEC-{tag}\nComposition: SS 304 1.0mm thickness"),
        ),
        (
            "MANUFACTURER_DECLARATION",
            f"mfg_decl_{tag}.pdf",
            _pdf(f"MFG-DECL-{tag}\nDeclared origin India"),
        ),
        (
            "BILL_OF_LADING",
            f"bol_{tag}.pdf",
            _pdf(f"B/L-{tag}\nCarrier: Maersk Line"),
        ),
        (
            "COUNTRY_OF_ORIGIN_MARKING_EVIDENCE",
            f"origin_mark_{tag}.png",
            _png_bytes((30, 140, 210)),
        ),
    ]


def _complete_fields(sid: str, owner: str, db_path: Path):
    return update_owned_shipment(
        sid,
        owner_user_id=owner,
        actor="tester",
        update=ShipmentUpdateRequest(
            exporter_type="Manufacturer Exporter",
            gst_route="LUT",
            input_sourcing="Domestic",
            payment_terms="LC",
        ),
        db_path=db_path,
    )


def test_1_empty_description_and_document_only_intake_saves_docs_and_fields(tmp_path: Path):
    db_path = _setup(tmp_path)

    # 1a. Document-only with Packing List + supporting doc (where product_description is missing on PL or omitted) -> STILL saves draft + docs!
    pl_only = _pdf("PACKING LIST\nExporter: Demo Craft Pvt Ltd\nNet Weight: 250 KG\nGross Weight: 270 KG")
    created_pl = parse_intake(
        prompt_text="",
        packing_list_file_bytes=pl_only,
        packing_list_filename="pl_only.pdf",
        extra_documents=[("BILL_OF_LADING", "bol_only.pdf", _pdf("B/L-ONLY-001"))],
        db_path=db_path,
        owner_user_id="USR-EXP-1",
    )
    assert created_pl.shipment.shipment_id.startswith("SHP-")
    assert len(created_pl.shipment.source_documents) == 2
    assert created_pl.shipment.net_weight_kg == 250.0
    assert "product_description" in created_pl.missing_fields

    # 1b. Manual draft without description or files initially -> saves empty draft so manual fields can be filled
    manual_draft = parse_intake(
        prompt_text="",
        allow_empty_draft=True,
        db_path=db_path,
        owner_user_id="USR-EXP-1",
    )
    assert manual_draft.shipment.shipment_id.startswith("SHP-")
    assert manual_draft.shipment.status == "draft"
    assert "exporter_name" in manual_draft.missing_fields
    assert "product_description" in manual_draft.missing_fields

    # 1c. Zero of 8 docs -> Document DNA / HS / BenefitIQ / Passport all blocked
    assert manual_draft.workflow_gate is not None
    assert manual_draft.workflow_gate.mandatory_documents_uploaded == 0
    assert len(manual_draft.workflow_gate.missing_mandatory_documents) == 8
    assert manual_draft.workflow_gate.stages["document_dna"].unlocked is False
    for stage in ("document_dna", "hs_intelligence", "benefitiq", "passport"):
        try:
            require_workflow_stage(manual_draft.shipment, required_stage=stage, requested_operation=stage, db_path=db_path)
            assert False, f"Expected block with 0/8 docs at {stage}"
        except WorkflowBlockedError as exc:
            assert exc.status_code == 409


def test_2_seven_of_eight_blocked_and_eight_of_eight_unlocks_end_to_end(tmp_path: Path):
    db_path = _setup(tmp_path)
    # Create document-only shipment with Invoice + Packing List + 5/6 supporting docs (7 of 8 total)
    six = _supporting_six("7of8")
    seven_extra = six[:5]  # omit Country of Origin Marking Evidence
    created = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv_78.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl_78.pdf",
        extra_documents=seven_extra,
        db_path=db_path,
        owner_user_id="USR-EXP-1",
    )
    sid = created.shipment.shipment_id
    rec = _complete_fields(sid, "USR-EXP-1", db_path)
    assert rec.workflow_gate is not None
    assert rec.workflow_gate.mandatory_documents_total == 8
    assert rec.workflow_gate.mandatory_documents_uploaded == 7
    assert rec.workflow_gate.missing_mandatory_documents == ["Country of Origin Marking Evidence"]
    assert rec.workflow_gate.stages["document_dna"].unlocked is False

    # Direct API & service bypass checks with 7/8 docs -> HTTP 409 / WorkflowBlockedError
    user1 = AuthUser(id="USR-EXP-1", username="exp_one", role="Exporter")
    try:
        analyze_shipment_documents_endpoint(sid, user=user1)
        assert False, "Expected HTTPException 409 on /documents/analyze with 7/8 docs"
    except HTTPException as exc:
        assert exc.status_code == 409
        assert exc.detail["code"] == "WORKFLOW_PREREQUISITE_NOT_MET"
        assert any("Country of Origin Marking Evidence" in msg for msg in exc.detail["missing_prerequisites"])

    for fn_call in (
        lambda: classify_hs_endpoint(HSClassifyRequest(shipment_id=sid), user=user1),
        lambda: confirm_hs_endpoint(HSConfirmationRequest(shipment_id=sid, hs_code="73241000"), user=user1),
        lambda: evaluate_shipment_endpoint(sid, user=user1),
        lambda: get_passport_endpoint(sid, user=user1),
    ):
        try:
            fn_call()
            assert False, "Expected HTTPException 409 before 8/8 documents complete"
        except HTTPException as exc:
            assert exc.status_code == 409

    # Upload 8th category (photographic JPG Country of Origin Marking Evidence)
    completed = add_documents_to_owned_shipment(
        sid,
        owner_user_id="USR-EXP-1",
        actor="exp_one",
        extra_documents=[("country_of_origin_marking_evidence", "marking_photo.jpg", _jpeg_bytes())],
        db_path=db_path,
    )
    assert completed.workflow_gate is not None
    assert completed.workflow_gate.mandatory_documents_uploaded == 8
    assert completed.workflow_gate.missing_mandatory_documents == []
    assert completed.workflow_gate.stages["document_dna"].unlocked is True

    # Navigation/refresh simulation via fresh reload from SQLite
    reloaded = get_owned_shipment(sid, "USR-EXP-1", db_path=db_path)
    assert len(reloaded.shipment.source_documents) == 8
    assert reloaded.workflow_gate.stages["document_dna"].unlocked is True

    # Preview/Download endpoint returns stored photographic evidence with inline disposition
    mark_doc = next(
        d for d in reloaded.shipment.source_documents if d.doc_type == "country_of_origin_marking_evidence"
    )
    dl_resp = download_shipment_document_endpoint(sid, mark_doc.document_id, user=user1)
    assert dl_resp.status_code == 200
    assert dl_resp.media_type == "image/jpeg"
    assert len(dl_resp.body) > 0

    # Document DNA now passes and compares ONLY Invoice vs Packing List
    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["document_stage_passed"] is True
    confirm_hs(sid, "73241000", confirmed_by="exp_one", db_path=db_path)
    assert get_owned_shipment(sid, "USR-EXP-1", db_path=db_path).workflow_gate.stages["passport"].unlocked is True


def test_3_zero_ocr_zero_llm_zero_twin_pollution_for_supporting_docs(tmp_path: Path):
    db_path = _setup(tmp_path)

    # First create with Commercial Invoice & Packing List + all 6 supporting docs under spy!
    ocr_calls: list[str] = []
    extractor_calls: list[str] = []
    llm_calls: list[str] = []

    orig_extract_doc_record = intake_hs_mod.extract_document_record
    orig_ocr_content = ocr_pipeline_mod.extract_document_content
    orig_gemini_repair = doc_extractor_mod._repair_missing_fields_with_gemini

    def spy_extract_record(*, doc_type, content_bytes, filename=None, document_id=None):
        extractor_calls.append(str(doc_type))
        return orig_extract_doc_record(
            doc_type=doc_type,
            content_bytes=content_bytes,
            filename=filename,
            document_id=document_id,
        )

    def spy_ocr(*args, **kwargs):
        ocr_calls.append("called")
        return orig_ocr_content(*args, **kwargs)

    def spy_llm(*args, **kwargs):
        llm_calls.append("called")
        return orig_gemini_repair(*args, **kwargs)

    intake_hs_mod.extract_document_record = spy_extract_record
    ocr_pipeline_mod.extract_document_content = spy_ocr
    doc_extractor_mod._repair_missing_fields_with_gemini = spy_llm
    try:
        res = parse_intake(
            prompt_text=None,
            invoice_file_bytes=_inv_pdf(),
            invoice_filename="inv_clean.pdf",
            packing_list_file_bytes=_pkl_pdf(),
            packing_list_filename="pkl_clean.pdf",
            extra_documents=_supporting_six("spy"),
            db_path=db_path,
            owner_user_id="USR-EXP-1",
        )
        # Only Commercial Invoice and Packing List may EVER call extract_document_record!
        assert sorted(extractor_calls) == ["commercial_invoice", "packing_list"]
        assert llm_calls == []

        # Decoy values in PO / Supplier Invoice must NEVER pollute Shipment Twin!
        assert "DECOY" not in (res.shipment.product_description or "")
        assert res.shipment.quantity == 1200.0
        assert res.shipment.fob_value == 4200000.0
        assert res.shipment.hs_code == "73241000"

        for doc in res.shipment.source_documents:
            if doc.doc_type not in {"commercial_invoice", "packing_list"}:
                assert doc.extraction_status == "uploaded_not_analyzed"
                assert doc.extracted_fields == {}
                assert doc.extracted_record is None

        # Now add/replace supporting documents -> ZERO calls to extract_document_record, OCR, or LLM!
        extractor_calls.clear()
        ocr_calls.clear()
        llm_calls.clear()

        sid = res.shipment.shipment_id
        _complete_fields(sid, "USR-EXP-1", db_path)
        dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
        assert dna["document_stage_passed"] is True

        add_documents_to_owned_shipment(
            sid,
            owner_user_id="USR-EXP-1",
            actor="exp_one",
            replace_existing=True,
            extra_documents=[("bill_of_lading", "bol_v2.pdf", _pdf("NEW B/L V2 NO PARSE"))],
            db_path=db_path,
        )
        assert extractor_calls == []
        assert ocr_calls == []
        assert llm_calls == []

        # Replacing a supporting doc must NOT clear previously passed Document DNA invoice/PL report!
        after_rep = get_owned_shipment(sid, "USR-EXP-1", db_path=db_path)
        assert after_rep.shipment.doc_dna_passed is True
        assert after_rep.workflow_gate.stages["document_dna"].unlocked is True
    finally:
        intake_hs_mod.extract_document_record = orig_extract_doc_record
        ocr_pipeline_mod.extract_document_content = orig_ocr_content
        doc_extractor_mod._repair_missing_fields_with_gemini = orig_gemini_repair


def test_4_multiple_files_removal_reupload_validation_and_isolation(tmp_path: Path):
    db_path = _setup(tmp_path)
    six = _supporting_six("m1")
    created = parse_intake(
        prompt_text=None,
        invoice_file_bytes=_inv_pdf(),
        invoice_filename="inv_m1.pdf",
        packing_list_file_bytes=_pkl_pdf(),
        packing_list_filename="pkl_m1.pdf",
        extra_documents=six,
        db_path=db_path,
        owner_user_id="USR-EXP-1",
    )
    sid1 = created.shipment.shipment_id
    _complete_fields(sid1, "USR-EXP-1", db_path)
    dna = analyze_and_persist_shipment_documents(sid1, db_path=db_path)
    assert dna["document_stage_passed"] is True

    # Multiple attachments inside Supplier Invoice and Origin Marking Evidence (JPEG + PNG)
    sup2 = _pdf("SUPPLIER INVOICE #2 — Carton Manufacturer")
    photo2 = _jpeg_bytes((220, 40, 40))
    multi = add_documents_to_owned_shipment(
        sid1,
        owner_user_id="USR-EXP-1",
        actor="exp_one",
        extra_documents=[
            ("supplier_invoice", "supplier_2.pdf", sup2),
            ("country_of_origin_marking_evidence", "carton_stamp.jpg", photo2),
        ],
        db_path=db_path,
    )
    sup_docs = [d for d in multi.shipment.source_documents if d.doc_type == "supplier_invoice"]
    mark_docs = [d for d in multi.shipment.source_documents if d.doc_type == "country_of_origin_marking_evidence"]
    assert len(sup_docs) == 2
    assert len(mark_docs) == 2

    # Replace ONE specific supplier invoice without losing the other supplier invoice!
    target_sup_id = sup_docs[0].document_id
    sup_rep = add_documents_to_owned_shipment(
        sid1,
        owner_user_id="USR-EXP-1",
        actor="exp_one",
        replace_existing=True,
        replace_document_id=target_sup_id,
        extra_documents=[("supplier_invoice", "supplier_1_v2.pdf", _pdf("SUPPLIER INV #1 V2"))],
        db_path=db_path,
    )
    sup_names = {d.original_filename for d in sup_rep.shipment.source_documents if d.doc_type == "supplier_invoice"}
    assert sup_names == {"supplier_1_v2.pdf", "supplier_2.pdf"}

    # Duplicate upload on same shipment rejected
    try:
        add_documents_to_owned_shipment(
            sid1,
            owner_user_id="USR-EXP-1",
            actor="exp_one",
            extra_documents=[("supplier_invoice", "dup_sup2.pdf", sup2)],
            db_path=db_path,
        )
        assert False, "Expected ValueError on duplicate SHA-256 upload"
    except ValueError as exc:
        assert "already attached" in str(exc).lower()

    # Unsupported formats, empty files, corrupted bytes rejected without corrupting shipment
    for fname, bad_bytes in (
        ("notes.txt", b"hello text"),
        ("empty.pdf", b""),
        ("fake.png", b"NOT A PNG"),
        ("malware.exe", b"MZ\x90\x00"),
        ("oversize.pdf", b"%PDF-" + (b"0" * (12 * 1024 * 1024 + 10))),
    ):
        try:
            add_documents_to_owned_shipment(
                sid1,
                owner_user_id="USR-EXP-1",
                actor="exp_one",
                extra_documents=[("manufacturer_declaration", fname, bad_bytes)],
                db_path=db_path,
            )
            assert False, f"Expected ValueError on {fname}"
        except ValueError:
            pass

    # Remove single-file mandatory category (Bill of Lading) -> locks Document DNA + updates counter,
    # while keeping doc_dna_report_json intact in SQLite & allowing re-upload of exact same file!
    bol_doc = next(d for d in sup_rep.shipment.source_documents if d.doc_type == "bill_of_lading")
    bol_bytes = _supporting_six("m1")[4][2]
    after_rem = remove_owned_shipment_document(sid1, bol_doc.document_id, "USR-EXP-1", "exp_one", db_path=db_path)
    assert after_rem.workflow_gate.mandatory_documents_uploaded == 7
    assert "Bill of Lading" in after_rem.workflow_gate.missing_mandatory_documents
    assert after_rem.workflow_gate.stages["document_dna"].unlocked is False

    # Re-upload the exact previously removed file -> succeeds!
    reattached = add_documents_to_owned_shipment(
        sid1,
        owner_user_id="USR-EXP-1",
        actor="exp_one",
        extra_documents=[("bill_of_lading", "bol_reattached.pdf", bol_bytes)],
        db_path=db_path,
    )
    assert reattached.workflow_gate.mandatory_documents_uploaded == 8
    assert reattached.workflow_gate.stages["document_dna"].unlocked is True

    # Separate shipment isolation: User 2 can upload the same supplier_2.pdf on their own shipment without conflict,
    # and cannot view or mutate User 1's shipment
    s2 = parse_intake(
        prompt_text=None,
        extra_documents=[("supplier_invoice", "supplier_2.pdf", sup2)],
        db_path=db_path,
        owner_user_id="USR-EXP-2",
    )
    assert s2.shipment.shipment_id != sid1
    assert len(s2.shipment.source_documents) == 1
    try:
        get_owned_shipment(sid1, "USR-EXP-2", db_path=db_path)
        assert False, "Expected KeyError on cross-user shipment isolation"
    except KeyError:
        pass


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        tests = [
            test_1_empty_description_and_document_only_intake_saves_docs_and_fields,
            test_2_seven_of_eight_blocked_and_eight_of_eight_unlocks_end_to_end,
            test_3_zero_ocr_zero_llm_zero_twin_pollution_for_supporting_docs,
            test_4_multiple_files_removal_reupload_validation_and_isolation,
        ]
        for fn in tests:
            sub = root / fn.__name__
            sub.mkdir(parents=True, exist_ok=True)
            fn(sub)
            print(f"PASS {fn.__name__}")
        print(f"ALL {len(tests)} MANDATORY SUPPORTING DOCUMENT TESTS PASSED")
