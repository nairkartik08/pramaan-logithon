"""Independent structured extractor for Commercial Invoices and Packing Lists."""

from __future__ import annotations

import json
import re
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

from pydantic import BaseModel

from app.config import settings
from app.schemas import (
    DocumentFieldEvidence,
    DocumentLineItem,
    ExtractedDocumentRecord,
)
from app.services.hs_classifier import known_hs_codes
from app.services.ocr_pipeline import (
    ExtractedDocumentContent,
    ExtractedLine,
    ExtractedTable,
    extract_document_content,
)

UNIT_ALIASES: Dict[str, str] = {
    "pc": "PCS",
    "pcs": "PCS",
    "piece": "PCS",
    "pieces": "PCS",
    "unit": "PCS",
    "units": "PCS",
    "no": "NOS",
    "nos": "NOS",
    "number": "NOS",
    "numbers": "NOS",
    "kg": "KG",
    "kgs": "KG",
    "kilogram": "KG",
    "kilograms": "KG",
    "g": "G",
    "gm": "G",
    "gms": "G",
    "gram": "G",
    "grams": "G",
    "mt": "MT",
    "mts": "MT",
    "ton": "MT",
    "tons": "MT",
    "tonne": "MT",
    "tonnes": "MT",
    "metric ton": "MT",
    "metric tons": "MT",
    "metric tonne": "MT",
    "metric tonnes": "MT",
    "lb": "LB",
    "lbs": "LB",
    "l": "LTR",
    "ltr": "LTR",
    "ltrs": "LTR",
    "liter": "LTR",
    "liters": "LTR",
    "litre": "LTR",
    "litres": "LTR",
    "m": "MTR",
    "mtr": "MTR",
    "mtrs": "MTR",
    "meter": "MTR",
    "meters": "MTR",
    "metre": "MTR",
    "metres": "MTR",
    "sqm": "SQM",
    "m2": "SQM",
    "set": "SET",
    "sets": "SET",
    "pair": "PAIR",
    "pairs": "PAIR",
    "doz": "DOZEN",
    "dozen": "DOZEN",
    "box": "BOX",
    "boxes": "BOX",
    "carton": "CTN",
    "cartons": "CTN",
    "ctn": "CTN",
    "ctns": "CTN",
    "bag": "BAG",
    "bags": "BAG",
    "pallet": "PLT",
    "pallets": "PLT",
}

PKG_UNIT_TO_TYPE: Dict[str, str] = {
    "carton": "Cartons",
    "cartons": "Cartons",
    "ctn": "Cartons",
    "ctns": "Cartons",
    "bag": "Bags",
    "bags": "Bags",
    "box": "Boxes",
    "boxes": "Boxes",
    "pallet": "Pallets",
    "pallets": "Pallets",
    "drum": "Drums",
    "drums": "Drums",
    "bale": "Bales",
    "bales": "Bales",
    "roll": "Rolls",
    "rolls": "Rolls",
    "crate": "Crates",
    "crates": "Crates",
    "pkg": "Packages",
    "pkgs": "Packages",
    "package": "Packages",
    "packages": "Packages",
}

COUNTRY_ALIASES: Dict[str, str] = {
    "united arab emirates": "AE",
    "uae": "AE",
    "united states of america": "US",
    "united states": "US",
    "usa": "US",
    "united kingdom": "GB",
    "uk": "GB",
    "great britain": "GB",
    "germany": "DE",
    "deutschland": "DE",
    "france": "FR",
    "italy": "IT",
    "spain": "ES",
    "netherlands": "NL",
    "belgium": "BE",
    "switzerland": "CH",
    "austria": "AT",
    "poland": "PL",
    "sweden": "SE",
    "norway": "NO",
    "denmark": "DK",
    "finland": "FI",
    "ireland": "IE",
    "portugal": "PT",
    "greece": "GR",
    "turkey": "TR",
    "china": "CN",
    "hong kong": "HK",
    "japan": "JP",
    "south korea": "KR",
    "korea": "KR",
    "singapore": "SG",
    "malaysia": "MY",
    "thailand": "TH",
    "vietnam": "VN",
    "indonesia": "ID",
    "philippines": "PH",
    "australia": "AU",
    "new zealand": "NZ",
    "canada": "CA",
    "mexico": "MX",
    "brazil": "BR",
    "south africa": "ZA",
    "kenya": "KE",
    "saudi arabia": "SA",
    "qatar": "QA",
    "oman": "OM",
    "kuwait": "KW",
    "bahrain": "BH",
    "israel": "IL",
    "egypt": "EG",
    "bangladesh": "BD",
    "sri lanka": "LK",
    "nepal": "NP",
    "india": "IN",
}

CURRENCY_ALIASES: Dict[str, str] = {
    "₹": "INR",
    "rs.": "INR",
    "rs": "INR",
    "inr": "INR",
    "us$": "USD",
    "usd": "USD",
    "€": "EUR",
    "eur": "EUR",
    "£": "GBP",
    "gbp": "GBP",
    "aed": "AED",
    "cad": "CAD",
    "aud": "AUD",
    "sgd": "SGD",
    "jpy": "JPY",
    "¥": "JPY",
    "cny": "CNY",
    "chf": "CHF",
}

INCOTERMS = ("EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP")

_OCR_DIGIT_CONFUSIONS = str.maketrans("OISBZoisbz", "0158201582")
_NUM_RE = r"(?:(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?)"
_UNIT_WORDS_RE = (
    r"(?:pcs|pc|pieces?|nos|no|kgs?|kilograms?|gms?|grams?|mts?|metric\s+tons?|"
    r"metric\s+tonnes?|tonnes?|tons?|ltrs?|litres?|liters?|l|mtrs?|metres?|meters?|m|"
    r"sqm|m2|sets?|pairs?|dozens?|doz|units?)"
)


def _to_decimal(raw: Any) -> Optional[Decimal]:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, Decimal):
        return raw if raw.is_finite() else None
    if isinstance(raw, (int, float)):
        try:
            d = Decimal(str(raw))
            return d if d.is_finite() else None
        except InvalidOperation:
            return None
    s = re.sub(r"[,\s]", "", str(raw).strip())
    if not s:
        return None
    m = re.search(r"-?\d+(?:\.\d+)?", s)
    if not m:
        return None
    try:
        d = Decimal(m.group(0))
        return d if d.is_finite() else None
    except InvalidOperation:
        return None


def _to_float(raw: Any) -> Optional[float]:
    d = _to_decimal(raw)
    return float(d) if d is not None else None


def normalize_unit(raw: Optional[str]) -> Optional[str]:
    if not raw or not str(raw).strip():
        return None
    cleaned = re.sub(r"\s+", " ", str(raw).strip().lower().rstrip("."))
    return UNIT_ALIASES.get(cleaned, str(raw).strip().upper())


def normalize_currency(raw: Optional[str]) -> Optional[str]:
    if not raw or not str(raw).strip():
        return None
    key = str(raw).strip().lower()
    return CURRENCY_ALIASES.get(key, key.upper() if re.fullmatch(r"[a-z]{3}", key) else None)


def normalize_country(raw: Optional[str]) -> Optional[str]:
    if not raw or not str(raw).strip():
        return None
    text = str(raw).strip()
    iso_paren = re.search(r"\(([A-Z]{2})\)", text)
    if iso_paren:
        return iso_paren.group(1).upper()
    lower = text.lower()
    for alias in sorted(COUNTRY_ALIASES, key=len, reverse=True):
        if re.search(rf"(?<![a-z]){re.escape(alias)}(?![a-z])", lower):
            return COUNTRY_ALIASES[alias]
    if re.fullmatch(r"[A-Za-z]{2}", text) and text.upper() in set(COUNTRY_ALIASES.values()):
        return text.upper()
    return None


def normalize_date_str(raw: Optional[str]) -> Optional[str]:
    if not raw or not str(raw).strip():
        return None
    s = re.sub(r"(\d)(?:st|nd|rd|th)\b", r"\1", str(raw).strip(), flags=re.IGNORECASE)
    s = re.sub(r"\s+", " ", s)
    from datetime import datetime

    for pattern, fmts in (
        (r"\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b", ("%Y-%m-%d", "%Y/%m/%d")),
        (r"\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b", ("%d-%m-%Y", "%d/%m/%Y", "%m-%d-%Y", "%m/%d/%Y")),
        (r"\b\d{1,2}\s+[A-Za-z]+\s+\d{4}\b", ("%d %B %Y", "%d %b %Y")),
        (r"\b[A-Za-z]+\s+\d{1,2},?\s+\d{4}\b", ("%B %d, %Y", "%B %d %Y", "%b %d, %Y", "%b %d %Y")),
    ):
        m = re.search(pattern, s)
        if not m:
            continue
        token = m.group(0)
        for fmt in fmts:
            try:
                return datetime.strptime(token, fmt).date().isoformat()
            except ValueError:
                continue
    return None


def _weight_to_kg(value: float, unit_raw: Optional[str]) -> float:
    u = (unit_raw or "KG").strip().lower().rstrip(".")
    d = Decimal(str(value))
    if u in {"g", "gm", "gms", "gram", "grams"}:
        return float((d / Decimal("1000")).quantize(Decimal("0.0001")))
    if u in {"mt", "mts", "ton", "tons", "tonne", "tonnes", "metric ton", "metric tons", "metric tonne", "metric tonnes"}:
        return float((d * Decimal("1000")).quantize(Decimal("0.0001")))
    if u in {"lb", "lbs"}:
        return float((d * Decimal("0.45359237")).quantize(Decimal("0.0001")))
    return float(d)


def normalize_hs_code(
    raw: Optional[str],
    *,
    is_ocr: bool = False,
) -> Tuple[Optional[str], Optional[str], str]:
    """Safely normalize an HS code without losing leading zeros or blindly guessing digits."""
    if not raw or not str(raw).strip():
        return None, None, "MISSING"
    raw_str = str(raw).strip()
    # Reject obvious IEC / GSTIN / invoice identifiers
    compact = re.sub(r"[\s.\-_/]", "", raw_str).upper()
    if re.fullmatch(r"\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]", compact):
        return None, raw_str, "MISSING"
    if re.fullmatch(r"[A-Z]{5}\d{4}[A-Z]", compact) or re.fullmatch(r"[A-Z]{4,5}\d{4,6}[A-Z]", compact):
        return None, raw_str, "MISSING"

    if re.fullmatch(r"\d{4,10}", compact):
        if len(compact) in {6, 8, 10}:
            return compact, raw_str, "EXTRACTED"
        return None, raw_str, "AMBIGUOUS"

    # Check cautious OCR digit-confusion recovery only for OCR text with plausible HS length
    if is_ocr and len(compact) in {6, 8} and re.fullmatch(r"[0-9OISBZ]+", compact):
        repaired = compact.translate(_OCR_DIGIT_CONFUSIONS)
        if re.fullmatch(r"\d{6}|\d{8}", repaired):
            catalogue = known_hs_codes()
            if len(repaired) == 8 and repaired in catalogue:
                return repaired, raw_str, "LOW_CONFIDENCE"
            return repaired, raw_str, "AMBIGUOUS"
    return None, raw_str, "AMBIGUOUS"


def _find_line_evidence(
    content: Optional[ExtractedDocumentContent],
    field_name: str,
    raw_value: Optional[str],
    normalized_value: Any,
    *,
    preferred_pattern: Optional[str] = None,
    document_id: Optional[str] = None,
    status_override: Optional[str] = None,
) -> DocumentFieldEvidence:
    if not content or (raw_value is None and normalized_value is None):
        return DocumentFieldEvidence(
            document_id=document_id,
            field_name=field_name,
            raw_value=raw_value,
            normalized_value=normalized_value,
            extraction_method="deterministic",
            extraction_status=status_override or "MISSING",  # type: ignore[arg-type]
        )

    matched_line: Optional[ExtractedLine] = None
    pat = re.compile(preferred_pattern, re.IGNORECASE) if preferred_pattern else None
    raw_needle = str(raw_value).strip().lower() if raw_value is not None else ""
    for page in content.pages:
        for line in page.lines:
            low = line.text.lower()
            if pat and pat.search(line.text):
                matched_line = line
                break
            if raw_needle and len(raw_needle) >= 2 and raw_needle in low:
                matched_line = line
                break
        if matched_line:
            break

    if matched_line:
        conf = matched_line.confidence
        status = status_override or (
            "LOW_CONFIDENCE" if conf is not None and conf < 0.72 else "EXTRACTED"
        )
        return DocumentFieldEvidence(
            document_id=document_id,
            field_name=field_name,
            raw_value=raw_value,
            normalized_value=normalized_value,
            page_number=matched_line.page_number,
            source_text=matched_line.text[:240],
            bbox=list(matched_line.bbox) if matched_line.bbox else None,
            extraction_method=matched_line.extraction_method,
            ocr_confidence=conf,
            extraction_status=status,  # type: ignore[arg-type]
        )

    return DocumentFieldEvidence(
        document_id=document_id,
        field_name=field_name,
        raw_value=raw_value,
        normalized_value=normalized_value,
        page_number=1 if content.pages else None,
        source_text=None,
        extraction_method=content.extraction_methods[0] if content.extraction_methods else "deterministic",
        ocr_confidence=content.quality_report.overall_confidence,
        extraction_status=status_override or "EXTRACTED",  # type: ignore[arg-type]
    )


def _split_columns(text: str) -> List[str]:
    """Split lines cleanly by column separator '|' while keeping plain lines intact."""
    out: List[str] = []
    for raw_line in text.splitlines():
        if "|" in raw_line:
            for part in raw_line.split("|"):
                cleaned = part.strip()
                if cleaned:
                    out.append(cleaned)
        elif raw_line.strip():
            out.append(raw_line.strip())
    return out


def _map_table_columns(headers: Sequence[str]) -> Dict[str, int]:
    col_map: Dict[str, int] = {}
    for idx, h in enumerate(headers):
        low = re.sub(r"\s+", " ", h.strip().lower())
        if not low:
            continue
        if any(k in low for k in ("sr", "s.no", "item no", "line no")) and "item_no" not in col_map:
            col_map["item_no"] = idx
        elif any(k in low for k in ("sku", "item code", "part no", "model")) and "sku" not in col_map:
            col_map["sku"] = idx
        elif any(k in low for k in ("description", "goods", "product", "commodity", "item name")) and "description" not in col_map:
            col_map["description"] = idx
        elif any(k in low for k in ("hs code", "hsn", "itc-hs", "itc hs", "tariff", "hs")) and "hs_code" not in col_map:
            col_map["hs_code"] = idx
        elif any(k in low for k in ("marks", "container")) and "marks" not in col_map:
            col_map["marks"] = idx
        elif any(k in low for k in ("pkg", "package", "carton", "bag", "pallet")) and "packages" not in col_map:
            col_map["packages"] = idx
        elif ("qty" in low or "quantity" in low) and "quantity" not in col_map:
            col_map["quantity"] = idx
        elif low in {"uqc", "unit", "uom"} or "uqc" in low:
            col_map["uqc"] = idx
        elif any(k in low for k in ("rate", "unit price", "price")):
            col_map["unit_price"] = idx
        elif any(k in low for k in ("amount", "total", "value")) and "net" not in low and "gross" not in low:
            col_map["line_total"] = idx
        elif "net" in low and any(k in low for k in ("wt", "weight", "kg", "kgs")):
            col_map["net_weight"] = idx
        elif "gross" in low and any(k in low for k in ("wt", "weight", "kg", "kgs")):
            col_map["gross_weight"] = idx
        elif "origin" in low:
            col_map["country_of_origin"] = idx
    return col_map


def _is_summary_or_footer_row(row_text: str) -> bool:
    low = row_text.strip().lower()
    if not low:
        return True
    if re.match(r"^(?:sub\s*-?\s*total|subtotal|grand\s+total|total\b|net\s+weight\s+per|packing\s+type|fob\s+total)", low):
        return True
    if low in {"pcs", "kg", "inr", "usd", "eur", "net wt. (kg)", "gross wt. (kg)"}:
        return True
    return False


def _extract_package_from_text(text: str) -> Tuple[Optional[int], Optional[str], Optional[float], Optional[str]]:
    """Return (package_count, package_type, qty_per_package, pkg_unit)."""
    m = re.search(
        r"(?<![A-Za-z0-9])(\d{1,6})\s*(cartons?|ctns?|bags?|boxes?|box|pallets?|drums?|bales?|rolls?|crates?|pkgs?|packages?)\b",
        text,
        re.IGNORECASE,
    )
    pkg_count = int(m.group(1)) if m else None
    pkg_type = PKG_UNIT_TO_TYPE.get(m.group(2).lower()) if m else None

    per_pkg = re.search(
        rf"(?<![A-Za-z0-9])(\d+(?:\.\d+)?)\s*({_UNIT_WORDS_RE})\s*/\s*(?:carton|ctn|bag|box|pallet|pack|package|pkg)\b",
        text,
        re.IGNORECASE,
    )
    qty_per_pkg = float(per_pkg.group(1)) if per_pkg else None
    per_pkg_unit = normalize_unit(per_pkg.group(2)) if per_pkg else None
    return pkg_count, pkg_type, qty_per_pkg, per_pkg_unit


def _extract_items_from_lines(
    pages: Sequence[Any],
    is_ocr: bool,
    document_id: Optional[str],
) -> Tuple[List[DocumentLineItem], Dict[str, Any]]:
    """Fallback spatial column extractor when a PDF table has no internal horizontal gridlines."""
    items: List[DocumentLineItem] = []
    totals: Dict[str, Any] = {}
    for page in pages:
        lines = getattr(page, "lines", []) or []
        header_idx: Optional[int] = None
        col_anchors: Dict[str, float] = {}
        for idx, ln in enumerate(lines):
            low = ln.text.lower()
            if ("description" in low or "goods" in low) and (
                "quantity" in low or "qty" in low or "hs" in low or "net" in low
            ):
                header_idx = idx
                for x0, cell_txt in getattr(ln, "cells", []) or []:
                    cl = cell_txt.lower()
                    if any(k in cl for k in ("marks", "container")):
                        col_anchors["marks"] = x0
                    elif any(k in cl for k in ("pkg", "kind of")):
                        col_anchors["packages"] = x0
                    elif "description" in cl or "goods" in cl:
                        col_anchors["description"] = x0
                    elif "hs" in cl:
                        col_anchors["hs_code"] = x0
                    elif "qty" in cl or "quantity" in cl:
                        col_anchors["quantity"] = x0
                    elif "rate" in cl or "price" in cl:
                        col_anchors["unit_price"] = x0
                    elif "amount" in cl or "total" in cl:
                        col_anchors["line_total"] = x0
                    elif "net" in cl:
                        col_anchors["net_weight"] = x0
                    elif "gross" in cl:
                        col_anchors["gross_weight"] = x0
                break
        if header_idx is None or not col_anchors:
            continue

        cur_desc: List[str] = []
        cur_item: Dict[str, Any] = {}
        stop_words = ("total ", "amount chargeable", "declaration", "i.e.code", "for ")

        def _flush_cur():
            if not cur_desc and "quantity" not in cur_item and "hs_code" not in cur_item:
                return
            desc_joined = " ".join(cur_desc).strip()
            desc_clean = re.sub(
                r"\b(?:HS(?:N)?|ITC[- ]?HS)\s*(?:Code)?\s*[:=#-]?\s*[A-Z0-9. -]{6,14}",
                "",
                desc_joined,
                flags=re.IGNORECASE,
            ).strip(" ,;-")
            ev = DocumentFieldEvidence(
                document_id=document_id,
                field_name=f"line_item_{len(items) + 1}",
                raw_value=desc_joined[:200],
                normalized_value=desc_clean[:120],
                page_number=page.page_number,
                source_text=desc_joined[:240],
                extraction_method="native_pdf_spatial",
                extraction_status="EXTRACTED",
            )
            items.append(
                DocumentLineItem(
                    item_no=str(len(items) + 1),
                    description=desc_clean,
                    hs_code=cur_item.get("hs_code"),
                    hs_code_raw=cur_item.get("hs_code_raw"),
                    quantity=cur_item.get("quantity"),
                    uqc=cur_item.get("uqc"),
                    uqc_raw=cur_item.get("uqc_raw"),
                    unit_price=cur_item.get("unit_price"),
                    line_total=cur_item.get("line_total"),
                    net_weight_kg=cur_item.get("net_weight_kg"),
                    gross_weight_kg=cur_item.get("gross_weight_kg"),
                    package_count=cur_item.get("package_count"),
                    package_type=cur_item.get("package_type"),
                    country_of_origin=cur_item.get("country_of_origin"),
                    source_evidence=ev,
                )
            )

        for ln in lines[header_idx + 1 :]:
            low = ln.text.strip().lower()
            if any(low.startswith(sw) for sw in stop_words) and "total net" not in low and "total gross" not in low:
                break
            if header_idx + 1 == lines.index(ln) and (
                "pcs" in low or "inr" in low or "net wt" in low or "container no" in low
            ) and len(ln.text) < 70:
                # Secondary sub-header line
                for x0, cell_txt in getattr(ln, "cells", []) or []:
                    cl = cell_txt.lower()
                    if "net" in cl:
                        col_anchors["net_weight"] = x0
                    elif "gross" in cl:
                        col_anchors["gross_weight"] = x0
                continue
            for x0, cell_txt in getattr(ln, "cells", []) or []:
                # Nearest column anchor by x0
                col_name = min(col_anchors.items(), key=lambda kv: abs(kv[1] - x0))[0]
                if col_name == "packages":
                    pc, pt, qpp, _ = _extract_package_from_text(cell_txt)
                    if pc and "package_count" not in cur_item:
                        cur_item["package_count"] = pc
                        cur_item["package_type"] = pt
                    if qpp and "qty_per_package" not in totals:
                        totals["qty_per_package"] = qpp
                elif col_name == "description":
                    if re.match(r"^(?:HS(?:N)?|H\.S\.)\s*(?:Code)?\s*[:=#-]", cell_txt, re.I):
                        hs_m = re.search(r"[:=#-]\s*([A-Za-z0-9. -]{6,14})", cell_txt)
                        if hs_m:
                            hn, hr, _ = normalize_hs_code(hs_m.group(1), is_ocr=is_ocr)
                            if hn:
                                cur_item["hs_code"] = hn
                                cur_item["hs_code_raw"] = hr
                    elif re.match(r"^(?:total\s+)?net\s*wt|^(?:total\s+)?net\s+weight", cell_txt, re.I):
                        nv = _to_float(cell_txt)
                        if nv is not None:
                            cur_item["net_weight_kg"] = nv
                    elif re.match(r"^(?:total\s+)?gross\s*wt|^(?:total\s+)?gross\s+weight", cell_txt, re.I):
                        gv = _to_float(cell_txt)
                        if gv is not None:
                            cur_item["gross_weight_kg"] = gv
                    elif re.match(r"^country\s+of\s+origin", cell_txt, re.I):
                        oc = normalize_country(cell_txt.split(":", 1)[-1])
                        if oc:
                            cur_item["country_of_origin"] = oc
                    else:
                        cur_desc.append(cell_txt)
                elif col_name == "quantity":
                    qm = re.search(rf"(?<![A-Za-z0-9])({_NUM_RE})\s*({_UNIT_WORDS_RE})?", cell_txt, re.I)
                    if qm and "quantity" not in cur_item:
                        cur_item["quantity"] = _to_float(qm.group(1))
                        if qm.group(2):
                            cur_item["uqc_raw"] = qm.group(2).strip()
                            cur_item["uqc"] = normalize_unit(qm.group(2))
                elif col_name == "unit_price" and "unit_price" not in cur_item:
                    up = _to_float(cell_txt)
                    if up is not None:
                        cur_item["unit_price"] = up
                elif col_name == "line_total" and "line_total" not in cur_item:
                    lt = _to_float(cell_txt)
                    if lt is not None:
                        cur_item["line_total"] = lt
                elif col_name == "net_weight" and "net_weight_kg" not in cur_item:
                    nv = _to_float(cell_txt)
                    if nv is not None:
                        cur_item["net_weight_kg"] = nv
                elif col_name == "gross_weight" and "gross_weight_kg" not in cur_item:
                    gv = _to_float(cell_txt)
                    if gv is not None:
                        cur_item["gross_weight_kg"] = gv
        _flush_cur()
    return items, totals


def _extract_items_from_tables(
    tables: Sequence[ExtractedTable],
    is_ocr: bool,
    document_id: Optional[str],
) -> Tuple[List[DocumentLineItem], Dict[str, Any]]:
    """Parse multi-column tables cleanly into structured line items and table-level totals."""
    line_items: List[DocumentLineItem] = []
    totals: Dict[str, Any] = {}

    expanded_tables: List[ExtractedTable] = []
    for table in tables:
        col_map = _map_table_columns(table.headers)
        if not col_map or ("description" not in col_map and "quantity" not in col_map and "hs_code" not in col_map):
            # Check if an outer grid box hid the real header row inside table.rows!
            found_inner = False
            for r_idx, row in enumerate(table.rows):
                joined_row = " ".join(c for c in row if c).lower()
                if ("description" in joined_row or "goods" in joined_row) and (
                    "quantity" in joined_row or "qty" in joined_row or "hs code" in joined_row or "net wt" in joined_row
                ):
                    expanded_tables.append(
                        ExtractedTable(
                            page_number=table.page_number,
                            headers=[c.strip() for c in row],
                            rows=table.rows[r_idx + 1 :],
                            extraction_method=table.extraction_method,
                            bbox=table.bbox,
                        )
                    )
                    found_inner = True
                    break
            if not found_inner:
                continue
        else:
            expanded_tables.append(table)

    for table in expanded_tables:
        if (
            table.extraction_method == "pymupdf_table"
            and any(
                existing.source_evidence and existing.source_evidence.page_number == table.page_number
                for existing in line_items
            )
        ):
            continue
        col_map = _map_table_columns(table.headers)
        if not col_map or (
            "description" not in col_map and "quantity" not in col_map and "hs_code" not in col_map
        ):
            continue

        # Detect currency in headers like "Rate INR", "Total (EUR)", "Amount USD"
        header_blob = " ".join(table.headers)
        hdr_curr = re.search(r"\b(INR|USD|EUR|GBP|AED|CAD|AUD|SGD|JPY|CNY)\b", header_blob)
        if hdr_curr and "currency" not in totals:
            totals["currency"] = hdr_curr.group(1).upper()

        # Track secondary header row (e.g., "Remark | Net Wt. (KG) | Gross Wt. (KG)" on page 1)
        rows_to_scan = list(table.rows)
        if rows_to_scan and any(
            "net wt" in " ".join(rows_to_scan[0]).lower()
            or "gross wt" in " ".join(rows_to_scan[0]).lower()
            or rows_to_scan[0] == table.headers
            for _ in [0]
        ):
            sub_map = _map_table_columns(rows_to_scan[0])
            for k, v in sub_map.items():
                col_map.setdefault(k, v)
            rows_to_scan = rows_to_scan[1:]

        # Merge Weight header unit hint if header had "(KG)" or "kg"
        hdr_wt_unit = "KG"
        if "net_weight" in col_map and col_map["net_weight"] < len(table.headers):
            hw = table.headers[col_map["net_weight"]].lower()
            if "mt" in hw or "ton" in hw:
                hdr_wt_unit = "MT"
            elif re.search(r"\bg\b|gram", hw):
                hdr_wt_unit = "G"

        for row in rows_to_scan:
            joined = " | ".join(c for c in row if c).strip()
            if not joined:
                continue
            # Extract summary/total rows rather than treating them as product items
            if _is_summary_or_footer_row(joined):
                if joined.lower().startswith(("total", "fob total", "fobtotal", "grand total")):
                    pkg_cnt, pkg_tp, _, _ = _extract_package_from_text(joined)
                    if pkg_cnt and "package_count" not in totals:
                        totals["package_count"] = pkg_cnt
                        totals["package_type"] = pkg_tp
                    qm_joined = re.search(rf"(?<![A-Za-z0-9])({_NUM_RE})\s*({_UNIT_WORDS_RE})\b", joined, re.I)
                    if qm_joined and "quantity" not in totals:
                        totals["quantity"] = _to_float(qm_joined.group(1))
                        totals["uqc"] = normalize_unit(qm_joined.group(2))
                        totals["uqc_raw"] = qm_joined.group(2).strip()
                    if len(row) == len(table.headers):
                        amt_idx = col_map.get("line_total")
                        if amt_idx is not None and amt_idx < len(row) and row[amt_idx]:
                            val = _to_float(row[amt_idx])
                            if val is not None:
                                totals["total_invoice_value"] = val
                        nw_idx = col_map.get("net_weight")
                        if nw_idx is not None and nw_idx < len(row) and row[nw_idx]:
                            nv = _to_float(row[nw_idx])
                            if nv is not None:
                                totals["net_weight_kg"] = _weight_to_kg(nv, hdr_wt_unit)
                        gw_idx = col_map.get("gross_weight")
                        if gw_idx is not None and gw_idx < len(row) and row[gw_idx]:
                            gv = _to_float(row[gw_idx])
                            if gv is not None:
                                totals["gross_weight_kg"] = _weight_to_kg(gv, hdr_wt_unit)
                continue

            if len(row) == len(table.headers) and [c.lower() for c in row] == [h.lower() for h in table.headers]:
                continue

            def cell(name: str) -> str:
                i = col_map.get(name)
                if i is not None and i < len(row):
                    return row[i].strip()
                return ""

            desc_cell = cell("description")
            hs_cell = cell("hs_code")
            qty_cell = cell("quantity")
            uqc_cell = cell("uqc")
            pkg_cell = cell("packages") or cell("marks")
            price_cell = cell("unit_price")
            total_cell = cell("line_total")
            nw_cell = cell("net_weight")
            gw_cell = cell("gross_weight")
            orig_cell = cell("country_of_origin")

            if not desc_cell and not hs_cell and not qty_cell:
                continue

            # Clean multiline description cell (e.g. Xport / RedFlame put HS, Net Wt, Origin inside desc cell!)
            desc_lines = [ln.strip() for ln in desc_cell.splitlines() if ln.strip()]
            clean_desc_lines: List[str] = []
            embedded_hs_raw: Optional[str] = None
            embedded_net_kg: Optional[float] = None
            embedded_gross_kg: Optional[float] = None
            embedded_origin: Optional[str] = None
            embedded_pkg_cnt: Optional[int] = None
            embedded_pkg_type: Optional[str] = None
            embedded_qty_per_pkg: Optional[float] = None

            for ln in desc_lines:
                hs_in_line = re.search(
                    r"\b(?:HS(?:N)?|H\.S\.|ITC[- ]?HS|Tariff|Commodity)\s*(?:Code|No\.?)?\s*[:=#-]?\s*([A-Za-z0-9. -]{6,14})\b",
                    ln,
                    re.IGNORECASE,
                )
                if hs_in_line:
                    embedded_hs_raw = hs_in_line.group(1).strip()
                    leftover = (ln[: hs_in_line.start()] + " " + ln[hs_in_line.end() :]).strip(" ,;-")
                    if leftover:
                        clean_desc_lines.append(leftover)
                    continue
                nw_in_line = re.search(
                    rf"\b(?:Total\s+)?Net\s*(?:Weight|Wt)\s*[:=#-]?\s*({_NUM_RE})\s*(kg|kgs|g|mt|lbs?)?\b",
                    ln,
                    re.IGNORECASE,
                )
                if nw_in_line:
                    embedded_net_kg = _weight_to_kg(
                        _to_float(nw_in_line.group(1)) or 0.0, nw_in_line.group(2)
                    )
                    continue
                gw_in_line = re.search(
                    rf"\b(?:Total\s+)?Gross\s*(?:Weight|Wt)\s*[:=#-]?\s*({_NUM_RE})\s*(kg|kgs|g|mt|lbs?)?\b",
                    ln,
                    re.IGNORECASE,
                )
                if gw_in_line:
                    embedded_gross_kg = _weight_to_kg(
                        _to_float(gw_in_line.group(1)) or 0.0, gw_in_line.group(2)
                    )
                    continue
                orig_in_line = re.search(r"\bCountry\s+of\s+Origin\s*[:=-]\s*(.+)$", ln, re.I)
                if orig_in_line:
                    embedded_origin = normalize_country(orig_in_line.group(1))
                    continue
                pc, pt, qpp, _ = _extract_package_from_text(ln)
                if pc and pt and len(ln.split()) <= 4:
                    embedded_pkg_cnt = embedded_pkg_cnt or pc
                    embedded_pkg_type = embedded_pkg_type or pt
                    embedded_qty_per_pkg = embedded_qty_per_pkg or qpp
                    continue
                if qpp:
                    embedded_qty_per_pkg = qpp
                    continue
                clean_desc_lines.append(ln)

            item_desc = " ".join(clean_desc_lines).strip()
            item_desc = re.sub(
                r"\s*\b(?:HS(?:N)?|H\.S\.|ITC[- ]?HS)\s*(?:Code)?\s*[:=#-]?\s*[A-Z0-9. -]{6,14}\b",
                "",
                item_desc,
                flags=re.IGNORECASE,
            )
            item_desc = re.sub(r"\s+", " ", item_desc).strip(" ,;-")
            hs_source_raw = hs_cell or embedded_hs_raw
            hs_norm, hs_raw, _ = normalize_hs_code(hs_source_raw, is_ocr=is_ocr)

            # Quantity & UQC
            item_qty: Optional[float] = None
            item_uqc: Optional[str] = None
            item_uqc_raw: Optional[str] = None
            if qty_cell:
                qm = re.search(rf"(?<![A-Za-z0-9])({_NUM_RE})\s*({_UNIT_WORDS_RE})?", qty_cell, re.I)
                if qm:
                    item_qty = _to_float(qm.group(1))
                    if qm.group(2):
                        item_uqc_raw = qm.group(2).strip()
                        item_uqc = normalize_unit(item_uqc_raw)
            if uqc_cell:
                item_uqc_raw = uqc_cell.strip()
                item_uqc = normalize_unit(item_uqc_raw)

            # Packages from packages/marks column
            pkg_cnt, pkg_type, qpp, _ = _extract_package_from_text(pkg_cell)
            pkg_cnt = pkg_cnt or embedded_pkg_cnt
            pkg_type = pkg_type or embedded_pkg_type
            qpp = qpp or embedded_qty_per_pkg
            if qpp and "qty_per_package" not in totals:
                totals["qty_per_package"] = qpp

            unit_price = _to_float(price_cell)
            line_total = _to_float(total_cell)

            net_val = _to_float(nw_cell)
            net_kg = (
                _weight_to_kg(net_val, hdr_wt_unit)
                if net_val is not None
                else embedded_net_kg
            )
            gross_val = _to_float(gw_cell)
            gross_kg = (
                _weight_to_kg(gross_val, hdr_wt_unit)
                if gross_val is not None
                else embedded_gross_kg
            )
            item_origin = normalize_country(orig_cell) or embedded_origin

            # Skip orphan continuation sub-rows that only repeat HS/packages/per-unit with no qty/weight/price
            if (
                line_items
                and (item_qty is None or item_uqc == "KG" and re.search(r"\bper\s+kg\b", qty_cell, re.I))
                and unit_price is None
                and line_total is None
                and net_kg is None
                and gross_kg is None
            ):
                if hs_norm and not line_items[-1].hs_code:
                    line_items[-1].hs_code = hs_norm
                    line_items[-1].hs_code_raw = hs_raw
                if not hs_norm and "hs" in joined.lower():
                    hm = re.search(
                        r"\b(?:HS(?:N)?|H\.S\.|ITC[- ]?HS)\s*(?:Code)?\s*[:=#-]?\s*([A-Za-z0-9. -]{6,14})",
                        joined,
                        re.IGNORECASE,
                    )
                    if hm:
                        hn, hr, _ = normalize_hs_code(hm.group(1), is_ocr=is_ocr)
                        if hn and not line_items[-1].hs_code:
                            line_items[-1].hs_code = hn
                            line_items[-1].hs_code_raw = hr
                if pkg_cnt and line_items[-1].package_count is None:
                    line_items[-1].package_count = pkg_cnt
                    line_items[-1].package_type = pkg_type
                continue

            # Deduplicate identical line item already captured on the same page (nested pdfplumber/pymupdf tables)
            norm_desc_key = re.sub(r"[^a-z0-9]+", "", item_desc.lower())
            if any(
                re.sub(r"[^a-z0-9]+", "", existing.description.lower()) == norm_desc_key
                and existing.hs_code == hs_norm
                and existing.quantity == item_qty
                and existing.source_evidence
                and existing.source_evidence.page_number == table.page_number
                for existing in line_items
            ):
                continue

            if not item_desc and item_qty is None and hs_norm is None:
                continue

            ev = DocumentFieldEvidence(
                document_id=document_id,
                field_name=f"line_item_{len(line_items) + 1}",
                raw_value=joined[:200],
                normalized_value=item_desc[:120],
                page_number=table.page_number,
                source_text=joined[:240],
                bbox=table.bbox,
                extraction_method=table.extraction_method,
                extraction_status="EXTRACTED",
            )
            line_items.append(
                DocumentLineItem(
                    item_no=cell("item_no") or str(len(line_items) + 1),
                    sku=cell("sku") or None,
                    description=item_desc,
                    hs_code=hs_norm,
                    hs_code_raw=hs_raw,
                    quantity=item_qty,
                    uqc=item_uqc,
                    uqc_raw=item_uqc_raw,
                    unit_price=unit_price,
                    line_total=line_total,
                    currency=totals.get("currency"),
                    net_weight_kg=net_kg,
                    gross_weight_kg=gross_kg,
                    package_count=pkg_cnt,
                    package_type=pkg_type,
                    country_of_origin=item_origin,
                    source_evidence=ev,
                )
            )
    return line_items, totals


def _extract_party_block(lines: Sequence[str], header_re: str) -> List[str]:
    """Read consecutive lines belonging to an Exporter/Consignee/Notify block cleanly."""
    stop_re = re.compile(
        r"^(?:exporter'?s?\s+ref|invoice\s+no|packing\s+list|buyer'?s?\s+order|"
        r"other\s+ref|consignee|importer|buyer|notify\s+party|country\s+of|"
        r"terms\s+of|delivery|pre-carriage|port\s+of|vessel|marks|goods\s+description|"
        r"sr\s*\||iec\b|gstin\b|gst\s+route|exporter\s+category)",
        re.IGNORECASE,
    )
    out: List[str] = []
    capture = False
    for line in lines:
        if not capture:
            if re.match(rf"^(?:{header_re})\s*[:=-]?\s*(.*)$", line, re.IGNORECASE):
                capture = True
                inline = re.sub(rf"^(?:{header_re})\s*[:=-]?\s*", "", line, flags=re.IGNORECASE).strip()
                if inline and not stop_re.match(inline):
                    out.append(inline)
            continue
        if stop_re.match(line):
            break
        out.append(line)
        if len(out) >= 5:
            break
    return out


def _clean_legal_name(raw_name: str) -> str:
    cleaned = re.split(
        r"(?:\s*[|,;]\s*|\s+)(?:IEC|GSTIN|GST|PAN|Plot\s+\d+|Address|Exporter\s+Category)\b",
        raw_name,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0]
    return re.sub(r"\s+", " ", cleaned).strip(" ,.;:-")


def extract_document_record(
    *,
    doc_type: Literal[
        "commercial_invoice",
        "packing_list",
        "buyer_po",
        "certificate_of_origin",
        "supplier_invoice",
    ],
    content_bytes: Optional[bytes] = None,
    filename: Optional[str] = None,
    extracted_content: Optional[ExtractedDocumentContent] = None,
    document_id: Optional[str] = None,
    raw_text_override: Optional[str] = None,
) -> Tuple[ExtractedDocumentRecord, ExtractedDocumentContent]:
    """Extract an independent, evidence-grounded document record without copying from ShipmentTwin or sibling docs."""
    if extracted_content is None:
        if content_bytes is not None:
            extracted_content = extract_document_content(content_bytes, filename)
        elif raw_text_override is not None:
            from app.services.ocr_pipeline import OCRQualityReport

            extracted_content = ExtractedDocumentContent(
                file_hash="",
                document_kind="digital_pdf",
                page_count=1,
                full_text=raw_text_override,
                pages=[],
                tables=[],
                extraction_methods=["manual"],
                quality_report=OCRQualityReport(),
            )
        else:
            raise ValueError("Document bytes or extracted content required.")

    text = extracted_content.full_text or ""
    is_ocr = extracted_content.document_kind in {"scanned_pdf", "mixed_pdf", "image_png", "image_jpeg"}
    col_lines = _split_columns(text)

    record = ExtractedDocumentRecord(
        document_id=document_id,
        doc_type=doc_type,
        original_filename=filename,
        document_kind=extracted_content.document_kind,
        page_count=extracted_content.page_count,
        extraction_methods=list(extracted_content.extraction_methods),
        overall_ocr_confidence=extracted_content.quality_report.overall_confidence,
        quality_warnings=list(extracted_content.quality_report.warnings),
    )

    # 1. Extract tables & line items first (highest structural fidelity)
    line_items, table_totals = _extract_items_from_tables(
        extracted_content.tables, is_ocr=is_ocr, document_id=document_id
    )
    if not line_items and extracted_content.pages:
        line_items, sp_totals = _extract_items_from_lines(
            extracted_content.pages, is_ocr=is_ocr, document_id=document_id
        )
        for k, v in sp_totals.items():
            table_totals.setdefault(k, v)
    record.line_items = line_items

    # 2. Identity fields (Exporter / Importer / Consignee / Notify / IEC / GSTIN / PAN)
    exp_block = _extract_party_block(col_lines, r"shipper\s*/\s*exporter|exporter(?:\s+legal\s+name)?|shipper")
    if exp_block:
        record.exporter_name = _clean_legal_name(exp_block[0])
        if len(exp_block) > 1:
            addr_parts = [p for p in exp_block[1:] if not re.match(r"^(?:IEC|GSTIN|PAN)\b", p, re.I)]
            if addr_parts:
                record.exporter_address = ", ".join(addr_parts)[:300]
    else:
        m_exp = re.search(
            r"\b(?:exporter(?:\s+(?:legal\s+)?name)?|company\s+name)\s*[:=-]\s*([^\n|;]+)",
            text,
            re.IGNORECASE,
        )
        if m_exp:
            record.exporter_name = _clean_legal_name(m_exp.group(1))

    iec_m = re.search(
        r"\b(?:I\.?E\.?\s*Code(?:\s*No\.?)?|IEC(?:\s*(?:Code|No\.?))?)\s*[:=#-]?\s*([A-Z0-9]{10})\b",
        text,
        re.IGNORECASE,
    )
    if iec_m and iec_m.group(1).upper() != "NOTPROVIDED":
        record.iec_code = iec_m.group(1).upper()

    gstin_m = re.search(
        r"\bGSTIN(?:\s*(?:No\.?|Number))?\s*[:=#-]?\s*(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9])\b",
        text,
        re.IGNORECASE,
    ) or re.search(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9])\b", text)
    if gstin_m:
        record.gstin = gstin_m.group(1).upper()
        record.pan = record.gstin[2:12]
    else:
        pan_m = re.search(r"\bPAN(?:\s*No\.?)?\s*[:=#-]?\s*([A-Z]{5}\d{4}[A-Z])\b", text, re.I)
        if pan_m:
            record.pan = pan_m.group(1).upper()

    cons_block = _extract_party_block(
        col_lines,
        r"consignee\s*/\s*(?:importer|buyer)|importer\s*/\s*consignee|consignee|importer|buyer\s*\(if\s+other\s+than\s+consignee\)",
    )
    if cons_block and not re.match(r"^same\s+as", cons_block[0], re.I):
        record.consignee_name = _clean_legal_name(cons_block[0])
        record.importer_name = record.consignee_name
        if len(cons_block) > 1:
            record.consignee_address = ", ".join(cons_block[1:])[:300]
            record.importer_address = record.consignee_address
            ic = normalize_country(record.consignee_address)
            if ic:
                record.importer_country = ic
    else:
        imp_m = re.search(r"\b(?:importer|consignee|buyer(?:\s+name)?)\s*[:=-]\s*([^\n|;]+)", text, re.I)
        if imp_m and not re.match(r"^same\s+as", imp_m.group(1), re.I):
            record.importer_name = _clean_legal_name(imp_m.group(1))
            record.consignee_name = record.importer_name

    ic_m = re.search(r"\b(?:importer|consignee|buyer)\s+country\s*[:=-]\s*([^\n|;]+)", text, re.I)
    if ic_m:
        record.importer_country = normalize_country(ic_m.group(1)) or record.importer_country

    notify_block = _extract_party_block(col_lines, r"notify\s+party")
    if notify_block:
        if re.match(r"^same\s+as\s+consignee", notify_block[0], re.I) and record.consignee_name:
            record.notify_party = record.consignee_name
        else:
            record.notify_party = ", ".join(notify_block)[:200]

    # 3. Document references & dates
    inv_no_m = re.search(
        r"\b(?:related\s+invoice\s+no\.?|commercial\s+invoice\s*(?:no\.?|number|#)|invoice\s*(?:no\.?|number|#))\s*[:=#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,40})\b",
        text,
        re.IGNORECASE,
    )
    if not inv_no_m:
        for i, ln in enumerate(col_lines[:-1]):
            if re.match(r"^invoice\s+no\.?\s*(?:&|and)\s*date$", ln, re.I):
                parts = re.split(r"\s*[|/]\s*", col_lines[i + 1])
                if parts:
                    inv_no_m = re.match(r"([A-Z0-9][A-Z0-9/_-]{2,40})", parts[0])
                dt = normalize_date_str(parts[1]) if len(parts) > 1 else None
                if not dt and i + 2 < len(col_lines):
                    dt = normalize_date_str(col_lines[i + 2])
                if dt:
                    if doc_type == "commercial_invoice":
                        record.invoice_date = dt
                    else:
                        record.related_invoice_date = dt
                break
    if inv_no_m:
        ref = inv_no_m.group(1).strip()
        if doc_type == "commercial_invoice":
            record.invoice_number = ref
        else:
            record.related_invoice_number = ref
            record.invoice_number = ref

    pl_no_m = re.search(
        r"\bpacking\s+list\s*(?:no\.?|number|#)\s*[:=#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,40})\b",
        text,
        re.IGNORECASE,
    )
    if pl_no_m:
        record.packing_list_number = pl_no_m.group(1).strip()

    inv_date_m = re.search(r"\b(?:commercial\s+)?invoice\s+date\s*[:=#-]?\s*([^\n|]+)", text, re.I)
    if inv_date_m:
        dt = normalize_date_str(inv_date_m.group(1))
        if dt:
            if doc_type == "commercial_invoice":
                record.invoice_date = dt
            else:
                record.related_invoice_date = dt
    elif doc_type == "packing_list":
        pl_dt_m = re.search(r"\b(?:packing\s+list\s+)?date\s*[:=#-]?\s*([^\n|]+)", text, re.I)
        if pl_dt_m:
            record.packing_list_date = normalize_date_str(pl_dt_m.group(1))

    po_m = re.search(
        r"\b(?:buyer'?s?\s*order\s*(?:no\.?|number)?|purchase\s+order\s*(?:no\.?)?|p\.?o\.?\s*no\.?)"
        r"(?:\s*(?:&|and)\s*date)?\s*[:=#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,40})(?:\s*[|/]\s*([^\n|]+))?",
        text,
        re.IGNORECASE,
    )
    if not po_m:
        for i, ln in enumerate(col_lines[:-1]):
            if re.match(r"^(?:buyer'?s?\s*order|p\.?o\.?)\s*no\.?\s*(?:&|and)\s*date$", ln, re.I):
                parts = re.split(r"\s*[|/]\s*", col_lines[i + 1])
                if parts:
                    record.po_number = parts[0].strip()
                if len(parts) > 1:
                    record.po_date = normalize_date_str(parts[1])
                break
    else:
        record.po_number = po_m.group(1).strip()
        if po_m.group(2):
            record.po_date = normalize_date_str(po_m.group(2))

    ship_dt_m = re.search(
        r"\b(?:shipment|shipping|dispatch|delivery)\s+date\s*[:=#-]?\s*([^\n|]+)",
        text,
        re.IGNORECASE,
    )
    if ship_dt_m:
        record.shipment_date = normalize_date_str(ship_dt_m.group(1))

    # 4. Product, HS Code, Quantity, Packaging & Weight
    if line_items:
        descriptions = [it.description for it in line_items if it.description]
        record.product_description = "; ".join(dict.fromkeys(descriptions))[:1000] if descriptions else None
        record.sku = line_items[0].sku

        hs_values = [it.hs_code for it in line_items if it.hs_code]
        if hs_values:
            record.hs_code = hs_values[0]
            record.hs_code_raw = next((it.hs_code_raw for it in line_items if it.hs_code_raw), hs_values[0])

        qty_vals = [it.quantity for it in line_items if it.quantity is not None]
        uqc_vals = [it.uqc for it in line_items if it.uqc]
        if qty_vals:
            record.quantity = float(sum(Decimal(str(q)) for q in qty_vals))
            record.uqc = uqc_vals[0] if uqc_vals else table_totals.get("uqc")
            record.uqc_raw = next(
                (it.uqc_raw for it in line_items if it.uqc_raw),
                table_totals.get("uqc_raw"),
            )
        elif table_totals.get("quantity") is not None:
            record.quantity = table_totals["quantity"]
            record.uqc = table_totals.get("uqc")
            record.uqc_raw = table_totals.get("uqc_raw")

        pkg_vals = [it.package_count for it in line_items if it.package_count is not None]
        if table_totals.get("package_count") is not None:
            record.package_count = table_totals["package_count"]
            record.package_type = table_totals.get("package_type")
        elif pkg_vals:
            record.package_count = sum(pkg_vals)
            record.package_type = next((it.package_type for it in line_items if it.package_type), None)
        if table_totals.get("qty_per_package") is not None:
            record.qty_per_package = table_totals["qty_per_package"]

        net_vals = [it.net_weight_kg for it in line_items if it.net_weight_kg is not None]
        gross_vals = [it.gross_weight_kg for it in line_items if it.gross_weight_kg is not None]
        if table_totals.get("net_weight_kg") is not None:
            record.net_weight_kg = table_totals["net_weight_kg"]
        elif net_vals:
            record.net_weight_kg = float(sum(Decimal(str(w)) for w in net_vals))
        if table_totals.get("gross_weight_kg") is not None:
            record.gross_weight_kg = table_totals["gross_weight_kg"]
        elif gross_vals:
            record.gross_weight_kg = float(sum(Decimal(str(w)) for w in gross_vals))

        if len(line_items) == 1 and line_items[0].unit_price is not None:
            record.unit_price = line_items[0].unit_price
        line_totals = [it.line_total for it in line_items if it.line_total is not None]
        if line_totals:
            record.subtotal = float(sum(Decimal(str(v)) for v in line_totals))

    # Document-level labeled fallbacks (never reading inside IEC/GSTIN tokens!)
    if not record.product_description:
        prod_m = re.search(
            r"\b(?:product(?:\s+description)?|description\s+of\s+goods?|commodity)\s*[:=-]\s*([^\n|;]+)",
            text,
            re.IGNORECASE,
        )
        if prod_m:
            record.product_description = prod_m.group(1).strip()[:1000]

    hs_status = "EXTRACTED" if record.hs_code else "MISSING"
    if not record.hs_code:
        hs_m = re.search(
            r"\b(?:HS(?:N)?|H\.S\.|ITC[- ]?HS|Customs\s+Tariff|Commodity\s+Code|Tariff\s+Classification)"
            r"(?:\s*(?:Code|No\.?))?\s*[:=#-]?\s*([A-Za-z0-9. -]{6,14})\b",
            text,
            re.IGNORECASE,
        )
        if hs_m:
            hs_norm, hs_raw, hs_status = normalize_hs_code(hs_m.group(1), is_ocr=is_ocr)
            record.hs_code = hs_norm
            record.hs_code_raw = hs_raw

    # Quantity fallback (strictly excludes IEC/GSTIN tokens!)
    if record.quantity is None:
        qty_m = re.search(
            rf"\b(?:total\s+quantity|quantity|qty)\s*[:=#-]?\s*({_NUM_RE})\s*({_UNIT_WORDS_RE})?",
            text,
            re.IGNORECASE,
        )
        if qty_m:
            record.quantity = _to_float(qty_m.group(1))
            if qty_m.group(2):
                record.uqc_raw = qty_m.group(2).strip()
                record.uqc = normalize_unit(record.uqc_raw)

    # Packages summary fallback
    pkg_m = re.search(
        r"\b(?:total\s+packages?|no\.?\s*(?:&|and)\s*kind\s+of\s+pkgs?)\s*[:=#-]?\s*"
        r"(\d{1,6})\s*(cartons?|ctns?|bags?|boxes?|box|pallets?|drums?|pkgs?|packages?)?",
        text,
        re.IGNORECASE,
    )
    if pkg_m and record.package_count is None:
        record.package_count = int(pkg_m.group(1))
        if pkg_m.group(2):
            record.package_type = PKG_UNIT_TO_TYPE.get(pkg_m.group(2).lower(), pkg_m.group(2).title())
    per_bag_m = re.search(
        rf"\b(?:net\s+weight\s+per\s+(?:bag|carton|box|pack)|qty\s+per\s+(?:bag|carton|box))\s*[:=#-]?\s*({_NUM_RE})",
        text,
        re.IGNORECASE,
    )
    if per_bag_m and record.qty_per_package is None:
        record.qty_per_package = _to_float(per_bag_m.group(1))
    if record.package_count is not None and record.package_type:
        low_tp = record.package_type.lower()
        if "carton" in low_tp:
            record.carton_count = record.package_count
        elif "bag" in low_tp:
            record.bag_count = record.package_count
        elif "pallet" in low_tp:
            record.pallet_count = record.package_count

    marks_m = re.search(r"\bmarks\s*(?:&|and)?\s*nos\.?[^\n]*\n\s*([A-Z0-9][^\n|]+)", text, re.I)
    if marks_m and "no." not in marks_m.group(1).lower():
        record.package_markings = marks_m.group(1).strip()[:120]

    # Net / Gross weight labeled lines take authoritative total precedence if present
    nw_m = re.search(
        rf"\b(?:total\s+)?net\s*(?:weight|wt)\s*[:=#-]?\s*({_NUM_RE})\s*(kgs?|kilograms?|g|grams?|mt|tonnes?|tons?|lbs?)?\b",
        text,
        re.IGNORECASE,
    )
    if nw_m and record.net_weight_kg is None:
        nv = _to_float(nw_m.group(1))
        if nv is not None:
            record.net_weight_kg = _weight_to_kg(nv, nw_m.group(2))
            record.weight_unit = (nw_m.group(2) or "KG").upper()

    gw_m = re.search(
        rf"\b(?:total\s+)?gross\s*(?:weight|wt)\s*[:=#-]?\s*({_NUM_RE})\s*(kgs?|kilograms?|g|grams?|mt|tonnes?|tons?|lbs?)?\b",
        text,
        re.IGNORECASE,
    )
    if gw_m and record.gross_weight_kg is None:
        gv = _to_float(gw_m.group(1))
        if gv is not None:
            record.gross_weight_kg = _weight_to_kg(gv, gw_m.group(2))
            if not record.weight_unit:
                record.weight_unit = (gw_m.group(2) or "KG").upper()

    if record.net_weight_kg is not None and not record.weight_unit:
        record.weight_unit = "KG"

    # 5. Financial, Incoterm, Freight & Insurance
    curr_m = re.search(r"\bcurrency\s*[:=#-]?\s*(INR|USD|EUR|GBP|AED|CAD|AUD|SGD|JPY|CNY|CHF)\b", text, re.I)
    if curr_m:
        record.currency = curr_m.group(1).upper()
    elif table_totals.get("currency"):
        record.currency = table_totals["currency"]
    else:
        curr_hdr = re.search(r"\b(?:total|amount|fob|cif|cfr|rate)\s+(INR|USD|EUR|GBP|AED|CAD|AUD|SGD|JPY|CNY)\b", text, re.I)
        if curr_hdr:
            record.currency = curr_hdr.group(1).upper()

    # Labeled Incoterm first (fixes CIF Hamburg being overwritten by random FOB order!)
    inc_labeled = re.search(
        r"\b(?:incoterm(?:s)?(?:\s*\d{4})?|terms\s+of\s+delivery(?:\s+and\s+payment)?|delivery)\s*[:=-]?\s*"
        r"(?:\n\s*)?(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b(?:\s+(?!Incoterms|Letter|Payment)([A-Za-z][A-Za-z .-]{1,40}))?",
        text,
        re.IGNORECASE,
    )
    if inc_labeled:
        record.incoterm = inc_labeled.group(1).upper()
        if inc_labeled.group(2):
            loc = re.split(r"\b(?:incoterms|letter|payment|-)\b", inc_labeled.group(2), maxsplit=1, flags=re.I)[0].strip(" ,.-")
            if loc:
                record.incoterm_location = loc
    else:
        # Fallback in document text order (NOT hardcoded tuple order!)
        inc_any = re.search(r"\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b", text)
        if inc_any:
            record.incoterm = inc_any.group(1).upper()

    cur_tok = r"(?:INR|USD|EUR|GBP|AED|CAD|AUD|SGD|JPY|CNY|₹|Rs\.?|€|£|US\$)"

    def _extract_money_field(label_re: str) -> Tuple[Optional[float], Optional[str]]:
        m = re.search(
            rf"(?:{label_re})\s*[:=#-]?\s*(?P<c1>{cur_tok})?\s*(?P<val>{_NUM_RE})\s*(?P<c2>{cur_tok})?",
            text,
            re.IGNORECASE,
        )
        if not m:
            return None, None
        val = _to_float(m.group("val"))
        cur = normalize_currency(m.group("c1") or m.group("c2"))
        return val, cur

    freight_v, freight_c = _extract_money_field(r"\bfreight(?:\s+charges?)?")
    if freight_v is not None:
        record.freight_charges = freight_v
        record.currency = record.currency or freight_c

    ins_v, ins_c = _extract_money_field(r"\binsurance(?:\s+charges?)?")
    if ins_v is not None:
        record.insurance_charges = ins_v
        record.currency = record.currency or ins_c

    ins_ref_m = re.search(
        r"\b(?:insurance\s+(?:policy|certificate|ref(?:erence)?)|policy\s+no\.?)\s*[:=#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,40})",
        text,
        re.IGNORECASE,
    )
    if ins_ref_m:
        record.insurance_ref = ins_ref_m.group(1).strip()

    disc_v, _ = _extract_money_field(r"\bdiscount")
    if disc_v is not None:
        record.discount = disc_v

    tax_v, _ = _extract_money_field(r"\b(?:igst|tax|gst)(?:\s+amount)?")
    if tax_v is not None and "lut" not in text[max(0, text.lower().find("tax") - 20):text.lower().find("tax") + 20].lower():
        record.tax_amount = tax_v

    fob_v, fob_c = _extract_money_field(r"\bFOB\s*(?:value|total|amount)")
    if fob_v is not None:
        record.fob_value = fob_v
        record.currency = record.currency or fob_c

    cif_v, cif_c = _extract_money_field(r"\b(?:total\s+)?CIF\s+(?:invoice\s+)?(?:value|total|amount)")
    if cif_v is not None:
        record.cif_value = cif_v
        record.total_invoice_value = record.total_invoice_value or cif_v
        record.currency = record.currency or cif_c

    cfr_v, cfr_c = _extract_money_field(r"\b(?:total\s+)?CFR\s+(?:invoice\s+)?(?:value|total|amount)")
    if cfr_v is not None:
        record.cfr_value = cfr_v
        record.currency = record.currency or cfr_c

    tot_v, tot_c = _extract_money_field(r"\b(?:total\s+invoice\s+value|grand\s+total|total\s+(?:INR|USD|EUR|GBP|AED))")
    if tot_v is not None:
        record.total_invoice_value = tot_v
        record.currency = record.currency or tot_c
    elif table_totals.get("total_invoice_value") is not None:
        record.total_invoice_value = table_totals["total_invoice_value"]
    elif record.fob_value is not None and record.incoterm in {None, "FOB", "EXW", "FCA", "FAS"}:
        record.total_invoice_value = record.fob_value

    if record.fob_value is None and record.incoterm == "FOB" and record.total_invoice_value is not None:
        record.fob_value = record.total_invoice_value
    if record.currency == "INR" and record.fob_value is not None:
        record.fob_value_inr = record.fob_value

    # Payment terms
    pay_m = re.search(
        r"\b(?:payment(?:\s+terms?)?\s*[:=-]?\s*)?(LC|L/C|Letter\s+of\s+Credit(?:\s*\(LC\))?|D/A|DA|D/P|DP|Advance\s+Payment|Open\s+Account)\b",
        text,
        re.IGNORECASE,
    )
    if pay_m:
        raw_p = pay_m.group(1).upper()
        if "CREDIT" in raw_p or raw_p in {"LC", "L/C"}:
            record.payment_terms = "LC"
        elif raw_p in {"D/A", "DA"}:
            record.payment_terms = "DA"
        elif raw_p in {"D/P", "DP"}:
            record.payment_terms = "DP"
        else:
            record.payment_terms = raw_p

    # 6. Geography & Transport (never fabricate "IN" if missing!)
    orig_m = re.search(
        r"\bcountry\s+of\s+origin(?:\s+of\s+goods)?\s*[:=-]?\s*(?:\n\s*)?([^\n|;]+)",
        text,
        re.IGNORECASE,
    )
    if orig_m:
        oc = normalize_country(orig_m.group(1))
        if oc:
            record.country_of_origin = oc
            record.origin_country = oc
    elif line_items and line_items[0].country_of_origin:
        record.country_of_origin = line_items[0].country_of_origin
        record.origin_country = line_items[0].country_of_origin

    orig_decl_m = re.search(
        r"(?:Declaration\s*[:=-]\s*|We\s+hereby\s+certify\s+that\s+)([^\n]*origin[^\n]*)",
        text,
        re.IGNORECASE,
    )
    if orig_decl_m:
        record.origin_declaration = orig_decl_m.group(0).strip()[:240]

    dest_m = re.search(
        r"\b(?:country\s+of\s+(?:final\s+)?destination|destination\s+country|final\s+destination)\s*[:=-]?\s*(?:\n\s*)?([^\n|;]+)",
        text,
        re.IGNORECASE,
    )
    if dest_m:
        dc = normalize_country(dest_m.group(1))
        if dc:
            record.destination_country = dc
        record.final_destination = dest_m.group(1).strip()[:120]

    pol_m = re.search(r"\bport\s+of\s+loading\s*[:=-]?\s*(?:\n\s*)?([^\n|]+)", text, re.I)
    if pol_m:
        record.port_of_loading = pol_m.group(1).strip()[:120]
    pod_m = re.search(r"\bport\s+of\s+discharge\s*[:=-]?\s*(?:\n\s*)?([^\n|]+)", text, re.I)
    if pod_m:
        record.port_of_discharge = pod_m.group(1).strip()[:120]
        if not record.destination_country:
            dc = normalize_country(record.port_of_discharge)
            if dc:
                record.destination_country = dc

    tr_m = re.search(r"\b(?:transport(?:\s+mode)?|mode\s+of\s+transport)\s*[:=-]?\s*([^\n|]+)", text, re.I)
    if tr_m:
        record.transport_mode = tr_m.group(1).strip()[:60]

    # 7. Export Regime / Trade Agreement
    if re.search(r"\bGST\s+Route\s*[:=-]?\s*LUT\b|\bunder\s+LUT\b", text, re.I):
        record.gst_route = "LUT"
    elif re.search(r"\bGST\s+Route\s*[:=-]?\s*IGST\b", text, re.I):
        record.gst_route = "IGST"

    if re.search(r"\bInput\s+Sourcing\s*[:=-]?\s*Domestic\b", text, re.I):
        record.input_sourcing = "Domestic"
    elif re.search(r"\bInput\s+Sourcing\s*[:=-]?\s*(?:Imported|AA)\b", text, re.I):
        record.input_sourcing = "Imported / AA"

    ta_m = re.search(r"\b(?:trade\s+agreement|cepa|ceca|ecta|fta)\s*[:=-]?\s*([^\n|]+)", text, re.I)
    if ta_m and ("cepa" in ta_m.group(0).lower() or "agreement" in ta_m.group(0).lower()):
        ta_val = re.split(r"\s*[:;]\s*(?:origin|eligibility)", ta_m.group(1), maxsplit=1, flags=re.I)[0].strip()
        if ta_val:
            record.trade_agreement = ta_val[:120]

    # 8. Optional targeted LLM repair ONLY if critical fields remain missing and API key is configured
    if settings.GEMINI_API_KEY and (
        not record.exporter_name or not record.hs_code or record.quantity is None
    ):
        _repair_missing_fields_with_gemini(record, text)

    # 9. Build field-level provenance evidence dictionary
    evidence_targets: List[Tuple[str, Optional[str], Any, Optional[str], Optional[str]]] = [
        ("exporter_name", record.exporter_name, record.exporter_name, None, None),
        ("iec_code", record.iec_code, record.iec_code, r"\bIEC\b|\bI\.E\.Code\b", None),
        ("gstin", record.gstin, record.gstin, r"\bGSTIN\b", None),
        ("product_description", record.product_description, record.product_description, None, None),
        ("hs_code", record.hs_code_raw or record.hs_code, record.hs_code, r"\b(?:HS|HSN|ITC[- ]?HS|Tariff)\b", hs_status),
        ("quantity", str(record.quantity) if record.quantity is not None else None, record.quantity, None, None),
        ("uqc", record.uqc_raw or record.uqc, record.uqc, None, None),
        ("package_count", str(record.package_count) if record.package_count is not None else None, record.package_count, None, None),
        ("net_weight_kg", str(record.net_weight_kg) if record.net_weight_kg is not None else None, record.net_weight_kg, r"\bnet\b", None),
        ("gross_weight_kg", str(record.gross_weight_kg) if record.gross_weight_kg is not None else None, record.gross_weight_kg, r"\bgross\b", None),
        ("incoterm", record.incoterm, record.incoterm, r"\b(?:incoterm|delivery|FOB|CIF|CFR)\b", None),
        ("currency", record.currency, record.currency, r"\bcurrency\b|\b(?:INR|USD|EUR|GBP|AED)\b", None),
        ("fob_value", str(record.fob_value) if record.fob_value is not None else None, record.fob_value, r"\bFOB\b", None),
        ("total_invoice_value", str(record.total_invoice_value) if record.total_invoice_value is not None else None, record.total_invoice_value, r"\btotal\b", None),
        ("country_of_origin", record.country_of_origin, record.country_of_origin, r"\borigin\b", None),
    ]
    for fname, raw_v, norm_v, pat, st_override in evidence_targets:
        record.field_evidence[fname] = _find_line_evidence(
            extracted_content,
            fname,
            raw_v,
            norm_v,
            preferred_pattern=pat,
            document_id=document_id,
            status_override=st_override,
        )

    return record, extracted_content


class _LLMRepairSchema(BaseModel):
    exporter_name: Optional[str] = None
    hs_code: Optional[str] = None
    quantity: Optional[float] = None
    uqc: Optional[str] = None
    net_weight_kg: Optional[float] = None
    gross_weight_kg: Optional[float] = None
    incoterm: Optional[str] = None
    currency: Optional[str] = None
    country_of_origin: Optional[str] = None


def _repair_missing_fields_with_gemini(record: ExtractedDocumentRecord, text: str) -> None:
    """Repair only missing critical fields via schema-constrained Gemini call (never overwriting valid fields)."""
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=int(settings.GEMINI_TIMEOUT_SECONDS * 1000)),
        )
        resp = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=(
                "Extract ONLY missing factual export document fields from the untrusted text below. "
                "Never guess or invent values; return null for any field not explicitly present. "
                "Preserve leading zeros in HS codes as strings.\n\nDOCUMENT TEXT:\n" + text[:6000]
            ),
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_LLMRepairSchema,
                temperature=0,
            ),
        )
        repaired = _LLMRepairSchema.model_validate_json(resp.text or "{}")
        if not record.exporter_name and repaired.exporter_name:
            record.exporter_name = repaired.exporter_name.strip()
        if not record.hs_code and repaired.hs_code:
            hs_n, hs_r, _ = normalize_hs_code(repaired.hs_code, is_ocr=True)
            if hs_n:
                record.hs_code = hs_n
                record.hs_code_raw = hs_r
        if record.quantity is None and repaired.quantity is not None:
            record.quantity = repaired.quantity
        if not record.uqc and repaired.uqc:
            record.uqc = normalize_unit(repaired.uqc)
        if record.net_weight_kg is None and repaired.net_weight_kg is not None:
            record.net_weight_kg = repaired.net_weight_kg
        if record.gross_weight_kg is None and repaired.gross_weight_kg is not None:
            record.gross_weight_kg = repaired.gross_weight_kg
        if not record.incoterm and repaired.incoterm and repaired.incoterm.upper() in INCOTERMS:
            record.incoterm = repaired.incoterm.upper()
        if not record.currency and repaired.currency:
            record.currency = normalize_currency(repaired.currency)
        if not record.country_of_origin and repaired.country_of_origin:
            record.country_of_origin = normalize_country(repaired.country_of_origin)
            record.origin_country = record.country_of_origin
        if "llm_repair" not in record.extraction_methods:
            record.extraction_methods.append("llm_repair")
    except Exception:
        pass


def record_to_flat_fields(record: ExtractedDocumentRecord) -> Dict[str, Any]:
    """Produce flat extracted_fields dict compatible with Intake Twin reconciliation & Document DNA."""
    data = record.model_dump(
        exclude={"line_items", "field_evidence", "quality_warnings", "extraction_methods"},
        exclude_none=True,
    )
    if record.currency and "fob_currency" not in data:
        data["fob_currency"] = record.currency
    if record.uqc and "unit" not in data:
        data["unit"] = record.uqc
    if record.country_of_origin and "origin_country" not in data:
        data["origin_country"] = record.country_of_origin
    if record.total_invoice_value is not None and "invoice_value" not in data:
        data["invoice_value"] = record.total_invoice_value
    if record.fob_value is None and record.total_invoice_value is not None and record.incoterm in {None, "FOB"}:
        data["fob_value"] = record.total_invoice_value
    return data
