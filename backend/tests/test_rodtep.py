"""Tests for consolidated RoDTEP schedules, RAG retrieval, deterministic validation, and edge cases."""

from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.rodtep_data import (
    load_rodtep_dataset,
    lookup_hs_code,
    select_schedule,
    validate_rodtep_eligibility,
)
from app.services.rodtep_rag import (
    RODTEP_EMBEDDINGS_PATH,
    explain_rodtep_with_llm,
    get_document_status_report,
    ingest_rodtep_pdfs,
    retrieve_rodtep_clauses,
    split_into_clause_chunks,
)
from app.services.rodtep_schedule import load_consolidated_schedule

client = TestClient(app)


def test_excel_dataset_loads_10_products_and_sources():
    dataset = load_rodtep_dataset()
    assert len(dataset["records"]) == 10
    assert len(dataset["sources"]) == 3
    assert "09041130" in dataset["by_hs"]
    assert "52094200" in dataset["by_hs"]


def test_all_10_starter_hs_codes_verified_in_consolidated_schedule():
    cases = [
        ("09041130", "DTA", 0.9, None, "Kg"),
        ("09041140", "DTA", 0.9, None, "Kg"),
        ("10063012", "DTA", 0.9, None, "kg"),
        ("10063011", "DTA", 0.9, None, "kg"),
        ("42021110", "DTA", 1.1, None, "u"),
        ("42021120", "DTA", 1.1, None, "u"),
        ("64032011", "DTA", 1.2, None, "pa"),
        ("64032012", "DTA", 1.2, None, "pa"),
        ("52094200", "DTA", 3.6, 10.3, "m2"),
        ("52094130", "DTA", 3.6, 7.9, "m2"),
        ("52094200", "AA", 2.2, 6.2, "m2"),
        ("52094130", "EOU", 2.2, 4.7, "m2"),
        ("10063012", "SEZ", 0.5, None, "kg"),
    ]
    for hs, cat, exp_rate, exp_cap, exp_uqc in cases:
        res = validate_rodtep_eligibility(
            hs_code=hs,
            exporter_category=cat,
            shipment_date=date(2026, 8, 10),
        )
        assert res["eligibility_status"] == "ELIGIBLE", f"Failed for {hs} {cat}"
        assert res["verification_status"] == "extracted_unverified"
        assert res["rate_pct"] == exp_rate
        assert res["cap_inr_per_unit"] == exp_cap
        assert res["uqc"] == exp_uqc
        assert res["official_source_document"] is not None
        assert res["official_page_number"] >= 1


def test_exact_hs_code_lookup_and_schedule_selection():
    rec = lookup_hs_code("52094200")
    assert rec is not None
    assert rec["product"] == "Denim"
    assert lookup_hs_code("520942") is None
    assert select_schedule("DTA") == "Appendix 4R"
    assert select_schedule("AA") == "Appendix 4RE"
    assert select_schedule("EOU") == "Appendix 4RE"
    assert select_schedule("SEZ") == "Appendix 4RE"


def test_invalid_and_missing_hs_code():
    res = validate_rodtep_eligibility(
        hs_code="1234",
        exporter_category="DTA",
        shipment_date=date(2026, 6, 15),
    )
    assert res["eligibility_status"] == "NOT_ELIGIBLE"
    assert res["rate_pct"] is None

    resp = client.post("/api/v1/rodtep/check", json={"hs_code": ""})
    assert resp.status_code == 400


def test_product_description_mismatch_triggers_needs_review():
    res = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2026, 8, 10),
        product_description="Fresh Alphonso Mangoes",
    )
    assert res["eligibility_status"] == "NEEDS_REVIEW"
    assert res["rate_pct"] is None


def test_historical_vs_future_vs_expired_shipment_dates():
    # 10063012 was added w.e.f. 2025-05-01; before that it was not in 4R
    hist = validate_rodtep_eligibility(
        hs_code="10063012",
        exporter_category="DTA",
        shipment_date=date(2025, 2, 1),
    )
    assert hist["eligibility_status"] == "NEEDS_REVIEW"
    assert hist["rate_pct"] is None

    # Valid future date within extension (e.g. 2026-12-20)
    fut = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2026, 12, 20),
    )
    assert fut["eligibility_status"] == "ELIGIBLE"
    assert fut["is_future_shipment"] is True

    # Expired after 2026-12-31
    exp = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2027, 1, 15),
    )
    assert exp["eligibility_status"] == "EXPIRED"
    assert exp["rate_pct"] is None


def test_deleted_tariff_line_and_unverified_starter_fallback():
    fake_schedule = {
        "extended_to": "2026-12-31",
        "timeline": {
            "Appendix 4R::99998888": [
                {
                    "schedule": "Appendix 4R",
                    "hs_code": "99998888",
                    "description": "Deleted Item",
                    "uqc": "Kg",
                    "rate_pct": None,
                    "cap_inr_per_unit": None,
                    "effective_from": "2026-05-01",
                    "action": "DELETE",
                    "notification_no": "Notification No. 15/2026-27",
                    "source_document": "nend4.pdf",
                    "page_number": 5,
                }
            ]
        },
    }
    deleted = validate_rodtep_eligibility(
        hs_code="99998888",
        exporter_category="DTA",
        shipment_date=date(2026, 8, 10),
        schedule_data=fake_schedule,
    )
    assert deleted["eligibility_status"] == "NOT_ELIGIBLE"

    # When consolidated schedule has no entry, starter Excel alone stays NEEDS_REVIEW with null rate
    unverified = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2026, 8, 10),
        schedule_data={"extended_to": "2026-12-31", "timeline": {}},
    )
    assert unverified["eligibility_status"] == "NEEDS_REVIEW"
    assert unverified["rate_pct"] is None
    assert unverified["unverified_starter_rate_pct"] == 3.6


def test_unknown_hs_code_and_conflicting_clauses():
    unk = validate_rodtep_eligibility(
        hs_code="99999999",
        exporter_category="DTA",
        shipment_date=date(2026, 6, 15),
    )
    assert unk["eligibility_status"] == "INSUFFICIENT_EVIDENCE"

    conflict = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2026, 6, 15),
        rag_clauses=[
            {
                "notification_no": "41/2026-27",
                "verification_status": "verified",
                "rate_conflict": True,
            }
        ],
    )
    assert conflict["eligibility_status"] == "NEEDS_REVIEW"


def test_recursive_audit_duplicates_and_scanned_pdfs():
    report = get_document_status_report()
    assert report["files_detected"] >= 17
    assert report["duplicates_skipped"] >= 1
    assert report["legal_verification_status"] == "extracted_unverified"
    assert report["appendix_4r_missing"] is False
    assert report["appendix_4re_missing"] is False
    assert report["scanned_ocr_pending"] == []
    assert RODTEP_EMBEDDINGS_PATH.exists()

    notif_11 = retrieve_rodtep_clauses(
        query="Restoration of RoDTEP Advance Authorisations SEZ EOU 01.06.2025",
        filter_notification="11/2025-26",
    )
    assert len(notif_11["clauses"]) >= 1
    assert notif_11["clauses"][0]["verification_status"] == "extracted_unverified"

    sched = load_consolidated_schedule()
    assert sched["extension_verified"] is True
    assert sched["extended_to"] == "2026-12-31"
    assert sched["counts"]["base_4r"] >= 10000
    assert sched["counts"]["base_4re"] >= 10000


def test_empty_rag_and_llm_failure_fallback(tmp_path):
    rag = retrieve_rodtep_clauses(
        query="Denim 52094200",
        hs_code="52094200",
        schedule="Appendix 4R",
        pdf_dir=tmp_path / "empty_pdfs",
        index_path=tmp_path / "empty_index.json",
    )
    assert rag["clauses"] == []

    validation = validate_rodtep_eligibility(
        hs_code="52094200",
        exporter_category="DTA",
        shipment_date=date(2026, 6, 15),
    )
    with patch("app.services.rodtep_rag.settings") as mock_settings:
        mock_settings.DEMO_CACHE = False
        mock_settings.GEMINI_API_KEY = "invalid-key"
        mock_settings.GROQ_API_KEY = ""
        with patch("google.genai.Client", side_effect=RuntimeError("provider down")):
            explanation, source = explain_rodtep_with_llm(validation, [])
            assert source == "deterministic"
            assert "ELIGIBLE" in explanation


def test_rodtep_check_and_reference_ask_endpoints():
    resp = client.post(
        "/api/v1/rodtep/check",
        json={
            "hs_code": "52094200",
            "exporter_category": "AA",
            "shipment_date": "2026-08-10",
            "product_description": "Denim",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["hs_code"] == "52094200"
    assert data["applicable_schedule"] == "Appendix 4RE"
    assert data["eligibility_status"] == "ELIGIBLE"
    assert data["rate_pct"] == 2.2
    assert data["cap_inr_per_unit"] == 6.2
    assert data["uqc"] == "m2"
    assert data["verification_status"] == "extracted_unverified"
    assert data["source_document"] == "Appendix+4RE+wef+10+October+2024.pdf"
    assert data["page_number"] == 82

    ref_resp = client.post(
        "/api/v1/rodtep/reference-ask",
        json={
            "question": "Does RoDTEP apply to AA, EOU, and SEZ exporters until 31 December 2026?",
            "hs_code": "52094200",
            "exporter_category": "AA",
        },
    )
    assert ref_resp.status_code == 200
    ref_data = ref_resp.json()
    assert ref_data["reference_mode"] is True
    assert ref_data["reference_label"] == "Based on reference documents – not legally verified"
    assert ref_data["rate_pct"] is None
    assert len(ref_data["clauses"]) >= 1

    # Topic-aware filtering across FTP Rules and ICEGATE e-Scrip
    ftp_resp = client.post(
        "/api/v1/rodtep/reference-ask",
        json={"question": "Which FTP paragraph covers Appendix 4R?", "topic": "ftp"},
    )
    assert ftp_resp.status_code == 200
    assert ftp_resp.json()["topic"] == "ftp"
    assert any("FTP" in c["document_name"] for c in ftp_resp.json()["clauses"])

    ice_resp = client.post(
        "/api/v1/rodtep/reference-ask",
        json={"question": "How do exporters avail RoDTEP e-Scrips on ICEGATE?", "topic": "icegate"},
    )
    assert ice_resp.status_code == 200
    assert ice_resp.json()["topic"] == "icegate"
    assert any("ICEGATE" in c["document_name"] for c in ice_resp.json()["clauses"])


def test_dynamic_effective_date_and_strict_rate_cap_parsing():
    from app.services.rodtep_schedule import (
        _detect_row_action,
        _extract_effective_date_from_text,
        _parse_cap_strict,
        _parse_rate_strict,
    )

    assert _extract_effective_date_from_text("Notified w.e.f. 15.08.2025 under Notif 22") == "2025-08-15"
    assert _extract_effective_date_from_text("Effective from 1 July 2026") == "2026-07-01"
    assert _extract_effective_date_from_text("No date here", default="2025-05-01") == "2025-05-01"

    assert _detect_row_action("Omitted", "", "ADD") == "DELETE"
    assert _detect_row_action("Basmati rice", "0.9%/", "ADD") == "ADD"
    assert _detect_row_action("Revised rate for cotton", "2.1%", "ADD") == "MODIFY"

    assert _parse_rate_strict("0.9%/") == (0.9, None)
    assert _parse_rate_strict("1.2 / 1.5")[0] is None
    assert _parse_rate_strict("1.2 / 1.5")[1].startswith("ambiguous_rate:")
    assert _parse_rate_strict("150%")[1].startswith("out_of_range_rate:")

    assert _parse_cap_strict("Rs. 42.50") == (42.5, None)
    assert _parse_cap_strict("10 or 12")[0] is None
    assert _parse_cap_strict("10 or 12")[1].startswith("ambiguous_cap:")


def test_amendments_tie_breaking_expiry_and_historical_dates():
    from app.services.rodtep_schedule import lookup_consolidated_entry

    timeline = {
        "Appendix 4R::61091000": [
            {
                "schedule": "Appendix 4R",
                "hs_code": "61091000",
                "description": "Cotton T-shirts",
                "uqc": "u",
                "rate_pct": 3.0,
                "cap_inr_per_unit": 15.0,
                "effective_from": "2024-10-10",
                "effective_to": "2026-12-31",
                "action": "BASE",
                "notification_no": "Appendix 4R",
                "source_document": "base.pdf",
                "page_number": 10,
                "verification_status": "extracted_unverified",
            },
            # Same effective date tie-break: MODIFY must beat ADD, DELETE must beat MODIFY
            {
                "schedule": "Appendix 4R",
                "hs_code": "61091000",
                "description": "Cotton T-shirts",
                "uqc": "u",
                "rate_pct": 2.5,
                "cap_inr_per_unit": 12.0,
                "effective_from": "2025-05-01",
                "effective_to": "2025-12-31",
                "action": "MODIFY",
                "notification_no": "Notif 10/2025-26",
                "source_document": "amend2025.pdf",
                "page_number": 2,
                "verification_status": "extracted_unverified",
            },
            {
                "schedule": "Appendix 4R",
                "hs_code": "61091000",
                "description": "Cotton T-shirts",
                "uqc": "u",
                "rate_pct": 2.9,
                "cap_inr_per_unit": 14.0,
                "effective_from": "2025-05-01",
                "effective_to": "2025-12-31",
                "action": "ADD",
                "notification_no": "Notif 09/2025-26",
                "source_document": "amend2025.pdf",
                "page_number": 1,
                "verification_status": "extracted_unverified",
            },
        ]
    }
    sched = {"extended_to": "2026-12-31", "timeline": timeline}

    # Historical date before 2025 amendment -> gets 2024 BASE rate (3.0%)
    hist = validate_rodtep_eligibility("61091000", "DTA", date(2025, 1, 15), schedule_data=sched)
    assert hist["eligibility_status"] == "ELIGIBLE"
    assert hist["rate_pct"] == 3.0
    assert hist["verification_status"] == "extracted_unverified"

    # On/after 2025-05-01 -> MODIFY (2.5%) beats ADD (2.9%) deterministically
    amended = validate_rodtep_eligibility("61091000", "DTA", date(2025, 6, 1), schedule_data=sched)
    assert amended["eligibility_status"] == "ELIGIBLE"
    assert amended["rate_pct"] == 2.5

    # After per-entry effective_to (2025-12-31), even before global extended_to (2026-12-31) -> EXPIRED
    expired = validate_rodtep_eligibility("61091000", "DTA", date(2026, 2, 1), schedule_data=sched)
    assert expired["eligibility_status"] == "EXPIRED"
    assert expired["rate_pct"] is None


def test_ambiguous_or_incomplete_extracted_row_flagged_without_inventing_rates():
    sched = {
        "extended_to": "2026-12-31",
        "timeline": {
            "Appendix 4R::73181500": [
                {
                    "schedule": "Appendix 4R",
                    "hs_code": "73181500",
                    "description": "Screws and bolts",
                    "uqc": "kg",
                    "rate_pct": None,
                    "cap_inr_per_unit": None,
                    "effective_from": "2024-10-10",
                    "effective_to": "2026-12-31",
                    "action": "BASE",
                    "notification_no": "Appendix 4R",
                    "source_document": "base.pdf",
                    "page_number": 45,
                    "verification_status": "extracted_unverified",
                    "validation_issues": ["ambiguous_rate:1.2 / 1.5"],
                }
            ]
        },
    }
    res = validate_rodtep_eligibility("73181500", "DTA", date(2026, 6, 1), schedule_data=sched)
    assert res["eligibility_status"] == "NEEDS_REVIEW"
    assert res["rate_pct"] is None
    assert res["verification_status"] == "extracted_unverified"
    assert "ambiguous_rate:1.2 / 1.5" in res["verification_note"]
