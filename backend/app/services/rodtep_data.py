"""Structured RoDTEP Excel dataset loader and deterministic validator."""

import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

from app.config import settings
from app.services.rodtep_schedule import (
    load_consolidated_schedule,
    lookup_consolidated_entry,
)

DEFAULT_DATASET_PATH = settings.DATA_DIR / "rodtep" / "PRAMAAN_RoDTEP_Dataset_v2.xlsx"
RODTEP_EXTENSION_END_DATE = date(2026, 12, 31)
RODTEP_DEFAULT_START_DATE = date(2024, 9, 30)

AA_EOU_SEZ_KEYWORDS = (
    "aa",
    "eou",
    "sez",
    "advance authorisation",
    "advance authorization",
    "export oriented",
    "special economic zone",
    "4re",
)

EligibilityStatus = Literal[
    "ELIGIBLE",
    "NOT_ELIGIBLE",
    "NEEDS_REVIEW",
    "INSUFFICIENT_EVIDENCE",
    "EXPIRED",
]


def _parse_rate_pct(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    text = str(raw).strip().replace("%", "").strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def _read_xlsx_with_openpyxl(xlsx_path: Path) -> Dict[str, List[List[str]]]:
    import openpyxl  # type: ignore

    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    result: Dict[str, List[List[str]]] = {}
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        rows: List[List[str]] = []
        for row in ws.iter_rows(values_only=True):
            vals = ["" if v is None else str(v).strip() for v in row]
            if any(vals):
                rows.append(vals)
        result[sheet_name] = rows
    return result


def _col_ref_to_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _read_xlsx_stdlib(xlsx_path: Path) -> Dict[str, List[List[str]]]:
    """Pure-stdlib XLSX reader supporting both sharedStrings and inlineStr."""
    ns_uri = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    ns = {"s": ns_uri}
    result: Dict[str, List[List[str]]] = {}

    with zipfile.ZipFile(xlsx_path) as zf:
        shared: List[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("s:si", ns):
                texts = [t.text or "" for t in si.iter(f"{{{ns_uri}}}t")]
                shared.append("".join(texts))

        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        sheets = [s.attrib.get("name", f"Sheet{i}") for i, s in enumerate(wb.findall(".//s:sheet", ns), 1)]

        for idx, sheet_name in enumerate(sheets, 1):
            sf = f"xl/worksheets/sheet{idx}.xml"
            if sf not in zf.namelist():
                continue
            sroot = ET.fromstring(zf.read(sf))
            rows: List[List[str]] = []
            for r in sroot.findall(".//s:row", ns):
                row_map: Dict[int, str] = {}
                max_col = -1
                for c in r.findall("s:c", ns):
                    ref = c.attrib.get("r", "")
                    col_idx = _col_ref_to_index(ref) if ref else (max_col + 1)
                    max_col = max(max_col, col_idx)
                    t = c.attrib.get("t")
                    v = c.find("s:v", ns)
                    is_el = c.find("s:is", ns)
                    if t == "inlineStr" and is_el is not None:
                        val = "".join(el.text or "" for el in is_el.iter(f"{{{ns_uri}}}t"))
                    elif v is not None and v.text is not None:
                        val = shared[int(v.text)] if t == "s" else v.text
                    else:
                        val = ""
                    row_map[col_idx] = val.strip()
                if max_col >= 0:
                    row_vals = [row_map.get(i, "") for i in range(max_col + 1)]
                    if any(row_vals):
                        rows.append(row_vals)
            result[sheet_name] = rows
    return result


def load_rodtep_dataset(xlsx_path: Optional[Path] = None) -> Dict[str, Any]:
    """Load structured HS codes, rates, verification notes, and sources from the RoDTEP Excel file."""
    target = xlsx_path or DEFAULT_DATASET_PATH
    if not target.exists():
        return {"records": [], "by_hs": {}, "sources": [], "dataset_path": str(target)}

    try:
        sheets = _read_xlsx_with_openpyxl(target)
    except ImportError:
        sheets = _read_xlsx_stdlib(target)

    starter_rows = sheets.get("Starter dataset") or next(iter(sheets.values()), [])
    records: List[Dict[str, Any]] = []
    by_hs: Dict[str, Dict[str, Any]] = {}

    if len(starter_rows) > 1:
        headers = [h.strip().lower() for h in starter_rows[0]]
        for row in starter_rows[1:]:
            padded = row + [""] * (len(headers) - len(row))
            raw = dict(zip(headers, padded))
            hs_code = re.sub(r"\D", "", raw.get("hs code", ""))
            if not hs_code:
                continue
            verification_note = raw.get("verification note", "")
            period_note = raw.get("period note", "")
            # Starter/demo dataset is explicitly unverified until checked against official DGFT schedule
            is_verified = (
                "starter/demo" not in verification_note.lower()
                and "verify against" not in verification_note.lower()
                and "unverified" not in verification_note.lower()
                and bool(verification_note)
            )
            record = {
                "category": raw.get("category", ""),
                "product": raw.get("product", ""),
                "hs_code": hs_code,
                "appendix_4r_rate_raw": raw.get("appendix 4r rate", ""),
                "appendix_4r_rate_pct": _parse_rate_pct(raw.get("appendix 4r rate")),
                "appendix_4re_rate_raw": raw.get("appendix 4re rate", ""),
                "appendix_4re_rate_pct": _parse_rate_pct(raw.get("appendix 4re rate")),
                "cap_inr_per_unit": None,
                "verification_note": verification_note,
                "period_note": period_note,
                "verification_status": "verified" if is_verified else "unverified",
                "valid_from": RODTEP_DEFAULT_START_DATE.isoformat(),
                "valid_to": RODTEP_EXTENSION_END_DATE.isoformat(),
            }
            records.append(record)
            by_hs[hs_code] = record

    sources_rows = sheets.get("Sources", [])
    sources: List[Dict[str, str]] = []
    if len(sources_rows) > 1:
        for row in sources_rows[1:]:
            source_name = row[0].strip() if len(row) > 0 else ""
            source_url = row[1].strip() if len(row) > 1 else ""
            if source_name or source_url:
                sources.append({"source": source_name, "url": source_url})

    return {
        "records": records,
        "by_hs": by_hs,
        "sources": sources,
        "dataset_path": str(target),
    }


def is_valid_hs8(hs_code: str) -> bool:
    return bool(re.fullmatch(r"\d{8}", (hs_code or "").strip()))


def normalize_exporter_category(exporter_category: Optional[str], input_sourcing: Optional[str] = None) -> str:
    combined = f"{exporter_category or ''} {input_sourcing or ''}".strip().lower()
    if any(re.search(rf"\b{re.escape(kw)}\b", combined) for kw in AA_EOU_SEZ_KEYWORDS):
        return "AA / EOU / SEZ"
    if not combined:
        return "DTA"
    return exporter_category.strip() if exporter_category and exporter_category.strip() else "DTA"


def select_schedule(exporter_category: Optional[str], input_sourcing: Optional[str] = None) -> Literal["Appendix 4R", "Appendix 4RE"]:
    """Select Appendix 4R for DTA exporters and Appendix 4RE for AA/EOU/SEZ exporters."""
    combined = f"{exporter_category or ''} {input_sourcing or ''}".strip().lower()
    if any(re.search(rf"\b{re.escape(kw)}\b", combined) for kw in AA_EOU_SEZ_KEYWORDS):
        return "Appendix 4RE"
    return "Appendix 4R"


def lookup_hs_code(hs_code: str, xlsx_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    """Search products using exact 8-digit HS codes."""
    clean = (hs_code or "").strip()
    if not is_valid_hs8(clean):
        return None
    dataset = load_rodtep_dataset(xlsx_path)
    return dataset["by_hs"].get(clean)


def _description_matches(query_desc: Optional[str], official_desc: str) -> bool:
    if not query_desc or not query_desc.strip() or not official_desc:
        return True
    # CTH sub-headings like 'Other', 'type', 'For men' inherit parent heading text
    if official_desc.strip().lower() in {"other", "others", "type"}:
        return True
    q_tokens = set(re.findall(r"[a-z]{3,}", query_desc.lower()))
    o_tokens = set(re.findall(r"[a-z]{3,}", official_desc.lower()))
    if not q_tokens or not o_tokens:
        return True
    # Allow if any meaningful token overlaps, or if query is generic like 'For men' / 'Denim'
    if q_tokens & o_tokens:
        return True
    # Common synonym pairs between starter Excel and CTH descriptions
    synonyms = {
        ("footwear", "men"),
        ("footwear", "women"),
        ("travel", "suit"),
        ("toilet", "toilet"),
        ("shirting", "shirting"),
    }
    for a, b in synonyms:
        if (a in q_tokens and b in o_tokens) or (b in q_tokens and a in o_tokens):
            return True
    return False


def validate_rodtep_eligibility(
    hs_code: str,
    exporter_category: Optional[str],
    shipment_date: date,
    input_sourcing: Optional[str] = None,
    rag_clauses: Optional[List[Dict[str, Any]]] = None,
    xlsx_path: Optional[Path] = None,
    product_description: Optional[str] = None,
    schedule_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Deterministic validation of HS code, exporter category, schedule, shipment date, and official evidence."""
    clean_hs = (hs_code or "").strip()
    normalized_cat = normalize_exporter_category(exporter_category, input_sourcing)
    schedule = select_schedule(exporter_category, input_sourcing)
    dataset = load_rodtep_dataset(xlsx_path)
    sources = dataset.get("sources", [])
    is_future_shipment = shipment_date > date.today()

    if not is_valid_hs8(clean_hs):
        return {
            "hs_code": clean_hs,
            "product_description": "",
            "category": "",
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "NOT_ELIGIBLE",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": None,
            "unverified_starter_rate_pct": None,
            "verification_status": "unverified",
            "verification_note": "Invalid HS code format. An exact 8-digit ITC-HS code is required.",
            "conditions_and_exclusions": [
                "HS code must be an exact 8-digit numeric ITC-HS code."
            ],
            "sources": sources,
            "official_source_document": None,
            "official_page_number": None,
            "official_notification_no": None,
        }

    # Check consolidated official schedule first
    consolidated = schedule_data if schedule_data is not None else load_consolidated_schedule()
    official_entry = lookup_consolidated_entry(clean_hs, schedule, shipment_date, consolidated)
    record = dataset["by_hs"].get(clean_hs)
    rag_clauses = rag_clauses or []
    verified_rag_clauses = [c for c in rag_clauses if c.get("verification_status") == "verified"]

    # Check for conflicting RAG clauses
    if len({c.get("notification_no") for c in verified_rag_clauses if c.get("rate_conflict")}) > 0:
        return {
            "hs_code": clean_hs,
            "product_description": (official_entry or {}).get("description") or (record or {}).get("product", ""),
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "NEEDS_REVIEW",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": (official_entry or {}).get("uqc"),
            "unverified_starter_rate_pct": None,
            "verification_status": "unverified",
            "verification_note": "Conflicting notification clauses detected; manual compliance review required.",
            "conditions_and_exclusions": ["Conflicting notification clauses found."],
            "sources": sources,
            "official_source_document": (official_entry or {}).get("source_document"),
            "official_page_number": (official_entry or {}).get("page_number"),
            "official_notification_no": (official_entry or {}).get("notification_no"),
        }

    # Check shipment date against extension window
    extended_to = date.fromisoformat(consolidated.get("extended_to", "2026-12-31"))
    if shipment_date > extended_to or shipment_date < date(2024, 10, 10):
        return {
            "hs_code": clean_hs,
            "product_description": (official_entry or {}).get("description") or (record or {}).get("product", ""),
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "EXPIRED",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": (official_entry or {}).get("uqc"),
            "unverified_starter_rate_pct": None,
            "verification_status": "unverified",
            "verification_note": f"Shipment date {shipment_date.isoformat()} falls outside the RoDTEP validity window (2024-10-10 to {extended_to.isoformat()}).",
            "conditions_and_exclusions": [
                f"Shipment date {shipment_date.isoformat()} is outside valid RoDTEP notification period ending {extended_to.isoformat()}."
            ],
            "sources": sources,
            "official_source_document": (official_entry or {}).get("source_document"),
            "official_page_number": (official_entry or {}).get("page_number"),
            "official_notification_no": (official_entry or {}).get("notification_no"),
        }

    # Official entry expired by per-entry effective_to
    if official_entry and official_entry.get("expired"):
        entry_status = official_entry.get("verification_status", "extracted_unverified")
        if entry_status == "verified" and not official_entry.get("reviewer_attestation"):
            entry_status = "extracted_unverified"
        return {
            "hs_code": clean_hs,
            "product_description": official_entry.get("description") or (record or {}).get("product", ""),
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "EXPIRED",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": official_entry.get("uqc"),
            "unverified_starter_rate_pct": None,
            "verification_status": entry_status,
            "verification_note": f"Tariff line {clean_hs} expired on {official_entry.get('effective_to')} under {official_entry.get('notification_no')}.",
            "conditions_and_exclusions": [f"Entry effective_to {official_entry.get('effective_to')} precedes shipment date {shipment_date.isoformat()}."],
            "sources": sources,
            "official_source_document": official_entry.get("source_document"),
            "official_page_number": official_entry.get("page_number"),
            "official_notification_no": official_entry.get("notification_no"),
        }

    # Official entry has ambiguous/incomplete extracted values -> NEEDS_REVIEW without inventing rates
    if official_entry and not official_entry.get("deleted") and (
        official_entry.get("rate_pct") is None
        or any(
            str(i).startswith(("ambiguous_", "out_of_range_", "missing_rate", "missing_uqc"))
            for i in (official_entry.get("validation_issues") or [])
        )
    ):
        entry_status = official_entry.get("verification_status", "extracted_unverified")
        if entry_status == "verified" and not official_entry.get("reviewer_attestation"):
            entry_status = "extracted_unverified"
        issues = official_entry.get("validation_issues") or ["incomplete_extracted_row"]
        return {
            "hs_code": clean_hs,
            "product_description": official_entry.get("description") or (record or {}).get("product", ""),
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "NEEDS_REVIEW",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": official_entry.get("uqc") or None,
            "unverified_starter_rate_pct": None,
            "verification_status": entry_status,
            "verification_note": f"Extracted entry has ambiguous or incomplete fields ({', '.join(issues)}); manual verification required.",
            "conditions_and_exclusions": [f"Extracted row validation issues: {', '.join(issues)}"],
            "sources": sources,
            "official_source_document": official_entry.get("source_document"),
            "official_page_number": official_entry.get("page_number"),
            "official_notification_no": official_entry.get("notification_no"),
        }

    # Official entry deleted by amendment
    if official_entry and official_entry.get("deleted"):
        return {
            "hs_code": clean_hs,
            "product_description": official_entry.get("description", ""),
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "NOT_ELIGIBLE",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": official_entry.get("uqc"),
            "unverified_starter_rate_pct": None,
            "verification_status": "verified",
            "verification_note": f"Tariff line {clean_hs} was deleted under {official_entry.get('notification_no')}.",
            "conditions_and_exclusions": [f"Deleted w.e.f. {official_entry.get('effective_from')}"],
            "sources": sources,
            "official_source_document": official_entry.get("source_document"),
            "official_page_number": official_entry.get("page_number"),
            "official_notification_no": official_entry.get("notification_no"),
        }

    # Official entry found (note: PDF-extracted entries remain extracted_unverified until attested)
    if official_entry and official_entry.get("rate_pct") is not None:
        entry_status = official_entry.get("verification_status", "extracted_unverified")
        if entry_status == "verified" and not official_entry.get("reviewer_attestation"):
            entry_status = "extracted_unverified"

        if entry_status == "rejected":
            return {
                "hs_code": clean_hs,
                "product_description": official_entry.get("description") or (record or {}).get("product", ""),
                "category": (record or {}).get("category", ""),
                "exporter_category": normalized_cat,
                "shipment_date": shipment_date,
                "is_future_shipment": is_future_shipment,
                "applicable_schedule": schedule,
                "eligibility_status": "NOT_ELIGIBLE",
                "rate_pct": None,
                "cap_inr_per_unit": None,
                "uqc": official_entry.get("uqc"),
                "unverified_starter_rate_pct": None,
                "verification_status": "rejected",
                "verification_note": f"Extracted RoDTEP entry for {clean_hs} was rejected during compliance review.",
                "conditions_and_exclusions": ["Extracted RoDTEP entry marked rejected."],
                "sources": sources,
                "official_source_document": official_entry.get("source_document"),
                "official_page_number": official_entry.get("page_number"),
                "official_notification_no": official_entry.get("notification_no"),
            }

        official_desc = official_entry.get("description") or (record or {}).get("product", "")
        conditions = [
            f"{schedule} applies to {'AA / EOU / SEZ' if schedule == 'Appendix 4RE' else 'DTA'} exports.",
            f"Effective from {official_entry.get('effective_from')} through {extended_to.isoformat()} (Notification 41/2026-27).",
        ]
        if is_future_shipment:
            conditions.append("Future planned shipment: verify any new DGFT amendments prior to Let Export Order (LEO).")
        else:
            conditions.append("Completed/current shipment date within verified RoDTEP validity window.")

        if not _description_matches(product_description, official_desc):
            return {
                "hs_code": clean_hs,
                "product_description": official_desc,
                "category": (record or {}).get("category", ""),
                "exporter_category": normalized_cat,
                "shipment_date": shipment_date,
                "is_future_shipment": is_future_shipment,
                "applicable_schedule": schedule,
                "eligibility_status": "NEEDS_REVIEW",
                "rate_pct": None,
                "cap_inr_per_unit": None,
                "uqc": official_entry.get("uqc"),
                "unverified_starter_rate_pct": None,
                "verification_status": "unverified",
                "verification_note": f"Product description '{product_description}' does not match official CTH description '{official_desc}'.",
                "conditions_and_exclusions": conditions + ["Product description mismatch with official CTH tariff line."],
                "sources": sources,
                "official_source_document": official_entry.get("source_document"),
                "official_page_number": official_entry.get("page_number"),
                "official_notification_no": official_entry.get("notification_no"),
            }

        return {
            "hs_code": clean_hs,
            "product_description": official_desc,
            "category": (record or {}).get("category", ""),
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "ELIGIBLE",
            "rate_pct": official_entry["rate_pct"],
            "cap_inr_per_unit": official_entry.get("cap_inr_per_unit"),
            "uqc": official_entry.get("uqc"),
            "unverified_starter_rate_pct": None,
            "verification_status": entry_status,
            "verification_note": (
                f"Verified against {official_entry.get('source_document')} (p.{official_entry.get('page_number')}) and Notification 41/2026-27."
                if entry_status == "verified"
                else f"Extracted from {official_entry.get('source_document')} (p.{official_entry.get('page_number')}) — status: {entry_status}; independent official verification required."
            ),
            "conditions_and_exclusions": conditions,
            "sources": sources,
            "official_source_document": official_entry.get("source_document"),
            "official_page_number": official_entry.get("page_number"),
            "official_notification_no": official_entry.get("notification_no"),
        }

    # Fallback: starter Excel only (unverified) -> NEEDS_REVIEW, never confirmed
    if record is not None:
        starter_rate = (
            record["appendix_4re_rate_pct"]
            if schedule == "Appendix 4RE"
            else record["appendix_4r_rate_pct"]
        )
        return {
            "hs_code": clean_hs,
            "product_description": record["product"],
            "category": record["category"],
            "exporter_category": normalized_cat,
            "shipment_date": shipment_date,
            "is_future_shipment": is_future_shipment,
            "applicable_schedule": schedule,
            "eligibility_status": "NEEDS_REVIEW",
            "rate_pct": None,
            "cap_inr_per_unit": None,
            "uqc": None,
            "unverified_starter_rate_pct": starter_rate,
            "verification_status": "unverified",
            "verification_note": record["verification_note"],
            "conditions_and_exclusions": [
                "Starter dataset values are unverified; official schedule entry not found for this date."
            ],
            "sources": sources,
            "official_source_document": None,
            "official_page_number": None,
            "official_notification_no": None,
        }

    return {
        "hs_code": clean_hs,
        "product_description": "",
        "category": "",
        "exporter_category": normalized_cat,
        "shipment_date": shipment_date,
        "is_future_shipment": is_future_shipment,
        "applicable_schedule": schedule,
        "eligibility_status": "INSUFFICIENT_EVIDENCE",
        "rate_pct": None,
        "cap_inr_per_unit": None,
        "uqc": None,
        "unverified_starter_rate_pct": None,
        "verification_status": "unverified",
        "verification_note": f"HS code {clean_hs} was not found in consolidated official RoDTEP schedules or starter dataset.",
        "conditions_and_exclusions": [
            "Verify HS code against the official DGFT Appendix 4R / 4RE schedule."
        ],
        "sources": sources,
        "official_source_document": None,
        "official_page_number": None,
        "official_notification_no": None,
    }
