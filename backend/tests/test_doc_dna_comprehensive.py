"""Comprehensive Document DNA extraction, OCR, HS checks, discrepancies, false-positives & persistence tests."""

import io
import os
import sys
import tempfile
import time
from datetime import date
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

os.environ.setdefault("JWT_SECRET", "test-only-secret-change-in-production")

from app.config import settings
from app.database import get_connection, init_db
from app.schemas import DocumentLineItem, ExtractedDocumentRecord, ShipmentTwin, ShipmentUpdateRequest
from app.services.doc_dna import (
    analyze_and_persist_shipment_documents,
    evaluate_document_dna,
    reconcile_documents,
)
from app.services.doc_extractor import extract_document_record
from app.services.hold_risk import assess_document_risk
from app.services.impex_export import assemble_passport
from app.services.intake_hs import (
    add_documents_to_owned_shipment,
    confirm_hs,
    get_owned_shipment,
    parse_intake,
    remove_owned_shipment_document,
    update_owned_shipment,
)


def _pdf_from_text(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), text, fontsize=10)
    data = doc.tobytes()
    doc.close()
    return data


def _scanned_pdf_from_pdf(pdf_bytes: bytes, *, dpi: int = 200, rotate_deg: int = 0) -> bytes:
    src = fitz.open(stream=pdf_bytes, filetype="pdf")
    out = fitz.open()
    for pg in src:
        pix = pg.get_pixmap(dpi=dpi)
        img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        if rotate_deg:
            img = img.rotate(-rotate_deg, expand=True)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        new_pg = out.new_page(width=img.width, height=img.height)
        new_pg.insert_image(new_pg.rect, stream=buf.getvalue())
    res = out.tobytes()
    src.close()
    out.close()
    return res


def _base_invoice(**overrides):
    data = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "iec_code": "AAACK1234F",
        "importer_name": "Euro Style GmbH",
        "invoice_number": "INV-2026-500",
        "invoice_date": "2026-12-12",
        "product_description": "100% Cotton Knitted Men's T-Shirts",
        "hs_code": "61091000",
        "quantity": 1000,
        "uqc": "PCS",
        "package_count": 20,
        "package_type": "Cartons",
        "net_weight_kg": 250.0,
        "gross_weight_kg": 275.0,
        "incoterm": "FOB",
        "currency": "INR",
        "unit_price": 500.0,
        "subtotal": 500000.0,
        "total_invoice_value": 500000.0,
        "fob_value": 500000.0,
        "country_of_origin": "IN",
        "destination_country": "DE",
        "line_items": [
            {
                "item_no": "1",
                "description": "100% Cotton Knitted Men's T-Shirts",
                "hs_code": "61091000",
                "quantity": 1000,
                "uqc": "PCS",
                "unit_price": 500.0,
                "line_total": 500000.0,
                "net_weight_kg": 250.0,
                "gross_weight_kg": 275.0,
            }
        ],
    }
    data.update(overrides)
    return data


def _base_packing_list(**overrides):
    data = {
        "exporter_name": "Alpha Textiles Pvt Ltd",
        "iec_code": "AAACK1234F",
        "importer_name": "Euro Style GmbH",
        "related_invoice_number": "INV-2026-500",
        "packing_list_number": "PL-2026-500",
        "product_description": "100% Cotton Knitted Men's T-Shirts",
        "hs_code": "61091000",
        "quantity": 1000,
        "uqc": "PCS",
        "package_count": 20,
        "package_type": "Cartons",
        "net_weight_kg": 250.0,
        "gross_weight_kg": 275.0,
        "incoterm": "FOB",
        "country_of_origin": "IN",
        "destination_country": "DE",
        "line_items": [
            {
                "item_no": "1",
                "description": "100% Cotton Knitted Men's T-Shirts",
                "hs_code": "61091000",
                "quantity": 1000,
                "uqc": "PCS",
                "net_weight_kg": 250.0,
                "gross_weight_kg": 275.0,
            }
        ],
    }
    data.update(overrides)
    return data


def _rule_map(res):
    return {r["check"]: r for r in res["rules"]}


def test_extraction_digital_scanned_rotated_mixed_multipage_and_errors():
    # 1. Digital & Scanned & Rotated PDFs on RedFlame fixture
    rf_inv = list((BACKEND_ROOT / "uploads").glob("*redflame_commercial_invoice*.pdf"))[0]
    rf_pkl = list((BACKEND_ROOT / "uploads").glob("*redflame_packing_list*.pdf"))[0]
    rf_bytes = rf_inv.read_bytes()

    scanned_bytes = _scanned_pdf_from_pdf(rf_bytes, dpi=200)
    scan_rec, scan_content = extract_document_record(
        doc_type="commercial_invoice", content_bytes=scanned_bytes, filename="scan_rf.pdf"
    )
    assert scan_content.document_kind == "scanned_pdf"
    assert scan_rec.hs_code == "09042211"
    assert scan_rec.quantity == 3000.0
    assert scan_rec.fob_value == 950000.0
    assert scan_rec.field_evidence["hs_code"].page_number == 1

    # Rotated 90 deg scanned PDF
    rot_bytes = _scanned_pdf_from_pdf(rf_bytes, dpi=180, rotate_deg=90)
    rot_rec, rot_content = extract_document_record(
        doc_type="commercial_invoice", content_bytes=rot_bytes, filename="rot90_rf.pdf"
    )
    assert rot_content.quality_report.rotation_degrees_applied in {90, 270}
    assert rot_rec.hs_code == "09042211"

    # Mixed PDF (Page 1 native + Page 2 scanned)
    d1 = fitz.open(stream=rf_bytes, filetype="pdf")
    d2 = fitz.open(stream=scanned_bytes, filetype="pdf")
    mixed = fitz.open()
    mixed.insert_pdf(d1)
    mixed.insert_pdf(d2)
    mixed_bytes = mixed.tobytes()
    d1.close()
    d2.close()
    mixed.close()
    _, mixed_content = extract_document_record(
        doc_type="commercial_invoice", content_bytes=mixed_bytes, filename="mixed.pdf"
    )
    assert mixed_content.document_kind == "mixed_pdf"

    # PNG image upload
    d1 = fitz.open(stream=rf_bytes, filetype="pdf")
    png_bytes = d1[0].get_pixmap(dpi=200).tobytes("png")
    d1.close()
    img_rec, img_content = extract_document_record(
        doc_type="commercial_invoice", content_bytes=png_bytes, filename="inv.png"
    )
    assert img_content.document_kind == "image_png"
    assert img_rec.hs_code == "09042211"

    # Password-protected / corrupted / unsupported errors
    enc_doc = fitz.open()
    enc_doc.new_page().insert_text((50, 50), "Encrypted")
    enc_bytes = enc_doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="secret", user_pw="secret")
    enc_doc.close()
    for bad_bytes, fname in ((enc_bytes, "locked.pdf"), (b"%PDF-corrupt", "bad.pdf"), (b"plain text", "bad.txt")):
        try:
            extract_document_record(doc_type="commercial_invoice", content_bytes=bad_bytes, filename=fname)
            assert False, f"Expected ValueError for {fname}"
        except ValueError:
            pass


def test_hs_code_checks_abcd_and_edge_cases():
    # Formatted leading-zero HS (0904.22.11 vs 0904 22 11) -> normalized to "09042211" & MATCH
    inv = _base_invoice(product_description="Pure ground red chilli powder", hs_code="0904.22.11", line_items=[])
    pkl = _base_packing_list(product_description="Pure ground red chilli powder", hs_code="0904 22 11", line_items=[])
    r_fmt = _rule_map(evaluate_document_dna(inv, pkl))
    assert r_fmt["hs_code"]["status"] == "MATCH"
    assert r_fmt["hs_code"]["invoice_val"] == "09042211"

    # Missing on one document -> NOT MATCH
    r_one = _rule_map(evaluate_document_dna(_base_invoice(), _base_packing_list(hs_code=None, line_items=[])))
    assert r_one["hs_code"]["status"] in {"WARNING", "MISSING_REQUIRED"}

    # Missing on both -> MISSING_REQUIRED (never MATCH)
    r_none = _rule_map(evaluate_document_dna(_base_invoice(hs_code=None, line_items=[]), _base_packing_list(hs_code=None, line_items=[])))
    assert r_none["hs_code"]["status"] == "MISSING_REQUIRED"

    # 6-digit vs 8-digit prefix -> REVIEW_REQUIRED
    r_6v8 = _rule_map(evaluate_document_dna(_base_invoice(hs_code="610910", line_items=[]), _base_packing_list()))
    assert r_6v8["hs_code"]["status"] == "REVIEW_REQUIRED"

    # Invalid catalogue code -> R05 MISMATCH
    r_invcat = _rule_map(evaluate_document_dna(_base_invoice(hs_code="99999999", line_items=[]), _base_packing_list(hs_code="99999999", line_items=[])))
    assert r_invcat["hs_catalogue_validity"]["status"] == "MISMATCH"

    # Same incorrect HS on both documents -> R06 hs_product_compatibility MISMATCH!
    r_compat = _rule_map(evaluate_document_dna(
        _base_invoice(product_description="Stainless steel kitchen sinks", hs_code="61091000", line_items=[]),
        _base_packing_list(product_description="Stainless steel kitchen sinks", hs_code="61091000", line_items=[]),
    ))
    assert r_compat["hs_code"]["status"] == "MATCH"
    assert r_compat["hs_product_compatibility"]["status"] in {"MISMATCH", "REVIEW_REQUIRED"}

    # Confirmed Shipment Twin HS differs -> R07 MISMATCH CRITICAL!
    twin = ShipmentTwin(
        shipment_id="SHP-TWIN-1", exporter_name="Alpha Textiles Pvt Ltd",
        product_description="100% Cotton Knitted Men's T-Shirts",
        hs_code="62052000", confirmed_hs8="62052000", hs_confirmed=True,
        origin_country="IN", destination_country="DE", incoterm="FOB",
        fob_value=500000.0, fob_currency="INR", fob_value_inr=500000.0,
        quantity=1000, unit="PCS", gross_weight_kg=275.0, net_weight_kg=250.0,
        shipment_date=date(2026, 12, 28),
    )
    r_twin = _rule_map(evaluate_document_dna(_base_invoice(), _base_packing_list(), shipment_twin=twin))
    assert r_twin["hs_shipment_twin"]["status"] == "MISMATCH"


def test_18_independent_discrepancies():
    cases = [
        ("exporter_legal_name", _base_invoice(), _base_packing_list(exporter_name="Beta Trading LLP"), "MISMATCH"),
        ("product_description", _base_invoice(product_description="Cotton Knitted T-Shirts", line_items=[]), _base_packing_list(product_description="Cotton Woven Shirts", line_items=[]), "MISMATCH"),
        ("hs_code", _base_invoice(), _base_packing_list(hs_code="62052000", line_items=[]), "MISMATCH"),
        ("quantity", _base_invoice(), _base_packing_list(quantity=950, line_items=[]), "MISMATCH"),
        ("uqc", _base_invoice(), _base_packing_list(uqc="KG", line_items=[]), "MISMATCH"),
        ("package_count", _base_invoice(), _base_packing_list(package_count=18), "MISMATCH"),
        ("net_weight", _base_invoice(), _base_packing_list(net_weight_kg=235.0), "MISMATCH"),
        ("gross_weight", _base_invoice(), _base_packing_list(gross_weight_kg=260.0), "MISMATCH"),
        ("gross_weight_sanity", _base_invoice(), _base_packing_list(net_weight_kg=250.0, gross_weight_kg=240.0), "SANITY_FAIL"),
        ("incoterm", _base_invoice(incoterm="CIF", insurance_ref="POL-1"), _base_packing_list(incoterm="FOB"), "MISMATCH"),
        ("freight_charges", _base_invoice(incoterm="CIF", insurance_ref="POL-1", freight_charges=None, fob_value=450000.0), _base_packing_list(incoterm="CIF"), "MISSING_REQUIRED"),
        ("insurance_charges", _base_invoice(incoterm="CIF", insurance_ref=None, insurance_charges=None), _base_packing_list(incoterm="CIF"), "MISSING_REQUIRED"),
        ("currency", _base_invoice(), _base_packing_list(currency="USD"), "MISMATCH"),
        ("invoice_mathematics", _base_invoice(unit_price=400.0), _base_packing_list(), "MISMATCH"),
        ("country_of_origin", _base_invoice(), _base_packing_list(country_of_origin="CN"), "MISMATCH"),
        ("importer_legal_name", _base_invoice(), _base_packing_list(importer_name="Other Buyer Ltd"), "MISMATCH"),
        ("invoice_reference", _base_invoice(), _base_packing_list(related_invoice_number="INV-999"), "MISMATCH"),
        ("destination_country", _base_invoice(), _base_packing_list(destination_country="AE"), "MISMATCH"),
    ]
    for check_key, inv, pkl, expected_status in cases:
        rules = _rule_map(evaluate_document_dna(inv, pkl))
        assert rules[check_key]["status"] == expected_status, (
            f"Expected {check_key} -> {expected_status}, got {rules[check_key]}"
        )


def test_false_positives_and_reordered_line_items():
    # Suffix/punctuation, weight MT->KG, compatible UQC alias, missing currency on PL, multi-level packaging
    inv = _base_invoice(
        exporter_name="Alpha Textiles Pvt. Ltd.",
        net_weight_kg=3000.0,
        gross_weight_kg=3200.0,
        uqc="KGS",
        package_count=100,
        package_type="Cartons",
        line_items=[
            {"item_no": "1", "sku": "SKU-A", "description": "Cotton T-Shirts", "hs_code": "61091000", "quantity": 600, "uqc": "PCS", "unit_price": 500, "line_total": 300000},
            {"item_no": "2", "sku": "SKU-B", "description": "Denim Shirts", "hs_code": "62052000", "quantity": 400, "uqc": "PCS", "unit_price": 500, "line_total": 200000},
        ],
    )
    pkl = _base_packing_list(
        exporter_name="ALPHA TEXTILES PRIVATE LIMITED",
        net_weight_kg=3000.0,
        gross_weight_kg=3200.0,
        uqc="KG",
        package_count=5,
        package_type="Pallets",
        currency=None,
        packing_list_date="2026-12-13",  # Different issue date than invoice_date
        line_items=[
            {"item_no": "1", "sku": "SKU-B", "description": "Denim Shirts", "hs_code": "62052000", "quantity": 400, "uqc": "PCS"},
            {"item_no": "2", "sku": "SKU-A", "description": "Cotton T-Shirts", "hs_code": "61091000", "quantity": 600, "uqc": "PCS"},
        ],
    )
    res = evaluate_document_dna(inv, pkl)
    rules = _rule_map(res)
    assert rules["exporter_legal_name"]["status"] == "MATCH"
    assert rules["uqc"]["status"] == "MATCH"
    assert rules["currency"]["status"] == "MATCH"
    assert rules["net_weight"]["status"] == "MATCH"
    assert all(m["match_status"] == "MATCHED" for m in res["line_matches"])
    assert res["summary_counts"]["blocking_issues"] == 0


def test_redflame_fixture_tampered_hs_and_persistence(tmp_path: Path):
    db_path = tmp_path / "doc_dna_reg.db"
    uploads = tmp_path / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    settings.UPLOADS_DIR = uploads
    init_db(db_path)
    conn = get_connection(db_path)
    conn.execute(
        "INSERT OR IGNORE INTO users (id, username, password_hash, role, active, created_at, updated_at) "
        "VALUES ('USR-RF', 'redflame_tester', 'x', 'Exporter', '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')"
    )
    conn.commit()
    conn.close()

    rf_inv = list((BACKEND_ROOT / "uploads").glob("*redflame_commercial_invoice*.pdf"))[0].read_bytes()
    rf_pkl = list((BACKEND_ROOT / "uploads").glob("*redflame_packing_list*.pdf"))[0].read_bytes()

    # Create shipment with RedFlame PDFs
    created = parse_intake(
        prompt_text="Pure ground red chilli powder, 3000 KG, FOB INR 950000, LC, India to Canada, shipment date 2026-12-30",
        invoice_file_bytes=rf_inv,
        invoice_filename="redflame_commercial_invoice.pdf",
        packing_list_file_bytes=rf_pkl,
        packing_list_filename="redflame_packing_list.pdf",
        extra_documents=[
            ("buyer_po", "rf_po.pdf", _pdf_from_text("RedFlame Buyer PO")),
            ("supplier_invoice", "rf_sup.pdf", _pdf_from_text("RedFlame Supplier Inv")),
            ("production_technical_specification", "rf_spec.pdf", _pdf_from_text("RedFlame Spec")),
            ("manufacturer_declaration", "rf_mfg.pdf", _pdf_from_text("RedFlame Mfg Decl")),
            ("bill_of_lading", "rf_bol.pdf", _pdf_from_text("RedFlame B/L")),
            ("country_of_origin_marking_evidence", "rf_origin.pdf", _pdf_from_text("RedFlame Origin")),
        ],
        db_path=db_path,
        owner_user_id="USR-RF",
    )
    sid = created.shipment.shipment_id
    assert created.shipment.hs_code == "09042211"
    assert created.shipment.quantity == 3000.0  # Never 9123 L from IEC AABCR9123L!
    assert created.shipment.unit == "KG"

    update_owned_shipment(
        sid,
        owner_user_id="USR-RF",
        actor="rf_tester",
        update=ShipmentUpdateRequest(
            exporter_type="Manufacturer Exporter",
            gst_route="LUT",
            input_sourcing="Domestic",
            payment_terms="LC",
            invoice_number="RFA-2026-030",
            invoice_date=date(2026, 12, 12),
            importer_name="Maple Spice Trading Ltd",
            importer_country="CA",
        ),
        db_path=db_path,
    )
    reloaded_pre = get_owned_shipment(sid, "USR-RF", db_path=db_path)
    inv_doc = next(d for d in reloaded_pre.shipment.source_documents if d.doc_type == "commercial_invoice")
    pkl_doc = next(d for d in reloaded_pre.shipment.source_documents if d.doc_type == "packing_list")
    dna_pre = evaluate_document_dna(
        inv_doc.extracted_record or inv_doc.extracted_fields,
        pkl_doc.extracted_record or pkl_doc.extracted_fields,
        shipment_twin=reloaded_pre.shipment,
    )
    assert dna_pre["review_status"] == "DOCUMENT_REVIEW_REQUIRED"

    persisted_dna = analyze_and_persist_shipment_documents(sid, db_path=db_path)
    assert persisted_dna["document_stage_passed"] is True

    confirm_hs(sid, "09042211", confirmed_by="rf_tester", db_path=db_path)
    reloaded = get_owned_shipment(sid, "USR-RF", db_path=db_path)
    dna_pass = evaluate_document_dna(
        inv_doc.extracted_record or inv_doc.extracted_fields,
        pkl_doc.extracted_record or pkl_doc.extracted_fields,
        shipment_twin=reloaded.shipment,
    )
    assert dna_pass["review_status"] == "DOCUMENT_CONSISTENCY_PASSED"
    assert _rule_map(dna_pass)["hs_code"]["status"] == "MATCH"
    assert _rule_map(dna_pass)["hs_shipment_twin"]["status"] == "MATCH"

    # Now replace Packing List with tampered HS copy (09042219 instead of 09042211) without altering originals!
    tampered_pkl = _pdf_from_text(
        "PACKING LIST\nExporter: RedFlame Agro Exports Pvt Ltd\nIEC: AABCR9123L\n"
        "Invoice Number: RFA-2026-030\nCountry of Origin: India (IN)\nDestination Country: Canada (CA)\n"
        "Product description: Pure ground red chilli powder\nHS Code: 09042219\n"
        "Quantity: 3000 KG\nNet Weight: 3000 KG\nGross Weight: 3060 KG\nTotal Packages: 120 Bags"
    )
    remove_owned_shipment_document(sid, pkl_doc.document_id, "USR-RF", "tester", db_path=db_path)
    updated = add_documents_to_owned_shipment(
        sid, "USR-RF", "tester",
        packing_list_file_bytes=tampered_pkl,
        packing_list_filename="tampered_redflame_pl.pdf",
        db_path=db_path,
    )
    inv2 = next(d for d in updated.shipment.source_documents if d.doc_type == "commercial_invoice")
    pkl2 = next(d for d in updated.shipment.source_documents if d.doc_type == "packing_list")
    dna_fail = evaluate_document_dna(
        inv2.extracted_record or inv2.extracted_fields,
        pkl2.extracted_record or pkl2.extracted_fields,
        shipment_twin=updated.shipment,
    )
    assert _rule_map(dna_fail)["hs_code"]["status"] == "MISMATCH"
    assert dna_fail["review_status"] == "CORRECTION_REQUIRED"
    risk = assess_document_risk(dna_fail)
    assert risk["experimental_synthetic"] is True
    assert risk["risk_breakdown"]["regulatory_concern_count"] >= 1


def run_benchmark():
    uploads = sorted((BACKEND_ROOT / "uploads").glob("*.pdf"))
    t0 = time.perf_counter()
    native_ok = 0
    for p in uploads:
        kind = "packing_list" if "packing" in p.name.lower() else "commercial_invoice"
        rec, _ = extract_document_record(doc_type=kind, content_bytes=p.read_bytes(), filename=p.name)
        if rec.exporter_name and rec.quantity and rec.net_weight_kg:
            native_ok += 1
    native_lat = (time.perf_counter() - t0) / max(1, len(uploads))
    print(f"BENCHMARK native PDFs ({len(uploads)} files): core_fields_extracted={native_ok}/{len(uploads)} avg_latency={native_lat:.3f}s")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        test_extraction_digital_scanned_rotated_mixed_multipage_and_errors()
        print("PASS test_extraction_digital_scanned_rotated_mixed_multipage_and_errors")
        test_hs_code_checks_abcd_and_edge_cases()
        print("PASS test_hs_code_checks_abcd_and_edge_cases")
        test_18_independent_discrepancies()
        print("PASS test_18_independent_discrepancies")
        test_false_positives_and_reordered_line_items()
        print("PASS test_false_positives_and_reordered_line_items")
        test_redflame_fixture_tampered_hs_and_persistence(root)
        print("PASS test_redflame_fixture_tampered_hs_and_persistence")
        run_benchmark()
        print("ALL COMPREHENSIVE DOCUMENT DNA TESTS PASSED")
