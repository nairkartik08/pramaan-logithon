"""Consolidated RoDTEP Schedule builder from official DGFT PDFs (base + chronological amendments)."""

import json
import re
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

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


def _parse_rate(raw: str) -> Optional[float]:
    cleaned = re.sub(r"[^0-9.]", "", (raw or "").strip())
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_cap(raw: str) -> Optional[float]:
    cleaned = re.sub(r"[^0-9.]", "", (raw or "").strip())
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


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
                desc = " ".join(w[4] for w in row_words if 175.0 <= w[0] < 410.0).strip()
                uqc = " ".join(w[4] for w in row_words if 410.0 <= w[0] < 450.0).strip()
                rate_raw = " ".join(w[4] for w in row_words if 450.0 <= w[0] < 500.0).strip()
                cap_raw = " ".join(w[4] for w in row_words if w[0] >= 500.0).strip()

                entries.append(
                    {
                        "schedule": schedule_name,
                        "rodtep_entry": entry_no,
                        "hs_code": hw[4],
                        "description": desc,
                        "uqc": uqc,
                        "rate_pct": _parse_rate(rate_raw),
                        "cap_inr_per_unit": _parse_cap(cap_raw),
                        "effective_from": effective_from,
                        "effective_to": SCHEME_EXTENDED_TO,
                        "action": "BASE",
                        "notification_no": notification_no,
                        "source_document": pdf_path.name,
                        "page_number": page_no,
                        "verification_status": "verified",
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
    current_effective = "2025-05-01"
    current_action = "ADD"

    try:
        for page_no, page in enumerate(doc, start=1):
            text = page.get_text("text") or ""
            lower = text.lower()
            if "schedule 4re" in lower or "appendix 4re" in lower:
                current_schedule = "Appendix 4RE"
            elif "schedule 4r" in lower or "appendix 4r" in lower:
                current_schedule = "Appendix 4R"

            if "01.06.2025" in text:
                current_effective = "2025-06-01"
            elif "01.05.2025" in text:
                current_effective = "2025-05-01"
            elif "01.05.2026" in text:
                current_effective = "2026-05-01"

            if "deleted" in lower and "added" not in lower:
                current_action = "DELETE"
            elif "changed" in lower and "added" not in lower:
                current_action = "MODIFY"
            elif "added" in lower or "changes in tariff items" in lower:
                current_action = "ADD"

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

                    entries.append(
                        {
                            "schedule": current_schedule,
                            "rodtep_entry": cells[0] if hs_idx > 0 else "",
                            "hs_code": hs_code,
                            "description": desc,
                            "uqc": uqc,
                            "rate_pct": _parse_rate(rate_raw),
                            "cap_inr_per_unit": _parse_cap(cap_raw),
                            "effective_from": current_effective,
                            "effective_to": SCHEME_EXTENDED_TO,
                            "action": current_action,
                            "notification_no": default_notif,
                            "source_document": pdf_path.name,
                            "page_number": page_no,
                            "verification_status": "verified",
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

    # Build versioned timeline per (schedule, hs_code) chronologically
    timeline: Dict[str, List[Dict[str, Any]]] = {}
    all_events = base_4r + base_4re + amend_2025 + amend_2026
    all_events.sort(key=lambda e: e["effective_from"])

    for ev in all_events:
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
    """Return the active verified entry for (schedule, hs_code) as of shipment_date."""
    data = schedule_data or load_consolidated_schedule()
    key = f"{schedule}::{hs_code}"
    versions = data.get("timeline", {}).get(key, [])
    if not versions:
        return None

    ship_iso = shipment_date.isoformat()
    active: Optional[Dict[str, Any]] = None
    for ver in sorted(versions, key=lambda v: v["effective_from"]):
        if ver["effective_from"] <= ship_iso:
            active = ver

    if active is None:
        return None
    if active.get("action") == "DELETE":
        return {**active, "deleted": True}
    return active
