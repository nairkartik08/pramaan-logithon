"""Tests for USA Destination Compliance Integration (PDF Ingestion, RAG, Lookup & Rules Engine)."""

import hashlib
import shutil
from datetime import date
from pathlib import Path

from app.database import init_db
from app.services.import_eligibility import check_destination_import_eligibility
from app.services.usa_ingestion import (
    ingest_usa_documents,
    lookup_usa_tariff,
    query_usa_tariff_records,
    retrieve_usa_rag_clauses,
)
from app.services.usa_rules_engine import evaluate_usa_rules


def test_usa_ingestion_outputs_and_unverified_status():
    res = ingest_usa_documents(force=False)
    status = res["ingestion_status"]
    assert status["pdfs_discovered"] == 5
    assert status["pdfs_ingested"] == 5
    assert status["tariff_entries_extracted"] >= 15000
    assert status["rag_chunks_indexed"] >= 6000
    assert status["embeddings_persisted"] is True
    assert status["verification_status"] == "EXTRACTED_UNVERIFIED"
    assert status["errors"] == []


def test_usa_duplicate_pdf_detection(tmp_path: Path):
    docs_dir = tmp_path / "usa_docs"
    out_dir = tmp_path / "usa_out"
    docs_dir.mkdir(parents=True)
    src_pdf = Path("backend/app/data/destination_rules/USA/General Rules of Interpretation_2026HTSRev24.pdf")
    if not src_pdf.exists():
        src_pdf = Path("app/data/destination_rules/USA/General Rules of Interpretation_2026HTSRev24.pdf")
    shutil.copy(src_pdf, docs_dir / "gri_original.pdf")
    shutil.copy(src_pdf, docs_dir / "gri_duplicate.pdf")

    res = ingest_usa_documents(docs_dir=docs_dir, output_dir=out_dir, db_path=tmp_path / "test.db", force=True)
    st = res["ingestion_status"]
    assert st["pdfs_discovered"] == 2
    assert st["pdfs_ingested"] == 1
    assert st["duplicates_skipped"] == 1


def test_usa_hs_73241000_lookup_and_rag_citations():
    lookup = lookup_usa_tariff("73241000", "stainless steel kitchen sinks")
    assert lookup["matched"] is True
    assert lookup["ambiguous"] is False
    top = lookup["candidates"][0]
    assert top["hts_code"] == "7324.10.00"
    assert top["duty_rate"] == "3.4%"
    assert top["source_document"] == "2026HTSRev24.pdf"
    assert top["page_number"] == 2632
    assert top["verification_status"] == "EXTRACTED_UNVERIFIED"

    clauses = retrieve_usa_rag_clauses("73241000", "stainless steel kitchen sinks", "IN", top_k=4)
    assert len(clauses) >= 1
    assert any(c["document_name"] == "2026HTSRev24.pdf" and c["page_number"] == 2632 for c in clauses)
    assert all(c["verification_status"] == "EXTRACTED_UNVERIFIED" for c in clauses)


def test_usa_sqlite_records_query():
    rows = query_usa_tariff_records("73241000", limit=10)
    assert len(rows) >= 1
    assert rows[0]["dest_tariff_code"] == "7324.10.00"
    assert rows[0]["duty_rate"] == "3.4%"
    assert rows[0]["verification_status"] == "EXTRACTED_UNVERIFIED"


def test_usa_rules_engine_decisions():
    verified_lookup = {
        "matched": True,
        "ambiguous": False,
        "effective_from": "2026-12-07",
        "revision": "2026 Revision 24",
        "candidates": [
            {
                "hts_code": "7324.10.00",
                "description": "Sinks and wash basins, of stainless steel",
                "duty_rate": "3.4%",
                "unit": "No",
                "source_document": "2026HTSRev24.pdf",
                "page_number": 2632,
                "verification_status": "VERIFIED",
            }
        ],
    }
    unverified_lookup = {
        **verified_lookup,
        "candidates": [{**verified_lookup["candidates"][0], "verification_status": "EXTRACTED_UNVERIFIED"}],
    }
    rag = [{"document_name": "General Rules of Interpretation_2026HTSRev24.pdf", "page_number": 1, "chunk_role": "general_rules_of_interpretation"}]

    # 1. UNABLE_TO_DETERMINE when tariff is EXTRACTED_UNVERIFIED
    res_unver = evaluate_usa_rules("73241000", "kitchen sinks", "IN", date(2026, 12, 28), unverified_lookup, rag, [], True)
    assert res_unver["eligibility_decision"] == "UNABLE_TO_DETERMINE"
    assert any("Chapter 99" in c["rule"] for c in res_unver["rules_checks"])

    # 2. UNABLE_TO_DETERMINE when shipment_date precedes effective_from (2026-12-07)
    res_old = evaluate_usa_rules("73241000", "kitchen sinks", "IN", date(2026, 12, 1), verified_lookup, rag, [], True)
    assert res_old["eligibility_decision"] == "UNABLE_TO_DETERMINE"

    # 3. APPROVED when verified tariff + verified ALLOWED doc + verified origin
    allowed_doc = [{"document_title": "CBP Ruling", "notification_no": "NY N12345", "restriction_status": "ALLOWED", "verification_status": "verified"}]
    res_app = evaluate_usa_rules("73241000", "kitchen sinks", "IN", date(2026, 12, 28), verified_lookup, rag, allowed_doc, True)
    assert res_app["eligibility_decision"] == "APPROVED"

    # 4. CONDITIONAL when verified RESTRICTED doc
    restr_doc = [{"document_title": "CBP Sec 232", "notification_no": "PP 9705", "restriction_status": "RESTRICTED", "verification_status": "verified"}]
    res_cond = evaluate_usa_rules("73241000", "kitchen sinks", "IN", date(2026, 12, 28), verified_lookup, rag, restr_doc, True)
    assert res_cond["eligibility_decision"] == "CONDITIONAL"

    # 5. REJECTED when verified PROHIBITED doc
    proh_doc = [{"document_title": "CBP Ban", "notification_no": "WRO-01", "restriction_status": "PROHIBITED", "verification_status": "verified"}]
    res_rej = evaluate_usa_rules("73241000", "kitchen sinks", "IN", date(2026, 12, 28), verified_lookup, rag, proh_doc, True)
    assert res_rej["eligibility_decision"] == "REJECTED"


def test_usa_end_to_end_eligibility_offline(tmp_path: Path):
    db_path = tmp_path / "usa_e2e.db"
    init_db(db_path)
    out = check_destination_import_eligibility(
        dest_country="US",
        indian_hs8="73241000",
        product_description="1200 PCS of stainless steel kitchen sinks",
        origin_country="IN",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db_path,
    )
    assert out["destination_country"] == "US"
    assert out["dest_tariff_code"] == "7324.10.00"
    assert out["eligibility_decision"] == "UNABLE_TO_DETERMINE"
    assert out["verification_status"] == "extracted_unverified"
    assert len(out["rag_clauses"]) >= 1
    assert len(out["rules_checks"]) >= 5


def test_separate_uae_and_usa_shipments_and_tradegraphs(tmp_path: Path):
    import json
    from app.database import get_connection
    from app.services.trade_graph import serialize_react_flow

    db_path = tmp_path / "corridors.db"
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO shipments (id, exporter_name, origin_country, destination_country, status, twin_json, created_at, updated_at)
            VALUES (?, 'Aarav Engineering Exports Pvt Ltd', 'IN', 'AE', 'draft', ?, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
            """,
            (
                "SHP-UAE-001",
                json.dumps({
                    "shipment_id": "SHP-UAE-001",
                    "origin_country": "IN",
                    "destination_country": "AE",
                    "product_description": "1200 PCS of stainless steel kitchen sinks",
                    "confirmed_hs8": "73241000",
                    "hs_confirmed": True,
                    "fob_value": 4200000,
                    "exporter_legal_name": "Aarav Engineering Exports Pvt Ltd",
                }),
            ),
        )
        conn.execute(
            """
            INSERT INTO shipments (id, exporter_name, origin_country, destination_country, status, twin_json, created_at, updated_at)
            VALUES (?, 'Aarav Engineering Exports Pvt Ltd', 'IN', 'US', 'draft', ?, '2026-12-12T00:05:00Z', '2026-12-12T00:05:00Z')
            """,
            (
                "SHP-USA-002",
                json.dumps({
                    "shipment_id": "SHP-USA-002",
                    "origin_country": "IN",
                    "destination_country": "US",
                    "product_description": "1200 PCS of stainless steel kitchen sinks",
                    "confirmed_hs8": "73241000",
                    "hs_confirmed": True,
                    "fob_value": 5100000,
                    "exporter_legal_name": "Aarav Engineering Exports Pvt Ltd",
                }),
            ),
        )
        conn.commit()
    finally:
        conn.close()

    # 1. Verify UAE shipment graph & eligibility (IN -> AE)
    uae_graph = serialize_react_flow("73241000", "AE", date(2026, 12, 28), shipment_id="SHP-UAE-001", db_path=db_path)
    uae_node_ids = [n["id"] for n in uae_graph["nodes"]]
    assert "SHP:SHP-UAE-001" in uae_node_ids
    assert "DEST:AE" in uae_node_ids
    assert uae_graph["meta"]["shipment_id"] == "SHP-UAE-001"

    # 2. Verify USA shipment graph & eligibility (IN -> US), distinct IDs, no UAE/CEPA nodes
    usa_graph = serialize_react_flow("73241000", "US", date(2026, 12, 28), shipment_id="SHP-USA-002", db_path=db_path)
    usa_node_ids = [n["id"] for n in usa_graph["nodes"]]
    usa_labels = " ".join(str(n["data"].get("label", "")) + " " + str(n["data"].get("sublabel", "")) for n in usa_graph["nodes"])
    assert "SHP:SHP-USA-002" in usa_node_ids
    assert "HS:73241000" in usa_node_ids
    assert "US_HTS:7324.10.00" in usa_node_ids
    assert "DEST:US" in usa_node_ids
    assert "US_TARIFF:GENERAL" in usa_node_ids
    assert "US_ADDL:CH99" in usa_node_ids
    assert "DECISION:US" in usa_node_ids
    assert "DEST:AE" not in usa_node_ids
    assert "CEPA" not in usa_labels
    assert "United Arab Emirates" not in usa_labels

    # 3. Verify separate Indian ITC-HS vs Destination US HTS in eligibility
    usa_elig = check_destination_import_eligibility("US", shipment_id="SHP-USA-002", probe_live=False, db_path=db_path)
    assert usa_elig["indian_hs_code"] == "73241000"
    assert usa_elig["dest_tariff_code"] == "7324.10.00"
    assert usa_elig["destination_country"] == "US"
