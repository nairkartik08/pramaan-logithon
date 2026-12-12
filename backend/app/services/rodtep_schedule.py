"""Consolidated RoDTEP Schedule builder from official DGFT PDFs (base + chronological amendments)."""

import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pymupdf

from app.config import settings

RODTEP_PDF_DIR = settings.DATA_DIR / "rodtep" / "pdf"
CONSOLIDATED_SCHEDULE_PATH = settings.DATA_DIR / "rodtep" / "index" / "consolidated_schedule.json"

BASE_4R_PDF = "Appendix+4R+wef+10th+October+2024.pdf"
BASE_4RE_PDF = "Appendix+4RE+wef+10+October+2024.pdf"
AMEND_2025_PDF = "Changes in Tariff Items under RoDTEP Schedule 4R and 4RE consequent to the amendment of the First Schedule to the Customs Tariff Act.pdf"
AMEND_2026_PDF = "Changes+to+be+made+in+Appendix+4R+and+Appendix+4RE.pdf"
NOTIF_41_PDF = "41_Notification_2026_27.pdf"

BASE_EFFECTIVE_FROM = "2024-10-10"
SCHEME_EXTENDED_TO = "2026-12-31"

ACTION_PRIORITY = {
    "BASE": 0,
    "ADD": 1,
    "MODIFY": 2,
    "DELETE": 3,
}


def _parse_rate_strict(raw: str) -> Tuple[Optional[float], Optional[str]]:
    """Parse a RoDTEP percentage rate without blindly stripping ambiguous characters."""
    text = (raw or "").strip()
    if not text or text in {"-", "--", "NA", "N/A"}:
        return None, None
    # Allow clean percentage formats like '0.9%', '3.6', '0.9%/' (seen in DGFT 2025 PDF)
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*%?\s*/?", text)
    if not m:
        return None, f"ambiguous_rate:{text}"
    val = float(m.group(1))
    if val < 0.0 or val > 100.0:
        return None, f"out_of_range_rate:{text}"
    return val, None


def _parse_cap_strict(raw: str) -> Tuple[Optional[float], Optional[str]]:
    """Parse a per-unit cap in INR without blindly stripping ambiguous characters."""
    text = (raw or "").strip()
    if not text or text in {"-", "--", "NA", "N/A"}:
        return None, None
    m = re.fullmatch(r"(?:Rs\.?|INR)?\s*(\d+(?:\.\d+)?)", text, re.IGNORECASE)
    if not m:
        return None, f"ambiguous_cap:{text}"
    val = float(m.group(1))
    if val < 0.0:
        return None, f"out_of_range_cap:{text}"
    return val, None


def _parse_rate(raw: str) -> Optional[float]:
    val, _ = _parse_rate_strict(raw)
    return val


def _parse_cap(raw: str) -> Optional[float]:
    val, _ = _parse_cap_strict(raw)
    return val


def _parse_date_token(token: str) -> Optional[str]:
    clean = (token or "").strip().rstrip(".,;:")
    for fmt in ("%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d %B %Y", "%d %b %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(clean, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _extract_effective_date_from_text(text: str, default: Optional[str] = None) -> Optional[str]:
    """Dynamically extract effective date (w.e.f. / with effect from / effective from) from PDF page text."""
    patterns = [
        r"(?:w\.?\s*e\.?\s*f\.?|with\s+effect\s+from|effective\s+from)\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+\d{4})",
        r"updated\s+list\s+as\s+on\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})",
    ]
    for pat in patterns:
        for match in re.finditer(pat, text or "", re.IGNORECASE):
            parsed = _parse_date_token(match.group(1))
            if parsed:
                return parsed
    return default


def _extract_notification_from_text(text: str, default_notif: str) -> str:
    m = re.search(
        r"Notification\s*No\.?\s*:?\s*([0-9]+/[0-9]{4}(?:-[0-9]{2,4})?)",
        text or "",
        re.IGNORECASE,
    )
    if m:
        return f"Notification No. {m.group(1)}"
    return default_notif


def _detect_row_action(desc: str, rate_raw: str, section_action: str) -> str:
    d_lower = (desc or "").strip().lower()
    r_lower = (rate_raw or "").strip().lower()
    if any(kw in d_lower for kw in ("omitted", "deleted", "withdrawn")) or r_lower in {"omitted", "deleted"}:
        return "DELETE"
    if any(kw in d_lower for kw in ("modified", "revised", "substituted")):
        return "MODIFY"
    return section_action


def _timeline_sort_key(entry: Dict[str, Any]) -> Tuple[str, int, str, int]:
    return (
        entry.get("effective_from") or "",
        ACTION_PRIORITY.get(entry.get("action", "ADD"), 1),
        entry.get("source_document") or "",
        int(entry.get("page_number") or 0),
    )


def _extract_base_schedule_entries(
    pdf_path: Path,
    schedule_name: str,
    effective_from: str,
    notification_no: str,
) -> List[Dict[str, Any]]:
    """Fast coordinate-based extraction from Appendix 4R / 4RE PDFs."""
    if not pdf_path.exists():
        return []
    entries: List[Dict[str, Any]] = []
    doc = pymupdf.open(str(pdf_path))
    try:
        for page_no, page in enumerate(doc, start=1):
            words = page.get_text("words")
            hs_words = [
                w for w in words
                if re.fullmatch(r"\d{8}", w[4]) and 95.0 <= w[0] <= 185.0
            ]
            if not hs_words:
                continue
            hs_words.sort(key=lambda w: w[1])
            for idx, hw in enumerate(hs_words):
                y_top = hw[1] - 4.0
                y_bot = (hs_words[idx + 1][1] - 4.0) if idx + 1 < len(hs_words) else (hw[1] + 45.0)
                row_words = [w for w in words if y_top <= w[1] < y_bot]
                row_words.sort(key=lambda w: (round(w[1], 1), w[0]))

                entry_no = " ".join(w[4] for w in row_words if w[0] < 105.0).strip()
                desc = " ".join(w[4] for w in row_words if 168.0 <= w[0] < 410.0).strip()
                uqc = " ".join(w[4] for w in row_words if 410.0 <= w[0] < 450.0).strip()
                rate_raw = " ".join(w[4] for w in row_words if 450.0 <= w[0] < 500.0).strip()
                cap_raw = " ".join(w[4] for w in row_words if w[0] >= 500.0).strip()

                rate_val, rate_issue = _parse_rate_strict(rate_raw)
                cap_val, cap_issue = _parse_cap_strict(cap_raw)
                issues: List[str] = []
                if not desc:
                    issues.append("missing_description")
                if not uqc:
                    issues.append("missing_uqc")
                if rate_val is None and not rate_issue:
                    issues.append("missing_rate")
                if rate_issue:
                    issues.append(rate_issue)
                if cap_issue:
                    issues.append(cap_issue)

                entries.append(
                    {
                        "schedule": schedule_name,
                        "rodtep_entry": entry_no,
                        "hs_code": hw[4],
                        "description": desc,
                        "uqc": uqc,
                        "rate_pct": rate_val,
                        "cap_inr_per_unit": cap_val,
                        "effective_from": effective_from,
                        "effective_to": SCHEME_EXTENDED_TO,
                        "action": "BASE",
                        "notification_no": notification_no,
                        "source_document": pdf_path.name,
                        "page_number": page_no,
                        "verification_status": "extracted_unverified",
                        "validation_issues": issues,
                    }
                )
    finally:
        doc.close()
    return entries


def _extract_amendment_entries(
    pdf_path: Path,
    default_notif: str,
) -> List[Dict[str, Any]]:
    """Extract chronological amendment entries (additions/deletions/changes) from 2025/2026 PDFs."""
    if not pdf_path.exists():
        return []
    entries: List[Dict[str, Any]] = []
    doc = pymupdf.open(str(pdf_path))
    current_schedule = "Appendix 4R"
    current_effective: Optional[str] = None
    section_action = "ADD"
    current_notif = default_notif

    try:
        for page_no, page in enumerate(doc, start=1):
            text = page.get_text("text") or ""
            lower = text.lower()
            if "schedule 4re" in lower or "appendix 4re" in lower or "aa / eou / sez" in lower or "eou/sez" in lower:
                current_schedule = "Appendix 4RE"
            elif "schedule 4r" in lower or "appendix 4r" in lower or "for dta" in lower:
                current_schedule = "Appendix 4R"

            extracted_eff = _extract_effective_date_from_text(text)
            if extracted_eff:
                current_effective = extracted_eff
            current_notif = _extract_notification_from_text(text, current_notif)

            if "deleted" in lower and "added" not in lower and "changes in tariff items" not in lower:
                section_action = "DELETE"
            elif ("modified" in lower or "revised" in lower or "changed" in lower) and "added" not in lower and "changes in tariff items" not in lower:
                section_action = "MODIFY"
            else:
                section_action = "ADD"

            tables = page.find_tables()
            for table in tables.tables:
                for row in table.extract():
                    cells = [(c or "").replace("\n", " ").strip() for c in row]
                    if len(cells) < 2:
                        continue
                    hs_idx = next((i for i, c in enumerate(cells) if re.fullmatch(r"\d{8}", c)), None)
                    if hs_idx is None:
                        continue
                    hs_code = cells[hs_idx]
                    desc = cells[hs_idx + 1] if hs_idx + 1 < len(cells) else ""
                    uqc = cells[hs_idx + 2] if hs_idx + 2 < len(cells) else ""
                    rate_raw = cells[hs_idx + 3] if hs_idx + 3 < len(cells) else ""
                    cap_raw = cells[hs_idx + 4] if hs_idx + 4 < len(cells) else ""

                    row_action = _detect_row_action(desc, rate_raw, section_action)
                    rate_val, rate_issue = _parse_rate_strict(rate_raw)
                    cap_val, cap_issue = _parse_cap_strict(cap_raw)

                    issues: List[str] = []
                    if not current_effective:
                        issues.append("missing_effective_date")
                    if row_action != "DELETE":
                        if not desc:
                            issues.append("missing_description")
                        if not uqc:
                            issues.append("missing_uqc")
                        if rate_val is None and not rate_issue:
                            issues.append("missing_rate")
                    if rate_issue:
                        issues.append(rate_issue)
                    if cap_issue:
                        issues.append(cap_issue)

                    entries.append(
                        {
                            "schedule": current_schedule,
                            "rodtep_entry": cells[0] if hs_idx > 0 else "",
                            "hs_code": hs_code,
                            "description": desc,
                            "uqc": uqc,
                            "rate_pct": None if row_action == "DELETE" else rate_val,
                            "cap_inr_per_unit": None if row_action == "DELETE" else cap_val,
                            "effective_from": current_effective or BASE_EFFECTIVE_FROM,
                            "effective_to": SCHEME_EXTENDED_TO,
                            "action": row_action,
                            "notification_no": current_notif,
                            "source_document": pdf_path.name,
                            "page_number": page_no,
                            "verification_status": "extracted_unverified",
                            "validation_issues": issues,
                        }
                    )
    finally:
        doc.close()
    return entries


def build_consolidated_schedule(
    pdf_dir: Optional[Path] = None,
    output_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Build and persist the versioned, consolidated RoDTEP schedule from official PDFs."""
    target_dir = pdf_dir or RODTEP_PDF_DIR
    target_out = output_path or CONSOLIDATED_SCHEDULE_PATH
    target_out.parent.mkdir(parents=True, exist_ok=True)

    base_4r = _extract_base_schedule_entries(
        target_dir / BASE_4R_PDF,
        schedule_name="Appendix 4R",
        effective_from=BASE_EFFECTIVE_FROM,
        notification_no="Appendix 4R (w.e.f. 10.10.2024)",
    )
    base_4re = _extract_base_schedule_entries(
        target_dir / BASE_4RE_PDF,
        schedule_name="Appendix 4RE",
        effective_from=BASE_EFFECTIVE_FROM,
        notification_no="Appendix 4RE (w.e.f. 10.10.2024)",
    )
    amend_2025 = _extract_amendment_entries(
        target_dir / AMEND_2025_PDF,
        default_notif="Notification No. 10/2025-26",
    )
    amend_2026 = _extract_amendment_entries(
        target_dir / AMEND_2026_PDF,
        default_notif="Notification No. 15/2026-27",
    )

    # Check Notification 41/2026-27 extension validity
    notif_41_path = target_dir / NOTIF_41_PDF
    extension_verified = False
    if notif_41_path.exists():
        doc = pymupdf.open(str(notif_41_path))
        txt = "\n".join(p.get_text("text") or "" for p in doc).lower()
        doc.close()
        if "december" in txt and ("2026" in txt or "m26" in txt) and "appendix 4r" in txt:
            extension_verified = True

    # Build versioned timeline per (schedule, hs_code) chronologically with deterministic tie-breaking
    timeline: Dict[str, List[Dict[str, Any]]] = {}
    all_events = base_4r + base_4re + amend_2025 + amend_2026
    all_events.sort(key=_timeline_sort_key)

    incomplete_count = 0
    ambiguous_count = 0
    deleted_count = 0
    for ev in all_events:
        issues = ev.get("validation_issues") or []
        if issues:
            incomplete_count += 1
        if any(i.startswith("ambiguous_") or i.startswith("out_of_range_") for i in issues):
            ambiguous_count += 1
        if ev.get("action") == "DELETE":
            deleted_count += 1
        key = f"{ev['schedule']}::{ev['hs_code']}"
        timeline.setdefault(key, []).append(ev)

    payload = {
        "extension_verified": extension_verified,
        "extended_to": SCHEME_EXTENDED_TO if extension_verified else "2026-09-30",
        "counts": {
            "base_4r": len(base_4r),
            "base_4re": len(base_4re),
            "amend_2025": len(amend_2025),
            "amend_2026": len(amend_2026),
            "total_events": len(all_events),
            "incomplete_rows": incomplete_count,
            "ambiguous_values": ambiguous_count,
            "deleted_rows": deleted_count,
            "unique_schedule_hs_keys": len(timeline),
        },
        "timeline": timeline,
    }
    target_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def load_consolidated_schedule(
    pdf_dir: Optional[Path] = None,
    output_path: Optional[Path] = None,
) -> Dict[str, Any]:
    target_out = output_path or CONSOLIDATED_SCHEDULE_PATH
    if target_out.exists():
        try:
            data = json.loads(target_out.read_text(encoding="utf-8"))
            if isinstance(data, dict) and "timeline" in data:
                return data
        except Exception:
            pass
    return build_consolidated_schedule(pdf_dir=pdf_dir, output_path=target_out)


def lookup_consolidated_entry(
    hs_code: str,
    schedule: str,
    shipment_date: date,
    schedule_data: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """Return the active entry for (schedule, hs_code) as of shipment_date, respecting effective_from/to and tie-breaking."""
    if not re.fullmatch(r"\d{8}", (hs_code or "").strip()):
        return None
    data = schedule_data or load_consolidated_schedule()
    key = f"{schedule}::{hs_code}"
    versions = data.get("timeline", {}).get(key, [])
    if not versions:
        return None

    ship_iso = shipment_date.isoformat()
    active: Optional[Dict[str, Any]] = None
    for ver in sorted(versions, key=_timeline_sort_key):
        eff_from = ver.get("effective_from") or ""
        if eff_from and eff_from <= ship_iso:
            active = ver

    if active is None:
        return None
    # Raw PDF-extracted entries without explicit reviewer attestation are never legally verified
    if active.get("verification_status") == "verified" and not active.get("reviewer_attestation"):
        active = {**active, "verification_status": "extracted_unverified"}
    eff_to = active.get("effective_to")
    if eff_to and ship_iso > eff_to:
        return {**active, "expired": True}
    if active.get("action") == "DELETE":
        return {**active, "deleted": True}
    return active
