"""End-to-end stability, persistence, document lifecycle, and regression tests (Tests 1-9)."""

import hashlib
import json
import sys
import tempfile
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

import fitz  # PyMuPDF

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings
from app.database import get_connection, init_db
from app.schemas import ShipmentUpdateRequest
from app.services.benefit_iq import evaluate_benefits
from app.services.doc_dna import analyze_and_persist_shipment_documents
from app.services.intake_hs import (
    add_documents_to_owned_shipment,
    authorize_shipment_access,
    classify_hs_bm25,
    confirm_hs,
    get_owned_shipment,
    list_owned_shipments,
    parse_intake,
    remove_owned_shipment_document,
    update_owned_shipment,
    validate_shipment_for_approval,
)


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def _seed_user(db_path: Path, user_id: str, username: str, role: str = "Exporter") -> None:
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO users (
                id, username, password_hash, role, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 1, ?, ?)
            """,
            (user_id, username, "not-used-in-service-test", role, now, now),
        )
        conn.commit()
    finally:
        conn.close()


def _setup_env(tmp_dir: Path):
    db_path = tmp_dir / "test_pramaan.db"
    uploads_dir = tmp_dir / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    settings.UPLOADS_DIR = uploads_dir
    init_db(db_path)
    _seed_user(db_path, "USR-A", "exporter_a", "Exporter")
    _seed_user(db_path, "USR-B", "exporter_b", "Exporter")
    _seed_user(db_path, "USR-REV", "reviewer_1", "Compliance Reviewer")
    return db_path, uploads_dir


def test_1_prompt_persistence_and_reextraction_without_duplication(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    original_prompt = (
        "मुंबईमधून UAE ला 1200 stainless steel kitchen sinks export करायचे आहेत. "
        "FOB value ₹42,00,000, payment LC, shipment date 2026-12-28."
    )
    created = parse_intake(
        prompt_text=original_prompt,
        db_path=db_path,
        owner_user_id="USR-A",
    )
    shipment_id = created.shipment.shipment_id
    assert created.shipment.original_input_text == original_prompt
    assert created.shipment.destination_country == "AE"
    assert created.shipment.quantity == 1200
    assert created.shipment.fob_value_inr == 4200000.0

    # Edit prompt on existing shipment: must update the SAME shipment, not duplicate
    updated_prompt = (
        "Exporting 1500 knitted cotton T-shirts from Tirupur to Germany, "
        "FOB INR 50,00,000, payment LC, shipment date 2026-12-30."
    )
    updated = add_documents_to_owned_shipment(
        shipment_id=shipment_id,
        owner_user_id="USR-A",
        actor="exporter_a",
        prompt_text=updated_prompt,
        db_path=db_path,
    )
    assert updated.shipment.shipment_id == shipment_id
    assert updated.shipment.original_input_text == updated_prompt
    assert updated.shipment.quantity == 1500
    assert updated.shipment.destination_country == "DE"
    assert len(list_owned_shipments("USR-A", db_path=db_path)) == 1


def test_2_attachment_persistence_all_slots_across_reloads(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_pdf = _make_pdf_bytes(
        "Commercial Invoice No: INV-101\nProduct description: Cotton knit T-shirts\nQuantity: 5000 PCS\nFOB value: INR 5000000"
    )
    pkl_pdf = _make_pdf_bytes(
        "Packing List\nProduct description: Cotton knit T-shirts\nQuantity: 5000 PCS\nNet Weight: 1250 kg"
    )
    po_pdf = _make_pdf_bytes("Buyer Purchase Order PO-9988")
    coo_pdf = _make_pdf_bytes("Certificate of Origin India")
    sup_pdf = _make_pdf_bytes("Domestic Supplier Invoice SUP-77")

    created = parse_intake(
        prompt_text="5000 PCS cotton knit T-shirts from Tirupur to Germany, FOB INR 5000000, shipment date 2026-12-18",
        invoice_file_bytes=inv_pdf,
        invoice_filename="invoice.pdf",
        packing_list_file_bytes=pkl_pdf,
        packing_list_filename="packing_list.pdf",
        extra_documents=[
            ("buyer_po", "buyer_po.pdf", po_pdf),
            ("certificate_of_origin", "coo.pdf", coo_pdf),
            ("supplier_invoice", "supplier.pdf", sup_pdf),
        ],
        db_path=db_path,
        owner_user_id="USR-A",
    )
    sid = created.shipment.shipment_id
    reloaded = get_owned_shipment(sid, "USR-A", db_path=db_path)
    assert len(reloaded.shipment.source_documents) == 5
    doc_types = {d.doc_type for d in reloaded.shipment.source_documents}
    assert doc_types == {
        "commercial_invoice",
        "packing_list",
        "buyer_po",
        "certificate_of_origin",
        "supplier_invoice",
    }
    for doc in reloaded.shipment.source_documents:
        assert doc.document_id
        assert doc.mime_type == "application/pdf"
        assert (doc.file_size or 0) > 0
        assert doc.sha256_hash
        if doc.doc_type in {"commercial_invoice", "packing_list"}:
            assert doc.extraction_status == "extracted"
        else:
            assert doc.extraction_status == "uploaded_not_analyzed"


def test_3_document_removal_duplicate_detection_and_cross_shipment_reuse(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_v1 = _make_pdf_bytes("Commercial Invoice V1\nProduct description: Brass valves\nQuantity: 200 PCS\nFOB value: INR 300000")
    inv_v2 = _make_pdf_bytes("Commercial Invoice V2 Modified\nProduct description: Brass valves\nQuantity: 250 PCS\nFOB value: INR 350000")

    s1 = parse_intake(
        prompt_text="200 PCS brass valves from Pune to Germany, FOB INR 300000, shipment date 2026-12-20",
        db_path=db_path,
        owner_user_id="USR-A",
    ).shipment.shipment_id
    s2 = parse_intake(
        prompt_text="200 PCS brass valves from Pune to UAE, FOB INR 300000, shipment date 2026-12-21",
        db_path=db_path,
        owner_user_id="USR-A",
    ).shipment.shipment_id

    attached = add_documents_to_owned_shipment(
        s1, "USR-A", "exporter_a",
        invoice_file_bytes=inv_v1, invoice_filename="invoice.pdf",
        db_path=db_path,
    )
    assert len(attached.shipment.source_documents) == 1
    doc_id = attached.shipment.source_documents[0].document_id
    assert doc_id

    # Same content with DIFFERENT filename on SAME shipment -> blocked as duplicate
    try:
        add_documents_to_owned_shipment(
            s1, "USR-A", "exporter_a",
            invoice_file_bytes=inv_v1, invoice_filename="renamed_invoice.pdf",
            db_path=db_path,
        )
        assert False, "Expected duplicate content error"
    except ValueError as exc:
        assert "already attached" in str(exc)

    # Same filename with DIFFERENT content on SAME shipment -> allowed
    attached_v2 = add_documents_to_owned_shipment(
        s1, "USR-A", "exporter_a",
        invoice_file_bytes=inv_v2, invoice_filename="invoice.pdf",
        db_path=db_path,
    )
    assert len(attached_v2.shipment.source_documents) == 2

    # Same content attached to ANOTHER shipment s2 -> allowed
    attached_s2 = add_documents_to_owned_shipment(
        s2, "USR-A", "exporter_a",
        invoice_file_bytes=inv_v1, invoice_filename="invoice.pdf",
        db_path=db_path,
    )
    assert len(attached_s2.shipment.source_documents) == 1

    # Remove inv_v1 from s1 -> succeeds, removes from source_documents & allows re-upload to s1
    after_remove = remove_owned_shipment_document(s1, doc_id, "USR-A", "exporter_a", db_path=db_path)
    assert len(after_remove.shipment.source_documents) == 1
    assert all(d.document_id != doc_id for d in after_remove.shipment.source_documents)

    reattached = add_documents_to_owned_shipment(
        s1, "USR-A", "exporter_a",
        invoice_file_bytes=inv_v1, invoice_filename="invoice.pdf",
        db_path=db_path,
    )
    assert len(reattached.shipment.source_documents) == 2


def test_4_multi_shipment_isolation_and_user_ownership(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_a = _make_pdf_bytes("Product description: Copper fittings\nQuantity: 100 PCS\nFOB value: INR 100000")
    s_a = parse_intake(
        prompt_text="100 PCS copper fittings from Mumbai to Germany, FOB INR 100000, shipment date 2026-12-18",
        invoice_file_bytes=inv_a, invoice_filename="inv_a.pdf",
        db_path=db_path, owner_user_id="USR-A",
    )
    sid_a = s_a.shipment.shipment_id
    doc_a = s_a.shipment.source_documents[0].document_id

    for action in (
        lambda: get_owned_shipment(sid_a, "USR-B", db_path=db_path),
        lambda: remove_owned_shipment_document(sid_a, doc_a, "USR-B", "exporter_b", db_path=db_path),
        lambda: authorize_shipment_access(sid_a, "USR-B", "Exporter", db_path=db_path),
    ):
        try:
            action()
            assert False, "Expected ownership KeyError"
        except KeyError:
            pass

    authorize_shipment_access(sid_a, "USR-REV", "Compliance Reviewer", db_path=db_path)


def test_5_invalid_upload_does_not_corrupt_existing_shipment(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    valid_inv = _make_pdf_bytes("Product description: Steel bolts\nQuantity: 500 PCS\nFOB value: INR 250000")
    res = parse_intake(
        prompt_text="500 PCS steel bolts from Pune to Germany, FOB INR 250000, shipment date 2026-12-20",
        invoice_file_bytes=valid_inv, invoice_filename="valid_inv.pdf",
        db_path=db_path, owner_user_id="USR-A",
    )
    sid = res.shipment.shipment_id

    for bad_bytes in (b"", b"NOT A REAL PDF FILE"):
        try:
            add_documents_to_owned_shipment(
                sid, "USR-A", "exporter_a",
                packing_list_file_bytes=bad_bytes, packing_list_filename="bad.pdf",
                db_path=db_path,
            )
            assert False, "Expected ValueError on invalid/empty file"
        except ValueError:
            pass

    still_intact = get_owned_shipment(sid, "USR-A", db_path=db_path)
    assert len(still_intact.shipment.source_documents) == 1
    assert still_intact.shipment.original_input_text is not None


def test_6_independent_document_extraction_preserves_mismatches(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_pdf = _make_pdf_bytes(
        "Commercial Invoice\nExporter legal name: Aarav Engineering Exports Pvt Ltd\n"
        "Product description: Stainless steel kitchen sinks\nQuantity: 1200 PCS\nFOB value: INR 4200000"
    )
    pkl_pdf = _make_pdf_bytes(
        "Packing List\nExporter legal name: Aarav Engineering Exports Pvt Ltd\n"
        "Product description: Stainless steel kitchen sinks\nQuantity: 1150 PCS\nNet Weight: 6000 kg"
    )
    created = parse_intake(
        prompt_text="1200 PCS stainless steel kitchen sinks from Ahmedabad to Dubai UAE, FOB INR 4200000, shipment date 2026-12-28",
        invoice_file_bytes=inv_pdf, invoice_filename="invoice.pdf",
        packing_list_file_bytes=pkl_pdf, packing_list_filename="packing_list.pdf",
        db_path=db_path, owner_user_id="USR-A",
    )
    docs = {d.doc_type: d.extracted_fields for d in created.shipment.source_documents}
    assert docs["commercial_invoice"]["quantity"] == 1200
    assert docs["packing_list"]["quantity"] == 1150
    assert docs["packing_list"]["net_weight_kg"] == 6000
    assert any(c.field == "quantity" for c in created.extraction_conflicts)


def test_7_aarav_engineering_sinks_e2e_workflow(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_pdf = _make_pdf_bytes(
        "COMMERCIAL INVOICE\nExporter: Aarav Engineering Exports Pvt Ltd\nIEC: AABCA7824K\n"
        "Invoice Number: AEE-2026-089\nInvoice Date: 2026-12-12\n"
        "Importer: Emirates Kitchen Solutions LLC\nImporter Country: AE\n"
        "Country of Origin: IN\nDestination Country: AE\nIncoterm: FOB\nPayment Terms: LC\n"
        "Shipment Date: 2026-12-28\nProduct description: Stainless steel kitchen sinks\n"
        "HS Code: 73241000\nQuantity: 1200 PCS\nFOB Value: INR 4200000\n"
        "Net Weight: 6000 KG\nGross Weight: 6600 KG\nTotal Packages: 120 Cartons"
    )
    pkl_pdf = _make_pdf_bytes(
        "PACKING LIST\nExporter: Aarav Engineering Exports Pvt Ltd\nIEC: AABCA7824K\n"
        "Invoice Number: AEE-2026-089\nImporter: Emirates Kitchen Solutions LLC\nImporter Country: AE\n"
        "Country of Origin: IN\nDestination Country: AE\nIncoterm: FOB\n"
        "Product description: Stainless steel kitchen sinks\nHS Code: 73241000\n"
        "Quantity: 1200 PCS\nNet Weight: 6000 KG\nGross Weight: 6600 KG\nTotal Packages: 120 Cartons"
    )
    res = parse_intake(
        prompt_text=(
            "Exporter Legal Name: Aarav Engineering Exports Pvt Ltd, IEC: AABCA7824K, "
            "Exporter Category: Manufacturer Exporter, GST Route: LUT, Input Sourcing: Domestic, "
            "Product: Stainless steel kitchen sinks, HS Code: 73241000, Quantity: 1200 PCS, "
            "Origin: Ahmedabad, India (IN), Destination: Dubai, UAE (AE), FOB Value: ₹42,00,000, "
            "Incoterm: FOB, Payment Terms: LC, Trade Agreement: India-UAE CEPA, "
            "Shipment Date: 2026-12-28, Invoice Number: AEE-2026-089, Invoice Date: 2026-12-12, "
            "Importer: Emirates Kitchen Solutions LLC, Importer Country: UAE (AE)."
        ),
        invoice_file_bytes=inv_pdf,
        invoice_filename="aarav_inv.pdf",
        packing_list_file_bytes=pkl_pdf,
        packing_list_filename="aarav_pkl.pdf",
        extra_documents=[
            ("buyer_po", "po7.pdf", _make_pdf_bytes("Buyer PO T7")),
            ("supplier_invoice", "sup7.pdf", _make_pdf_bytes("Supplier Inv T7")),
            ("production_technical_specification", "spec7.pdf", _make_pdf_bytes("Spec T7")),
            ("manufacturer_declaration", "mfg7.pdf", _make_pdf_bytes("Mfg T7")),
            ("bill_of_lading", "bol7.pdf", _make_pdf_bytes("B/L T7")),
            ("country_of_origin_marking_evidence", "origin7.pdf", _make_pdf_bytes("Origin T7")),
        ],
        db_path=db_path,
        owner_user_id="USR-A",
    )
    sid = res.shipment.shipment_id
    dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert dna["document_stage_passed"] is True

    confirmed = confirm_hs(sid, "73241000", confirmed_by="exporter_a", db_path=db_path)
    assert confirmed.hs_confirmed is True
    assert confirmed.confirmed_hs8 == "73241000"

    requirements = validate_shipment_for_approval(confirmed, db_path=db_path)
    assert requirements == [], f"Unexpected missing requirements: {requirements}"

    benefit_res = evaluate_benefits(
        shipment_id=sid,
        confirmed_hs8="73241000",
        dest_country="AE",
        fob_value_inr=confirmed.fob_value_inr,
        quantity=confirmed.quantity,
        shipment_date=confirmed.shipment_date or date(2026, 12, 28),
        use_advance_authorisation=False,
        exporter_category="DTA",
    )
    assert benefit_res.solver_status in ("OPTIMAL", "FEASIBLE")


def test_8_multilingual_intake_parity(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inputs = [
        "Exporting 5000 knitted cotton T-shirts from Tirupur to Germany, FOB 50 lakh rupees, payment terms LC, shipment date 2026-12-28.",
        "तिरुपुर से जर्मनी में 5000 बुनी हुई सूती टी-शर्ट का निर्यात करना है। FOB मूल्य 50 लाख रुपये है, भुगतान LC से होगा और शिपमेंट की तारीख 28 दिसंबर 2026 है।",
        "तिरुपूर येथून जर्मनीला 5000 सुती टी-शर्ट निर्यात करायचे आहेत. FOB किंमत 50 लाख रुपये आहे. पेमेंट LC द्वारे होईल आणि शिपमेंटची तारीख 28 डिसेंबर 2026 आहे.",
    ]
    for raw in inputs:
        parsed = parse_intake(prompt_text=raw, db_path=db_path, owner_user_id="USR-A")
        assert parsed.shipment.original_input_text == raw
        assert parsed.shipment.destination_country == "DE"
        assert parsed.shipment.quantity == 5000
        assert parsed.shipment.fob_value_inr == 5000000.0


def test_9_dependency_invalidation_marks_assessments_stale(tmp_path: Path):
    db_path, _ = _setup_env(tmp_path)
    inv_pdf = _make_pdf_bytes(
        "COMMERCIAL INVOICE\nExporter: Kaveri Knitwear Pvt Ltd\nIEC: AAACK1234F\n"
        "Invoice Number: INV-901\nInvoice Date: 2026-12-10\nImporter: EuroTextil GmbH\nImporter Country: DE\n"
        "Country of Origin: IN\nDestination Country: DE\nIncoterm: FOB\nPayment Terms: LC\nShipment Date: 2026-12-18\n"
        "Product description: Cotton knit T-shirts\nHS Code: 61091000\nQuantity: 5000 PCS\nFOB Value: INR 5000000\n"
        "Net Weight: 1250 KG\nGross Weight: 1320 KG\nTotal Packages: 100 Cartons"
    )
    pkl_pdf = _make_pdf_bytes(
        "PACKING LIST\nExporter: Kaveri Knitwear Pvt Ltd\nIEC: AAACK1234F\n"
        "Invoice Number: INV-901\nImporter: EuroTextil GmbH\nImporter Country: DE\n"
        "Country of Origin: IN\nDestination Country: DE\nIncoterm: FOB\n"
        "Product description: Cotton knit T-shirts\nHS Code: 61091000\nQuantity: 5000 PCS\n"
        "Net Weight: 1250 KG\nGross Weight: 1320 KG\nTotal Packages: 100 Cartons"
    )
    res = parse_intake(
        prompt_text=(
            "Exporter: Kaveri Knitwear Pvt Ltd, IEC: AAACK1234F, Manufacturer Exporter, LUT, Domestic, "
            "5000 PCS cotton knit T-shirts from Tirupur to Germany, FOB INR 5000000, shipment date 2026-12-18"
        ),
        invoice_file_bytes=inv_pdf, invoice_filename="inv.pdf",
        packing_list_file_bytes=pkl_pdf, packing_list_filename="pkl.pdf",
        extra_documents=[
            ("buyer_po", "po9.pdf", _make_pdf_bytes("Buyer PO T9")),
            ("supplier_invoice", "sup9.pdf", _make_pdf_bytes("Supplier Inv T9")),
            ("production_technical_specification", "spec9.pdf", _make_pdf_bytes("Spec T9")),
            ("manufacturer_declaration", "mfg9.pdf", _make_pdf_bytes("Mfg T9")),
            ("bill_of_lading", "bol9.pdf", _make_pdf_bytes("B/L T9")),
            ("country_of_origin_marking_evidence", "origin9.pdf", _make_pdf_bytes("Origin T9")),
        ],
        db_path=db_path, owner_user_id="USR-A",
    )
    sid = res.shipment.shipment_id
    doc_id = res.shipment.source_documents[0].document_id
    analyze_and_persist_shipment_documents(sid, db_path=db_path)
    confirm_hs(sid, "61091000", confirmed_by="exporter_a", db_path=db_path)

    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(db_path)
    conn.execute(
        """
        INSERT INTO assessments (
            id, shipment_id, rule_snapshot_id, passport_json,
            readiness_score, approval_status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
        """,
        (f"ASM-{uuid.uuid4().hex[:8]}", sid, "SNAP-1", json.dumps({"ok": True}), 90.0, now),
    )
    conn.commit()
    conn.close()

    # Removing an attached document marks pending assessments stale
    remove_owned_shipment_document(sid, doc_id, "USR-A", "exporter_a", db_path=db_path)
    conn = get_connection(db_path)
    status_row = conn.execute(
        "SELECT approval_status FROM assessments WHERE shipment_id = ?", (sid,)
    ).fetchone()
    conn.close()
    assert status_row["approval_status"] == "stale"

    # Changing product_description via update resets hs_confirmed and status
    updated = update_owned_shipment(
        sid,
        owner_user_id="USR-A",
        actor="exporter_a",
        update=ShipmentUpdateRequest(product_description="Stainless steel kitchen sinks"),
        db_path=db_path,
    )
    assert updated.shipment.hs_confirmed is False
    assert updated.shipment.confirmed_hs8 is None
    assert updated.shipment.status == "draft"


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        tests = [
            test_1_prompt_persistence_and_reextraction_without_duplication,
            test_2_attachment_persistence_all_slots_across_reloads,
            test_3_document_removal_duplicate_detection_and_cross_shipment_reuse,
            test_4_multi_shipment_isolation_and_user_ownership,
            test_5_invalid_upload_does_not_corrupt_existing_shipment,
            test_6_independent_document_extraction_preserves_mismatches,
            test_7_aarav_engineering_sinks_e2e_workflow,
            test_8_multilingual_intake_parity,
            test_9_dependency_invalidation_marks_assessments_stale,
        ]
        for fn in tests:
            sub = root / fn.__name__
            sub.mkdir(parents=True, exist_ok=True)
            fn(sub)
            print(f"PASS {fn.__name__}")
        print(f"ALL {len(tests)} STABILITY REGRESSION TESTS PASSED")
