from datetime import date
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.marketroute import router as marketroute_router
from app.config import settings
from app.database import init_db
from app.services.import_eligibility import (
    check_destination_import_eligibility,
    ingest_official_import_document,
    verify_import_document,
)


def _setup_app(tmp_path):
    tmp_path.mkdir(parents=True, exist_ok=True)
    db = tmp_path / "import_elig.db"
    settings.DATABASE_PATH = db
    settings.UPLOAD_DIR = tmp_path / "uploads"
    init_db(db)
    app = FastAPI()
    app.include_router(marketroute_router, prefix="/api/v1/marketroute")
    return db, TestClient(app)


def test_missing_official_evidence_returns_needs_review_never_allowed(tmp_path):
    db, _ = _setup_app(tmp_path)
    for dest in ("DE", "AE", "US"):
        res = check_destination_import_eligibility(
            dest_country=dest,
            indian_hs8="73241000",
            product_description="Stainless steel kitchen sinks",
            origin_country="IN",
            shipment_date=date(2026, 12, 28),
            probe_live=False,
            db_path=db,
        )
        assert res["eligibility_status"] == "NEEDS_REVIEW"
        assert res["verification_status"] in ("unverified", "extracted_unverified")
        assert "guarantee customs clearance" in res["disclaimer"]


def test_uploaded_doc_is_extracted_unverified_until_verified_then_restricted_prohibited_allowed(tmp_path):
    db, client = _setup_app(tmp_path)

    # 1. Upload official doc -> extracted_unverified -> still NEEDS_REVIEW
    doc = ingest_official_import_document(
        destination_country="DE",
        indian_hs8="73241000",
        dest_tariff_code="7324100000",
        document_title="EU CPR EN 13310 Kitchen Sink Regulation",
        issuing_authority="European Commission",
        notification_no="EU Regulation 305/2011",
        source_url="https://trade.ec.europa.eu/access-to-markets/en/content/guide-import-goods",
        file_bytes=b"Official EU CPR EN 13310 requirement for stainless steel sinks.",
        filename="eu_cpr.txt",
        effective_from="2024-01-01",
        restriction_status="RESTRICTED",
        certifications=["CE Declaration of Performance (EN 13310)"],
        db_path=db,
    )
    assert doc["verification_status"] == "extracted_unverified"

    before_verify = check_destination_import_eligibility(
        dest_country="DE",
        indian_hs8="73241000",
        product_description="Stainless steel kitchen sinks",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db,
    )
    assert before_verify["eligibility_status"] == "NEEDS_REVIEW"

    # 2. Verify document -> RESTRICTED with certifications and citation
    verify_import_document(
        doc["id"],
        actor="reviewer_1",
        reviewer_attestation="Verified against official EUR-Lex Regulation 305/2011.",
        db_path=db,
    )
    after_verify = check_destination_import_eligibility(
        dest_country="DE",
        indian_hs8="73241000",
        product_description="Stainless steel kitchen sinks",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db,
    )
    assert after_verify["eligibility_status"] == "RESTRICTED"
    assert after_verify["verification_status"] == "verified"
    assert "CE Declaration of Performance (EN 13310)" in after_verify["required_permissions_and_certifications"]

    # 3. Date before effective_from (2023-01-01) -> NEEDS_REVIEW (not yet effective)
    early = check_destination_import_eligibility(
        dest_country="DE",
        indian_hs8="73241000",
        shipment_date=date(2023, 1, 1),
        probe_live=False,
        db_path=db,
    )
    assert early["eligibility_status"] == "NEEDS_REVIEW"

    # 4. PROHIBITED document overrides to PROHIBITED
    p_doc = ingest_official_import_document(
        destination_country="AE",
        indian_hs8="99990001",
        document_title="UAE Prohibited Goods Notice",
        issuing_authority="UAE ICP",
        notification_no="ICP-PROH-01",
        source_url="https://icp.gov.ae/en/central-customs-tariff-system/",
        file_bytes=b"Explicitly prohibited item.",
        filename="uae_proh.txt",
        effective_from="2024-01-01",
        restriction_status="PROHIBITED",
        db_path=db,
    )
    verify_import_document(p_doc["id"], actor="reviewer_1", reviewer_attestation="Verified UAE prohibition list.", db_path=db)
    proh = check_destination_import_eligibility("AE", "99990001", shipment_date=date(2026, 12, 28), probe_live=False, db_path=db)
    assert proh["eligibility_status"] == "PROHIBITED"

    # 5. ALLOWED document returns ALLOWED only when verified
    a_doc = ingest_official_import_document(
        destination_country="US",
        indian_hs8="52094200",
        dest_tariff_code="5209420020",
        document_title="USITC & CBP Admissibility Verification",
        issuing_authority="U.S. CBP",
        notification_no="CBP-5209-OK",
        source_url="https://www.cbp.gov/",
        file_bytes=b"No import prohibition or special licence required.",
        filename="cbp_ok.txt",
        effective_from="2024-01-01",
        restriction_status="ALLOWED",
        db_path=db,
    )
    verify_import_document(a_doc["id"], actor="reviewer_1", reviewer_attestation="Verified against CBP & USITC HTS.", db_path=db)
    resp = client.get(
        "/api/v1/marketroute/import-eligibility",
        params={"dest_country": "US", "hs_code": "52094200", "shipment_date": "2026-12-28", "probe_live": "false"},
    )
    assert resp.status_code == 200
    assert resp.json()["eligibility_status"] == "ALLOWED"


def test_ambiguous_usitc_classification_returns_needs_review(tmp_path):
    db, _ = _setup_app(tmp_path)
    ambiguous_evidence = {
        "dest_tariff_code": "6109.10.0004",
        "dest_tariff_description": "Men's cotton T-shirts",
        "tariff_ambiguous": True,
        "tariff_candidates": [
            {"htsno": "6109.10.0004", "description": "Men's cotton T-shirts", "general": "16.5%"},
            {"htsno": "6109.90.1007", "description": "Man-made fiber T-shirts", "general": "32%"},
        ],
        "tariff_details": None,
        "effective_from": None,
        "prohibited_from_tariff": False,
        "prohibition_detail": None,
        "official_sources_checked": [
            {"name": "USITC", "url": "https://hts.usitc.gov/", "accessed_live": True, "http_status": 200, "trust_status": "DATA_RETRIEVED", "note": "2 lines"},
        ],
        "citations": [],
        "trust_status": "NEEDS_REVIEW",
        "retrieved_at": "2026-12-12T00:00:00Z",
    }
    with patch("app.services.country_adapters.UsaComplianceAdapter.fetch_official_evidence", return_value=ambiguous_evidence):
        res = check_destination_import_eligibility(
            dest_country="US",
            indian_hs8="61091000",
            product_description="T-shirts",
            shipment_date=date(2026, 12, 28),
            probe_live=True,
            db_path=db,
        )
        assert res["eligibility_status"] == "NEEDS_REVIEW"
        assert "Multiple destination tariff classifications" in res["reason"]


def test_uae_pdf_ingestion_hs_mapping_prohibition_and_effective_date(tmp_path):
    from app.services.uae_ingestion import UAE_INGESTION_STATUS_PATH, UAE_MANIFEST_PATH, lookup_uae_tariff

    db, client = _setup_app(tmp_path)
    assert UAE_MANIFEST_PATH.exists()
    assert UAE_INGESTION_STATUS_PATH.exists()

    # 1. Exact HS 73241000 + kitchen sinks maps unambiguously to 73 24 10 00 00 02 (5%, p.843)
    res_ae = client.get(
        "/api/v1/marketroute/import-eligibility",
        params={
            "dest_country": "AE",
            "hs_code": "73241000",
            "product_description": "Stainless steel kitchen sinks",
            "shipment_date": "2026-12-28",
            "probe_live": "false",
        },
    )
    assert res_ae.status_code == 200
    body = res_ae.json()
    assert body["dest_tariff_code"] == "73 24 10 00 00 02"
    assert body["eligibility_status"] == "NEEDS_REVIEW"
    assert body["verification_status"] == "extracted_unverified"
    assert any("843" in c["page_or_section"] and c["effective_from"] == "2025-01-01" for c in body["citations"])

    # 2. Ambiguous description on 73241000 (Washbasins vs Washsinks) -> NEEDS_REVIEW
    amb = lookup_uae_tariff("73241000", "")
    assert amb["ambiguous"] is True
    assert len(amb["candidates"]) >= 2

    # 3. Historical date before 2025-01-01 -> NEEDS_REVIEW citing Cabinet Resolution 119/2024 effective date
    hist = check_destination_import_eligibility(
        dest_country="AE",
        indian_hs8="73241000",
        product_description="Stainless steel kitchen sinks",
        shipment_date=date(2024, 12, 15),
        probe_live=False,
        db_path=db,
    )
    assert hist["eligibility_status"] == "NEEDS_REVIEW"
    assert "2025-01-01" in hist["reason"]

    # 4. Missing HS code -> NEEDS_REVIEW
    unk = check_destination_import_eligibility(
        dest_country="AE",
        indian_hs8="99999999",
        product_description="Unknown item",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db,
    )
    assert unk["eligibility_status"] == "NEEDS_REVIEW"
    assert unk["dest_tariff_code"] is None


def test_dynamic_country_registry_uk_sg_and_cache(tmp_path):
    from app.services.country_adapters import load_country_registry

    db, client = _setup_app(tmp_path)
    reg = load_country_registry()
    codes = {c["iso_code"] for c in reg}
    assert {"AE", "DE", "US", "GB", "SG"}.issubset(codes)

    c_resp = client.get("/api/v1/marketroute/countries")
    assert c_resp.status_code == 200
    assert len(c_resp.json()["countries"]) >= 5

    # Singapore returns NEEDS_REVIEW without inventing TradeNet rules
    sg = check_destination_import_eligibility(
        dest_country="SG",
        indian_hs8="73241000",
        product_description="Stainless steel kitchen sinks",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db,
    )
    assert sg["eligibility_status"] == "NEEDS_REVIEW"
    assert sg["trust_status"] == "NEEDS_REVIEW"

    # Unregistered country returns NEEDS_REVIEW cleanly
    zz = check_destination_import_eligibility(
        dest_country="ZZ",
        indian_hs8="73241000",
        shipment_date=date(2026, 12, 28),
        probe_live=False,
        db_path=db,
    )
    assert zz["eligibility_status"] == "NEEDS_REVIEW"
    assert "not yet registered" in zz["reason"]
