"""UAE Destination-Country Official PDF Ingestion & GCC Tariff Lookup."""

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pymupdf

from app.config import settings
from app.database import get_connection, init_db

UAE_DIR = settings.DATA_DIR / "destination_rules" / "UAE"
UAE_DOCS_DIR = UAE_DIR / "documents"
UAE_MANIFEST_PATH = UAE_DIR / "manifest.json"
UAE_INGESTION_STATUS_PATH = UAE_DIR / "ingestion_status.json"
UAE_TARIFF_INDEX_PATH = UAE_DIR / "uae_tariff_index.json"

OFFICIAL_UAE_SOURCES: List[Dict[str, str]] = [
    {
        "source_name": "Abu Dhabi Customs",
        "url": "https://www.adcustoms.gov.ae/en/Policies-and-Regulations/Customs-Duties-and-Tariff-Guide",
        "issuing_authority": "General Administration of Customs – Abu Dhabi",
        "source_type": "official_portal_html",
        "retrieval_status": "portal_reference_html_only",
    },
    {
        "source_name": "UAE Federal ICP",
        "url": "https://icp.gov.ae/en/central-customs-tariff-system/",
        "issuing_authority": "Federal Authority for Identity, Citizenship, Customs & Port Security (ICP)",
        "source_type": "official_portal_html",
        "retrieval_status": "portal_reference_html_only",
    },
    {
        "source_name": "UAE Official Tariff Annex",
        "url": "https://uaelegislation.gov.ae/en/legislations/2705/regulations",
        "issuing_authority": "UAE Cabinet / UAE Legislation Portal",
        "source_type": "official_legislation_html",
        "retrieval_status": "local_official_pdf_ingested",
    },
]

GCC_HS12_RE = re.compile(r"^(\d{2}\s\d{2}\s\d{2}\s\d{2}\s\d{2}\s\d{2})\b")
RATE_LINE_RE = re.compile(r"^(\d+(?:\.\d+)?%|PROHIBITED|SPECIAL|FREE)$", re.IGNORECASE)
INLINE_RATE_RE = re.compile(r"(\d+(?:\.\d+)?%|PROHIBITED|SPECIAL|FREE)\s*$", re.IGNORECASE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_pdf_pages_with_ocr(pdf_path: Path) -> Tuple[List[Tuple[int, str]], bool, List[str]]:
    pages: List[Tuple[int, str]] = []
    ocr_used = False
    errors: List[str] = []
    try:
        doc = pymupdf.open(str(pdf_path))
    except Exception as exc:
        return [], False, [f"Failed to open {pdf_path.name}: {exc}"]

    try:
        for page_no, page in enumerate(doc, start=1):
            text = (page.get_text("text") or "").strip()
            if not text:
                try:
                    import io
                    import shutil
                    from PIL import Image  # type: ignore
                    import pytesseract  # type: ignore

                    if not shutil.which("tesseract"):
                        win_default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
                        if win_default.exists():
                            pytesseract.pytesseract.tesseract_cmd = str(win_default)
                    pix = page.get_pixmap(dpi=200)
                    img = Image.open(io.BytesIO(pix.tobytes("png")))
                    try:
                        ocr_txt = (pytesseract.image_to_string(img, lang="ara+eng") or "").strip()
                    except Exception:
                        ocr_txt = (pytesseract.image_to_string(img, lang="eng") or "").strip()
                    if ocr_txt:
                        ocr_used = True
                        text = ocr_txt
                except Exception as ocr_exc:
                    errors.append(f"OCR error on {pdf_path.name} page {page_no}: {ocr_exc}")
            if text:
                pages.append((page_no, text))
    except Exception as exc:
        errors.append(f"Extraction error in {pdf_path.name}: {exc}")
    finally:
        doc.close()
    return pages, ocr_used, errors


def _parse_cabinet_resolution(pages: List[Tuple[int, str]]) -> Dict[str, Any]:
    full_text = "\n".join(txt for _, txt in pages)
    effective_from = "2025-01-01" if "01 january 2025" in full_text.lower() or "01\njanuary 2025" in full_text.lower() else None
    if not effective_from:
        m_eff = re.search(r"enter into force as of\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})", re.sub(r"\s+", " ", full_text), re.IGNORECASE)
        if m_eff:
            try:
                effective_from = datetime.strptime(m_eff.group(1), "%d %B %Y").date().isoformat()
            except ValueError:
                effective_from = None
    pub_date = None
    m_pub = re.search(r"Corresponding to:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})", re.sub(r"\s+", " ", full_text), re.IGNORECASE)
    if m_pub:
        try:
            pub_date = datetime.strptime(m_pub.group(1), "%d %B %Y").date().isoformat()
        except ValueError:
            pub_date = None

    return {
        "resolution_no": "Cabinet Resolution No. (119) of 2024",
        "publication_date": pub_date or "2024-10-22",
        "effective_from": effective_from or "2025-01-01",
        "repeals": "Cabinet Resolution No. (17) of 2022",
        "pages": len(pages),
    }


def _parse_gcc_tariff_pages(
    pages: List[Tuple[int, str]],
    source_doc: str,
    verification_status: str = "EXTRACTED_UNVERIFIED",
    effective_from: Optional[str] = None,
    effective_to: Optional[str] = None,
) -> Tuple[Dict[str, List[Dict[str, Any]]], int, int]:
    """Parse 12-digit GCC tariff lines, descriptions, units, duty rates, and prohibitions."""
    by_hs8: Dict[str, List[Dict[str, Any]]] = {}
    total_entries = 0
    prohibited_count = 0

    for page_no, text in pages:
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        i = 0
        while i < len(lines):
            m = GCC_HS12_RE.match(lines[i])
            if not m:
                i += 1
                continue

            gcc_hs12_spaced = m.group(1)
            gcc_hs12 = gcc_hs12_spaced.replace(" ", "")
            hs8 = gcc_hs12[:8]
            rest_same_line = lines[i][m.end():].strip()

            block_lines: List[str] = [rest_same_line] if rest_same_line else []
            j = i + 1
            duty_rate: Optional[str] = None
            unit: Optional[str] = None
            prohibited = False

            while j < len(lines) and j < i + 14:
                ln = lines[j]
                if GCC_HS12_RE.match(ln):
                    break
                if "prohibited" in ln.lower() or "ممنوع" in ln:
                    prohibited = True
                    duty_rate = "PROHIBITED"
                    j += 1
                    break
                if RATE_LINE_RE.match(ln):
                    duty_rate = ln.upper()
                    j += 1
                    break
                if "VALUE" in ln or "القيمة" in ln:
                    unit = "VALUE"
                    m_inline = INLINE_RATE_RE.search(ln)
                    if m_inline:
                        duty_rate = m_inline.group(1).upper()
                        if duty_rate == "PROHIBITED":
                            prohibited = True
                        j += 1
                        break
                elif ln.upper() in {"KG", "KGM", "LITER", "LITRE", "UNIT", "NO", "PCS", "M2"}:
                    unit = ln.upper()
                else:
                    m_inline = INLINE_RATE_RE.search(ln)
                    if m_inline and any(u in ln.upper() for u in ("KG", "KGM", "LITER", "LITRE", "UNIT", "NO", "PCS", "M2")):
                        duty_rate = m_inline.group(1).upper()
                        if duty_rate == "PROHIBITED":
                            prohibited = True
                        j += 1
                        break
                    block_lines.append(ln)
                j += 1

            # Separate Arabic and English descriptions while preserving original Arabic text
            raw_block = " ".join(block_lines)
            arabic_chunks = re.findall(r"[\u0600-\u06FF0-9\s،؛؟\-:()]+", raw_block)
            arabic_parts = [
                re.sub(r"\s+", " ", ch).strip()
                for ch in arabic_chunks
                if re.search(r"[\u0600-\u06FF]", ch)
            ]
            arabic_desc = " ".join(arabic_parts).strip()

            eng_raw = re.sub(r"[\u0600-\u06FF،؛؟]+", " ", raw_block)
            eng_cleaned = re.sub(r"\b(HEADING\s*NO|H\.S\s*CODE|DESCRIPTION|UNIT|DUTY\s*RATE)\b", " ", eng_raw, flags=re.IGNORECASE)
            desc = re.sub(r"\s+", " ", eng_cleaned).strip(" -:")
            if not desc and arabic_desc:
                common_ar = {
                    "غيرها": "Other",
                    "- غيرها": "Other",
                    "- - غيرها": "Other",
                    "أجزاء": "Parts",
                }
                desc = common_ar.get(arabic_desc.strip(), "[Arabic text preserved — English translation needed]")

            final_rate = duty_rate or "UNKNOWN"
            is_incomplete = (final_rate == "UNKNOWN") or (not desc and not arabic_desc)

            entry = {
                "gcc_hs12": gcc_hs12,
                "gcc_hs12_formatted": gcc_hs12_spaced,
                "hs8": hs8,
                "description": desc,
                "arabic_description": arabic_desc,
                "unit": unit or "VALUE",
                "duty_rate": final_rate,
                "prohibited": prohibited,
                "is_incomplete": is_incomplete,
                "page_number": page_no,
                "source_document": source_doc,
                "effective_from": effective_from,
                "effective_to": effective_to,
                "verification_status": verification_status,
            }
            by_hs8.setdefault(hs8, []).append(entry)
            total_entries += 1
            if prohibited:
                prohibited_count += 1
            i = max(j, i + 1)

    return by_hs8, total_entries, prohibited_count


def _persist_uae_records_to_db(
    by_hs8: Dict[str, List[Dict[str, Any]]],
    sha256: str,
    db_path: Optional[Path] = None,
    force: bool = False,
) -> bool:
    """Store extracted UAE tariff entries in SQLite without duplicate ingestion."""
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        existing = conn.execute(
            "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'AE' AND source_sha256 = ?",
            (sha256,),
        ).fetchone()
        if existing and int(existing["cnt"]) > 0 and not force:
            return False

        if force:
            conn.execute(
                "DELETE FROM destination_tariff_records WHERE destination_country = 'AE' AND source_sha256 = ?",
                (sha256,),
            )

        now = _now_iso()
        rows: List[Tuple[Any, ...]] = []
        for hs8, entries in by_hs8.items():
            for e in entries:
                rows.append((
                    "AE",
                    hs8,
                    e.get("gcc_hs12", ""),
                    e.get("gcc_hs12_formatted", ""),
                    e.get("description", ""),
                    e.get("arabic_description", ""),
                    e.get("unit", "VALUE"),
                    e.get("duty_rate", "UNKNOWN"),
                    1 if e.get("prohibited") else 0,
                    1 if e.get("is_incomplete") else 0,
                    int(e.get("page_number", 0)),
                    e.get("source_document", ""),
                    sha256,
                    e.get("effective_from"),
                    e.get("effective_to"),
                    e.get("verification_status", "EXTRACTED_UNVERIFIED"),
                    now,
                ))
        if rows:
            conn.executemany(
                """
                INSERT INTO destination_tariff_records (
                    destination_country, hs8, dest_tariff_code, dest_tariff_formatted,
                    description, arabic_description, unit, duty_rate, prohibited, is_incomplete, page_number,
                    source_document, source_sha256, effective_from, effective_to,
                    verification_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                rows,
            )
        conn.commit()
        return True
    finally:
        conn.close()


def ingest_uae_documents(
    docs_dir: Optional[Path] = None,
    output_dir: Optional[Path] = None,
    db_path: Optional[Path] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Ingest UAE PDFs into manifest.json, ingestion_status.json, uae_tariff_index.json, and SQLite."""
    target_docs_dir = docs_dir or UAE_DOCS_DIR
    target_out_dir = output_dir or UAE_DIR
    target_out_dir.mkdir(parents=True, exist_ok=True)

    pdf_files = sorted(target_docs_dir.glob("*.pdf")) if target_docs_dir.exists() else []
    # Process cabinet resolution first so effective_from metadata is available for tariff books
    pdf_files.sort(key=lambda p: (0 if ("119" in p.name or "resolution" in p.name.lower()) else 1, p.name.lower()))

    # Fast path: when force=False, skip re-parsing 2,000+ PDF pages if hashes & SQLite records are already up to date
    manifest_file = target_out_dir / "manifest.json"
    status_file = target_out_dir / "ingestion_status.json"
    index_file = target_out_dir / "uae_tariff_index.json"
    if not force and pdf_files and manifest_file.exists() and status_file.exists() and index_file.exists():
        try:
            existing_manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
            existing_hashes = {
                d.get("filename"): d.get("sha256")
                for d in existing_manifest.get("documents", [])
                if d.get("filename") and d.get("sha256")
            }
            current_hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in pdf_files}
            if existing_hashes == current_hashes:
                init_db(db_path)
                conn = get_connection(db_path)
                try:
                    cnt_row = conn.execute(
                        "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'AE'"
                    ).fetchone()
                    if cnt_row and int(cnt_row["cnt"]) > 0:
                        return {
                            "manifest": existing_manifest,
                            "ingestion_status": json.loads(status_file.read_text(encoding="utf-8")),
                            "tariff_index": json.loads(index_file.read_text(encoding="utf-8")),
                        }
                finally:
                    conn.close()
        except Exception:
            pass

    seen_hashes: Dict[str, str] = {}
    duplicates: List[Dict[str, str]] = []
    doc_records: List[Dict[str, Any]] = []
    errors: List[str] = []

    resolution_meta: Dict[str, Any] = {
        "resolution_no": "Cabinet Resolution No. (119) of 2024",
        "effective_from": "2025-01-01",
        "publication_date": "2024-10-22",
    }
    tariff_by_hs8: Dict[str, List[Dict[str, Any]]] = {}
    superseded_2022_by_hs8: Dict[str, List[Dict[str, Any]]] = {}
    total_entries_2024 = 0
    total_entries_2022 = 0
    prohibited_count = 0

    for pdf in pdf_files:
        sha256 = hashlib.sha256(pdf.read_bytes()).hexdigest()
        if sha256 in seen_hashes:
            duplicates.append({"filename": pdf.name, "duplicate_of": seen_hashes[sha256], "sha256": sha256})
            continue
        seen_hashes[sha256] = pdf.name

        pages, ocr_used, pdf_errors = _extract_pdf_pages_with_ocr(pdf)
        errors.extend(pdf_errors)

        lower_name = pdf.name.lower()
        is_resolution = "119" in lower_name or "resolution" in lower_name
        is_2022 = "2022" in lower_name

        records_for_doc = 0
        doc_eff_from: Optional[str] = resolution_meta.get("effective_from")
        doc_eff_to: Optional[str] = None
        doc_pub_date: Optional[str] = resolution_meta.get("publication_date")
        doc_ver_status = "EXTRACTED_UNVERIFIED"
        role = "gcc_tariff_annex"

        if is_resolution and pages:
            role = "cabinet_resolution"
            resolution_meta = _parse_cabinet_resolution(pages)
            doc_eff_from = resolution_meta.get("effective_from")
            doc_pub_date = resolution_meta.get("publication_date")
            records_for_doc = 1
        elif is_2022 and pages:
            role = "gcc_tariff_book_2022"
            doc_eff_from = "2022-01-01"
            doc_eff_to = "2024-12-31"
            doc_pub_date = "2022-01-01"
            doc_ver_status = "SUPERSEDED"
            parsed_2022, cnt_2022, prohib_2022 = _parse_gcc_tariff_pages(
                pages,
                pdf.name,
                verification_status="SUPERSEDED",
                effective_from=doc_eff_from,
                effective_to=doc_eff_to,
            )
            superseded_2022_by_hs8 = parsed_2022
            total_entries_2022 = cnt_2022
            records_for_doc = cnt_2022
            prohibited_count += prohib_2022
            _persist_uae_records_to_db(parsed_2022, sha256, db_path=db_path, force=force)
        elif pages:
            role = "gcc_tariff_annex"
            doc_eff_from = resolution_meta.get("effective_from") or "2025-01-01"
            doc_eff_to = None
            doc_ver_status = "EXTRACTED_UNVERIFIED"
            parsed_2024, cnt_2024, prohib_2024 = _parse_gcc_tariff_pages(
                pages,
                pdf.name,
                verification_status="EXTRACTED_UNVERIFIED",
                effective_from=doc_eff_from,
                effective_to=None,
            )
            tariff_by_hs8 = parsed_2024
            total_entries_2024 = cnt_2024
            records_for_doc = cnt_2024
            prohibited_count += prohib_2024
            _persist_uae_records_to_db(parsed_2024, sha256, db_path=db_path, force=force)

        doc_records.append(
            {
                "filename": pdf.name,
                "relative_path": f"documents/{pdf.name}",
                "role": role,
                "sha256": sha256,
                "pages_extracted": len(pages),
                "records_extracted": records_for_doc,
                "incomplete_records": (
                    sum(1 for entries in parsed_2022.values() for e in entries if e.get("is_incomplete"))
                    if is_2022 and pages
                    else (
                        sum(1 for entries in parsed_2024.values() for e in entries if e.get("is_incomplete"))
                        if (not is_resolution) and pages
                        else 0
                    )
                ),
                "ocr_used": ocr_used,
                "issuing_authority": "UAE Cabinet / Federal Authority for Identity, Citizenship, Customs & Port Security (ICP)",
                "source_url": "https://uaelegislation.gov.ae/en/legislations/2705/regulations",
                "effective_from": doc_eff_from,
                "effective_to": doc_eff_to,
                "publication_date": doc_pub_date,
                "verification_status": doc_ver_status,
                "errors": pdf_errors,
            }
        )

    total_entries = total_entries_2024 + total_entries_2022
    incomplete_total = sum(int(d.get("incomplete_records") or 0) for d in doc_records)
    manifest = {
        "country": "AE",
        "country_name": "United Arab Emirates",
        "generated_at": _now_iso(),
        "legal_verification_status": "EXTRACTED_UNVERIFIED",
        "official_sources": OFFICIAL_UAE_SOURCES,
        "resolution": resolution_meta,
        "documents": doc_records,
        "duplicates_skipped": duplicates,
    }
    ingestion_status = {
        "country": "AE",
        "last_ingested_at": _now_iso(),
        "pdfs_discovered": len(pdf_files),
        "pdfs_ingested": len(doc_records),
        "duplicates_skipped": len(duplicates),
        "tariff_entries_extracted": total_entries,
        "current_annex_entries": total_entries_2024,
        "superseded_2022_entries": total_entries_2022,
        "incomplete_records": incomplete_total,
        "unique_hs8_prefixes": len(tariff_by_hs8),
        "prohibited_entries_extracted": prohibited_count,
        "errors": errors,
        "verification_status": "EXTRACTED_UNVERIFIED",
    }
    tariff_index = {
        "resolution": resolution_meta,
        "verification_status": "EXTRACTED_UNVERIFIED",
        "by_hs8": tariff_by_hs8,
        "by_hs8_2022": superseded_2022_by_hs8,
    }

    (target_out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (target_out_dir / "ingestion_status.json").write_text(json.dumps(ingestion_status, indent=2), encoding="utf-8")
    (target_out_dir / "uae_tariff_index.json").write_text(json.dumps(tariff_index, indent=2), encoding="utf-8")
    return {"manifest": manifest, "ingestion_status": ingestion_status, "tariff_index": tariff_index}


def load_uae_tariff_index(output_dir: Optional[Path] = None) -> Dict[str, Any]:
    target_out_dir = output_dir or UAE_DIR
    idx_path = target_out_dir / "uae_tariff_index.json"
    if idx_path.exists():
        try:
            data = json.loads(idx_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and "by_hs8" in data:
                return data
        except Exception:
            pass
    return ingest_uae_documents(output_dir=target_out_dir)["tariff_index"]


def query_uae_tariff_records(
    hs_code: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    """Query structured UAE tariff records from SQLite (auto-ingesting if table is empty)."""
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        cnt_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'AE'"
        ).fetchone()
        if not cnt_row or int(cnt_row["cnt"]) == 0:
            conn.close()
            ingest_uae_documents(db_path=db_path)
            conn = get_connection(db_path)

        clean_hs = re.sub(r"\D", "", hs_code or "")[:8]
        if clean_hs:
            rows = conn.execute(
                """
                SELECT id, destination_country, hs8, dest_tariff_code, dest_tariff_formatted,
                       description, arabic_description, unit, duty_rate, prohibited, is_incomplete, page_number,
                       source_document, source_sha256, effective_from, effective_to, verification_status
                FROM destination_tariff_records
                WHERE destination_country = 'AE' AND hs8 LIKE ?
                ORDER BY CASE WHEN verification_status = 'SUPERSEDED' THEN 1 ELSE 0 END, dest_tariff_code
                LIMIT ?
                """,
                (f"{clean_hs}%", limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, destination_country, hs8, dest_tariff_code, dest_tariff_formatted,
                       description, arabic_description, unit, duty_rate, prohibited, is_incomplete, page_number,
                       source_document, source_sha256, effective_from, effective_to, verification_status
                FROM destination_tariff_records
                WHERE destination_country = 'AE'
                ORDER BY CASE WHEN verification_status = 'SUPERSEDED' THEN 1 ELSE 0 END, hs8, dest_tariff_code
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def lookup_uae_tariff(
    indian_hs8: str,
    product_description: str = "",
    output_dir: Optional[Path] = None,
    shipment_date: Optional[str] = None,
) -> Dict[str, Any]:
    """Map an 8-digit Indian HS code to UAE 12-digit GCC tariff entries without guessing."""
    idx = load_uae_tariff_index(output_dir=output_dir)
    use_2022 = bool(shipment_date and shipment_date[:10] < "2025-01-01" and idx.get("by_hs8_2022"))
    by_hs8 = idx.get("by_hs8_2022", {}) if use_2022 else idx.get("by_hs8", {})
    clean_hs8 = re.sub(r"\D", "", indian_hs8 or "")[:8]
    candidates: List[Dict[str, Any]] = list(by_hs8.get(clean_hs8, []))

    # Fallback to HS6 prefix if exact HS8 has no direct line
    if not candidates and len(clean_hs8) >= 6:
        hs6 = clean_hs8[:6]
        for k, vals in by_hs8.items():
            if k.startswith(hs6):
                candidates.extend(vals)

    if not candidates:
        return {
            "matched": False,
            "ambiguous": False,
            "resolution": idx.get("resolution", {}),
            "candidates": [],
        }

    # Narrow by product description tokens if multiple 12-digit GCC lines exist
    desc_tokens = {
        t for t in re.findall(r"[a-z]{3,}", (product_description or "").lower())
        if t not in {"and", "for", "with", "the", "other", "stainless", "steel"}
    }
    filtered = candidates
    if len(candidates) > 1 and desc_tokens:
        scored: List[Tuple[int, Dict[str, Any]]] = []
        for c in candidates:
            c_tokens = set(re.findall(r"[a-z]{3,}", str(c.get("description", "")).lower()))
            # Handle singular/plural stem overlap (e.g. sinks -> sink / washsinks)
            overlap = sum(
                1 for qt in desc_tokens
                if any(qt in ct or ct in qt for ct in c_tokens)
            )
            scored.append((overlap, c))
        max_ov = max(s[0] for s in scored)
        if max_ov > 0:
            filtered = [s[1] for s in scored if s[0] == max_ov]

    ambiguous = len(filtered) > 1
    return {
        "matched": True,
        "ambiguous": ambiguous,
        "resolution": idx.get("resolution", {}),
        "candidates": filtered[:10],
    }
