"""USA Destination-Country Official PDF Ingestion, HTS Tariff Lookup & RAG Pipeline."""

import hashlib
import json
import pickle
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pymupdf
from scipy.sparse import load_npz, save_npz
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from app.database import get_connection, init_db

USA_DIR = settings.DATA_DIR / "destination_rules" / "USA"
USA_MANIFEST_PATH = USA_DIR / "manifest.json"
USA_INGESTION_STATUS_PATH = USA_DIR / "ingestion_status.json"
USA_TARIFF_INDEX_PATH = USA_DIR / "usa_tariff_index.json"
USA_RAG_DIR = USA_DIR / "rag_index"
USA_CHUNKS_PATH = USA_RAG_DIR / "chunks.json"
USA_EMBEDDINGS_PATH = USA_RAG_DIR / "embeddings.npz"
USA_VECTORIZER_PATH = USA_RAG_DIR / "vectorizer.pkl"

# Lightweight in-memory caches keyed by file mtime to avoid reloading multi-MB JSON/NPZ on every request
_USA_INDEX_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_USA_RAG_CACHE: Dict[str, Tuple[float, List[Dict[str, Any]], Any, Any]] = {}

HTS8_RE = re.compile(r"^(\d{4}\.\d{2}\.\d{2})$")
HTS4_RE = re.compile(r"^(\d{4})(?:\s+\(con\.\))?$")
RATE_TOKEN_RE = re.compile(
    r"^(Free|No\s+change|\d+(?:\.\d+)?%|[\d.]+\s*¢/[A-Za-z0-9.]+(?:\s*\+\s*[\d.]+%)?|See\s+.*|The\s+rate\s+applicable.*)$",
    re.IGNORECASE,
)
UNIT_TOKEN_RE = re.compile(
    r"^(No\.?|kg|g|t|doz\.?|prs\.?|m2|m3|m|cm2|liters?|L|kWh|t\s+on\s+.*|pcs\.?|gross|C|X)\.{0,}$",
    re.IGNORECASE,
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_pdf_pages(pdf_path: Path) -> Tuple[List[Tuple[int, str]], bool, List[str]]:
    """Extract text page-by-page using PyMuPDF, falling back to OCR only when text is insufficient."""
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
            if len(text) < 20:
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
                    ocr_txt = (pytesseract.image_to_string(img, lang="eng") or "").strip()
                    if len(ocr_txt) > len(text):
                        ocr_used = True
                        text = ocr_txt
                except Exception as ocr_exc:
                    if not text:
                        errors.append(f"OCR fallback failed on {pdf_path.name} p.{page_no}: {ocr_exc}")
            if text:
                pages.append((page_no, text))
    except Exception as exc:
        errors.append(f"Extraction error in {pdf_path.name}: {exc}")
    finally:
        doc.close()
    return pages, ocr_used, errors


def _parse_change_record_meta(pages: List[Tuple[int, str]]) -> Dict[str, Any]:
    """Extract revision number and publication/effective date from Change Record PDF."""
    full_text = "\n".join(txt for _, txt in pages)
    rev = "2026 Revision 24"
    m_rev = re.search(r"\((\d{4}\s+Revision\s+\d+)\)", full_text, re.IGNORECASE)
    if m_rev:
        rev = m_rev.group(1)

    eff_date = "2026-12-07"
    m_date = re.search(
        r"(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}",
        full_text,
    )
    if m_date:
        try:
            eff_date = datetime.strptime(m_date.group(0), "%B %d, %Y").date().isoformat()
        except ValueError:
            pass
    return {"revision": rev, "effective_date": eff_date, "pages": len(pages)}


def _parse_hts_tariff_pages(
    pages: List[Tuple[int, str]],
    source_doc: str,
    effective_from: str,
) -> Tuple[Dict[str, List[Dict[str, Any]]], int, int]:
    """Parse 8-digit HTS subheadings, article descriptions, rates, and units from 2026HTSRev24.pdf."""
    by_hs8: Dict[str, List[Dict[str, Any]]] = {}
    total_entries = 0
    incomplete_count = 0
    current_heading = ""
    current_heading_desc = ""

    for page_no, text in pages:
        if "Article Description" not in text or "Heading/" not in text:
            continue
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        i = 0
        while i < len(lines):
            ln = lines[i]
            m_h4 = HTS4_RE.match(ln)
            if m_h4 and not ln.startswith(("19", "20")):
                current_heading = m_h4.group(1)
                if i + 1 < len(lines) and not HTS8_RE.match(lines[i + 1]):
                    cand_hd = lines[i + 1].rstrip(".").strip()
                    if len(cand_hd) > 4 and not RATE_TOKEN_RE.match(cand_hd):
                        current_heading_desc = cand_hd
                i += 1
                continue

            m_h8 = HTS8_RE.match(ln)
            if not m_h8:
                i += 1
                continue

            hts_code = m_h8.group(1)
            hs8 = hts_code.replace(".", "")
            heading = hs8[:4]
            chapter = hs8[:2]

            # Look back 1-4 lines for article description (skipping stat suffix '00' and header words)
            desc_parts: List[str] = []
            for back in range(1, 5):
                if i - back < 0:
                    break
                prev = lines[i - back]
                if (
                    HTS8_RE.match(prev)
                    or HTS4_RE.match(prev)
                    or prev in {"Rates of Duty", "Article Description", "Unit", "of", "Quantity", "Stat.", "Suf-", "fix", "Heading/", "Subheading", "2", "1", "Special", "General"}
                    or UNIT_TOKEN_RE.match(prev.rstrip("."))
                    or prev.startswith("Harmonized Tariff Schedule")
                    or prev.startswith("Annotated for")
                ):
                    break
                if re.fullmatch(r"\d{2}", prev):
                    continue
                cleaned_prev = re.sub(r"\.{2,}$", "", prev).strip()
                if cleaned_prev:
                    desc_parts.insert(0, cleaned_prev)
            desc = " ".join(desc_parts).strip()
            if desc.lower() in {"other", "other:"} and current_heading_desc:
                desc = f"{current_heading_desc} — {desc}"

            # Look ahead up to 10 lines for Col 2, Special, General rate, and Unit
            col2_rate: Optional[str] = None
            special_parts: List[str] = []
            general_rate: Optional[str] = None
            unit: Optional[str] = None
            in_special_paren = False

            j = i + 1
            while j < len(lines) and j < i + 12:
                nxt = lines[j]
                if HTS8_RE.match(nxt) or HTS4_RE.match(nxt) or nxt.startswith("Harmonized Tariff Schedule"):
                    break
                if nxt.startswith("Free (") or in_special_paren:
                    special_parts.append(nxt)
                    in_special_paren = ")" not in nxt
                    j += 1
                    continue
                if set(nxt) <= {"."}:
                    j += 1
                    continue
                if UNIT_TOKEN_RE.match(nxt.rstrip(".")):
                    unit = nxt.rstrip(".").strip()
                    j += 1
                    break
                if RATE_TOKEN_RE.match(nxt):
                    if col2_rate is None and re.match(r"^\d+(?:\.\d+)?%$|^Free$|^No\s+change$", nxt, re.I) and j + 1 < len(lines):
                        # First rate token after HTS8 in PyMuPDF text order is typically Column 2 rate
                        col2_rate = nxt
                    else:
                        general_rate = nxt
                    j += 1
                    continue
                j += 1

            if general_rate is None and col2_rate is not None:
                general_rate = col2_rate
                col2_rate = None

            final_general = general_rate or "UNKNOWN"
            is_incomplete = (final_general == "UNKNOWN") or (not desc)
            if is_incomplete:
                incomplete_count += 1

            entry = {
                "hts_code": hts_code,
                "hs8": hs8,
                "chapter": chapter,
                "heading": heading or current_heading,
                "description": desc,
                "unit": unit or "See HTS",
                "duty_rate": final_general,
                "special_rate": " ".join(special_parts).strip() or None,
                "col2_rate": col2_rate,
                "page_number": page_no,
                "source_document": source_doc,
                "effective_from": effective_from,
                "verification_status": "EXTRACTED_UNVERIFIED",
                "is_incomplete": is_incomplete,
            }
            by_hs8.setdefault(hs8, []).append(entry)
            total_entries += 1
            i = max(i + 1, j)

    return by_hs8, total_entries, incomplete_count


def _chunk_legal_pdf(
    pages: List[Tuple[int, str]],
    doc_name: str,
    effective_date: str,
    chunk_role: str,
) -> List[Dict[str, Any]]:
    """Chunk GRI, Change Record, Notice to Exporters, or General Notes without breaking clauses."""
    chunks: List[Dict[str, Any]] = []
    for page_no, text in pages:
        cleaned = re.sub(r"\n{3,}", "\n\n", text).strip()
        if not cleaned:
            continue
        # Split on General Note / Rule boundaries if page is very long, otherwise keep intact
        parts = [cleaned] if len(cleaned) <= 1800 else [
            cleaned[k:k + 1500] for k in range(0, len(cleaned), 1350)
        ]
        for idx, part in enumerate(parts):
            hs_matches = sorted(set(re.findall(r"\b(\d{4}\.\d{2}(?:\.\d{2})?)\b", part)))
            chap_m = re.search(r"\bchapter\s+(\d{1,2})\b", part, re.IGNORECASE)
            chapter = chap_m.group(1).zfill(2) if chap_m else (hs_matches[0][:2] if hs_matches else "")
            heading = hs_matches[0][:4] if hs_matches else ""
            chunks.append({
                "chunk_id": f"{doc_name}::p{page_no}::{idx}",
                "country": "USA",
                "document_name": doc_name,
                "chunk_role": chunk_role,
                "page_number": page_no,
                "hs_code": hs_matches[0] if hs_matches else None,
                "hs_codes": hs_matches[:10],
                "chapter": chapter,
                "heading": heading,
                "effective_date": effective_date,
                "verification_status": "EXTRACTED_UNVERIFIED",
                "text": part,
            })
    return chunks


def _chunk_hts_tariff_pages(
    pages: List[Tuple[int, str]],
    doc_name: str,
    effective_date: str,
) -> List[Dict[str, Any]]:
    """Chunk 2026HTSRev24.pdf tariff & chapter-note pages (skipping General Notes already indexed separately)."""
    chunks: List[Dict[str, Any]] = []
    for page_no, text in pages:
        # Skip General Notes prefix pages (1..878) because General Notes_2026HTSRev24.pdf is indexed separately
        if page_no <= 878 and "Article Description" not in text:
            continue
        hs_matches = sorted(set(re.findall(r"\b(\d{4}\.\d{2}\.\d{2})\b", text)))
        h4_matches = sorted(set(re.findall(r"\b(\d{4})\b", text[:400])))
        chapter = hs_matches[0][:2] if hs_matches else (h4_matches[0][:2] if h4_matches else "")
        heading = hs_matches[0][:4] if hs_matches else (h4_matches[0] if h4_matches else "")
        chunks.append({
            "chunk_id": f"{doc_name}::p{page_no}",
            "country": "USA",
            "document_name": doc_name,
            "chunk_role": "hts_tariff_schedule",
            "page_number": page_no,
            "hs_code": hs_matches[0] if hs_matches else None,
            "hs_codes": hs_matches[:15],
            "chapter": chapter,
            "heading": heading,
            "effective_date": effective_date,
            "verification_status": "EXTRACTED_UNVERIFIED",
            "text": text[:2400],
        })
    return chunks


def _build_and_save_usa_embeddings(chunks: List[Dict[str, Any]], rag_dir: Path) -> bool:
    if not chunks:
        return False
    rag_dir.mkdir(parents=True, exist_ok=True)
    texts = [c["text"] for c in chunks]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=30000)
    matrix = vectorizer.fit_transform(texts)
    save_npz(rag_dir / "embeddings.npz", matrix)
    with open(rag_dir / "vectorizer.pkl", "wb") as f:
        pickle.dump(vectorizer, f)
    (rag_dir / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
    return True


def _persist_usa_records_to_db(
    by_hs8: Dict[str, List[Dict[str, Any]]],
    sha256: str,
    db_path: Optional[Path] = None,
    force: bool = False,
) -> bool:
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        existing = conn.execute(
            "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'US' AND source_sha256 = ?",
            (sha256,),
        ).fetchone()
        if existing and int(existing["cnt"]) > 0 and not force:
            return False
        if force:
            conn.execute(
                "DELETE FROM destination_tariff_records WHERE destination_country = 'US' AND source_sha256 = ?",
                (sha256,),
            )
        now = _now_iso()
        rows: List[Tuple[Any, ...]] = []
        for hs8, entries in by_hs8.items():
            for e in entries:
                rows.append((
                    "US",
                    hs8,
                    e.get("hts_code", ""),
                    e.get("hts_code", ""),
                    e.get("description", ""),
                    "",
                    e.get("unit", "See HTS"),
                    e.get("duty_rate", "UNKNOWN"),
                    0,
                    1 if e.get("is_incomplete") else 0,
                    int(e.get("page_number", 0)),
                    e.get("source_document", ""),
                    sha256,
                    e.get("effective_from"),
                    None,
                    "EXTRACTED_UNVERIFIED",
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


def ingest_usa_documents(
    docs_dir: Optional[Path] = None,
    output_dir: Optional[Path] = None,
    db_path: Optional[Path] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Ingest all USA HTS/regulatory PDFs, build RAG embeddings, and store structured tariff records."""
    target_dir = docs_dir or USA_DIR
    out_dir = output_dir or USA_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    rag_dir = out_dir / "rag_index"

    pdf_files = sorted(target_dir.glob("*.pdf")) if target_dir.exists() else []
    # Process Change Record first to determine revision effective date
    pdf_files.sort(key=lambda p: (0 if "change record" in p.name.lower() else 1, p.name.lower()))

    status_file = out_dir / "ingestion_status.json"
    index_file = out_dir / "usa_tariff_index.json"
    chunks_file = rag_dir / "chunks.json"
    emb_file = rag_dir / "embeddings.npz"

    if not force and pdf_files and status_file.exists() and index_file.exists() and chunks_file.exists() and emb_file.exists():
        try:
            prev_status = json.loads(status_file.read_text(encoding="utf-8"))
            prev_hashes = {d["filename"]: d["sha256"] for d in prev_status.get("documents", []) if "filename" in d and "sha256" in d}
            curr_hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in pdf_files}
            if prev_hashes == curr_hashes:
                init_db(db_path)
                conn = get_connection(db_path)
                try:
                    cnt = conn.execute(
                        "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'US'"
                    ).fetchone()
                    if cnt and int(cnt["cnt"]) > 0:
                        return {
                            "ingestion_status": prev_status,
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
    all_chunks: List[Dict[str, Any]] = []
    tariff_by_hs8: Dict[str, List[Dict[str, Any]]] = {}
    total_tariff_entries = 0
    incomplete_tariff_entries = 0
    revision_meta: Dict[str, Any] = {"revision": "2026 Revision 24", "effective_date": "2026-12-07"}

    for pdf in pdf_files:
        sha256 = hashlib.sha256(pdf.read_bytes()).hexdigest()
        if sha256 in seen_hashes:
            duplicates.append({"filename": pdf.name, "duplicate_of": seen_hashes[sha256], "sha256": sha256})
            continue
        seen_hashes[sha256] = pdf.name

        pages, ocr_used, pdf_errors = _extract_pdf_pages(pdf)
        errors.extend(pdf_errors)
        lower_name = pdf.name.lower()
        doc_records_extracted = 0
        doc_incomplete = 0
        doc_chunks: List[Dict[str, Any]] = []

        if "change record" in lower_name:
            revision_meta = _parse_change_record_meta(pages)
            doc_chunks = _chunk_legal_pdf(pages, pdf.name, revision_meta["effective_date"], "change_record")
            doc_records_extracted = len(doc_chunks)
        elif "general rules" in lower_name:
            doc_chunks = _chunk_legal_pdf(pages, pdf.name, revision_meta["effective_date"], "general_rules_of_interpretation")
            doc_records_extracted = len(doc_chunks)
        elif "notice to exporters" in lower_name:
            doc_chunks = _chunk_legal_pdf(pages, pdf.name, revision_meta["effective_date"], "notice_to_exporters")
            doc_records_extracted = len(doc_chunks)
        elif "general notes" in lower_name:
            doc_chunks = _chunk_legal_pdf(pages, pdf.name, revision_meta["effective_date"], "general_notes")
            doc_records_extracted = len(doc_chunks)
        else:
            tariff_by_hs8, total_tariff_entries, incomplete_tariff_entries = _parse_hts_tariff_pages(
                pages, pdf.name, revision_meta["effective_date"]
            )
            _persist_usa_records_to_db(tariff_by_hs8, sha256, db_path=db_path, force=force)
            doc_chunks = _chunk_hts_tariff_pages(pages, pdf.name, revision_meta["effective_date"])
            doc_records_extracted = total_tariff_entries
            doc_incomplete = incomplete_tariff_entries

        all_chunks.extend(doc_chunks)
        doc_records.append({
            "filename": pdf.name,
            "sha256": sha256,
            "pages_extracted": len(pages),
            "records_extracted": doc_records_extracted,
            "chunks_indexed": len(doc_chunks),
            "incomplete_records": doc_incomplete,
            "ocr_used": ocr_used,
            "effective_from": revision_meta["effective_date"],
            "verification_status": "EXTRACTED_UNVERIFIED",
            "errors": pdf_errors,
        })

    embeddings_ok = _build_and_save_usa_embeddings(all_chunks, rag_dir)

    ingestion_status = {
        "country": "US",
        "last_ingested_at": _now_iso(),
        "revision": revision_meta["revision"],
        "effective_from": revision_meta["effective_date"],
        "pdfs_discovered": len(pdf_files),
        "pdfs_ingested": len(doc_records),
        "duplicates_skipped": len(duplicates),
        "tariff_entries_extracted": total_tariff_entries,
        "incomplete_tariff_entries": incomplete_tariff_entries,
        "unique_hs8_prefixes": len(tariff_by_hs8),
        "rag_chunks_indexed": len(all_chunks),
        "embeddings_persisted": embeddings_ok,
        "documents": doc_records,
        "errors": errors,
        "verification_status": "EXTRACTED_UNVERIFIED",
    }
    tariff_index = {
        "revision": revision_meta["revision"],
        "effective_from": revision_meta["effective_date"],
        "verification_status": "EXTRACTED_UNVERIFIED",
        "by_hs8": tariff_by_hs8,
    }

    status_file.write_text(json.dumps(ingestion_status, indent=2), encoding="utf-8")
    index_file.write_text(json.dumps(tariff_index, indent=2), encoding="utf-8")

    # Update manifest.json documents metadata without erasing official API sources
    manifest_file = out_dir / "manifest.json"
    if manifest_file.exists():
        try:
            manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception:
            manifest = {"country_name": "United States", "iso_code": "US"}
    else:
        manifest = {"country_name": "United States", "iso_code": "US"}
    manifest["generated_at"] = _now_iso()
    manifest["last_successful_retrieval"] = _now_iso()
    manifest["revision"] = revision_meta["revision"]
    manifest["effective_from"] = revision_meta["effective_date"]
    manifest["verification_status"] = "EXTRACTED_UNVERIFIED"
    manifest["documents"] = doc_records
    manifest_file.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    return {"ingestion_status": ingestion_status, "tariff_index": tariff_index}


def load_usa_tariff_index(output_dir: Optional[Path] = None) -> Dict[str, Any]:
    out_dir = output_dir or USA_DIR
    idx_path = out_dir / "usa_tariff_index.json"
    if idx_path.exists():
        try:
            key = str(idx_path.resolve())
            mtime = idx_path.stat().st_mtime
            cached = _USA_INDEX_CACHE.get(key)
            if cached and cached[0] == mtime:
                return cached[1]
            data = json.loads(idx_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and "by_hs8" in data:
                _USA_INDEX_CACHE[key] = (mtime, data)
                return data
        except Exception:
            pass
    return ingest_usa_documents(output_dir=out_dir)["tariff_index"]


def lookup_usa_tariff(
    indian_hs8: str,
    product_description: str = "",
    output_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Map an 8-digit Indian HS code to US HTS8 entries from 2026HTSRev24.pdf without guessing."""
    idx = load_usa_tariff_index(output_dir=output_dir)
    by_hs8 = idx.get("by_hs8", {})
    clean_hs8 = re.sub(r"\D", "", indian_hs8 or "")[:8]

    candidates: List[Dict[str, Any]] = list(by_hs8.get(clean_hs8, []))
    if not candidates and len(clean_hs8) >= 6:
        hs6 = clean_hs8[:6]
        for k, vals in by_hs8.items():
            if k.startswith(hs6):
                candidates.extend(vals)

    if not candidates:
        return {
            "matched": False,
            "ambiguous": False,
            "revision": idx.get("revision"),
            "effective_from": idx.get("effective_from"),
            "candidates": [],
        }

    desc_tokens = {
        t for t in re.findall(r"[a-z]{3,}", (product_description or "").lower())
        if t not in {"and", "for", "with", "the", "other", "pcs", "from"}
    }
    filtered = candidates
    if len(candidates) > 1 and desc_tokens:
        scored: List[Tuple[int, Dict[str, Any]]] = []
        for c in candidates:
            c_tokens = set(re.findall(r"[a-z]{3,}", str(c.get("description", "")).lower()))
            overlap = sum(1 for qt in desc_tokens if any(qt in ct or ct in qt for ct in c_tokens))
            scored.append((overlap, c))
        mx = max(s[0] for s in scored)
        if mx > 0:
            filtered = [s[1] for s in scored if s[0] == mx]

    distinct_hs8 = {c.get("hs8") for c in filtered if c.get("hs8")}
    return {
        "matched": True,
        "ambiguous": len(distinct_hs8) > 1,
        "revision": idx.get("revision"),
        "effective_from": idx.get("effective_from"),
        "candidates": filtered[:10],
    }


def retrieve_usa_rag_clauses(
    indian_hs8: str,
    product_description: str = "",
    origin_country: str = "IN",
    top_k: int = 6,
    output_dir: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    """Retrieve traceable regulatory & tariff clauses from USA RAG index using hybrid metadata + TF-IDF."""
    out_dir = output_dir or USA_DIR
    rag_dir = out_dir / "rag_index"
    chunks_path = rag_dir / "chunks.json"
    emb_path = rag_dir / "embeddings.npz"
    vec_path = rag_dir / "vectorizer.pkl"

    if not (chunks_path.exists() and emb_path.exists() and vec_path.exists()):
        ingest_usa_documents(output_dir=out_dir)

    if not chunks_path.exists():
        return []

    cache_key = str(chunks_path.resolve())
    mtime = chunks_path.stat().st_mtime
    cached_rag = _USA_RAG_CACHE.get(cache_key)
    if cached_rag and cached_rag[0] == mtime:
        chunks, matrix, vectorizer = cached_rag[1], cached_rag[2], cached_rag[3]
    else:
        chunks = json.loads(chunks_path.read_text(encoding="utf-8"))
        matrix = load_npz(emb_path)
        with open(vec_path, "rb") as f:
            vectorizer = pickle.load(f)
        _USA_RAG_CACHE[cache_key] = (mtime, chunks, matrix, vectorizer)

    clean_hs8 = re.sub(r"\D", "", indian_hs8 or "")[:8]
    hs4 = clean_hs8[:4]
    chap = clean_hs8[:2]
    hs_dotted = f"{clean_hs8[:4]}.{clean_hs8[4:6]}" if len(clean_hs8) >= 6 else hs4

    query = f"{hs_dotted} {clean_hs8} chapter {chap} {product_description} origin {origin_country} duty tariff".strip()
    q_vec = vectorizer.transform([query])
    sims = cosine_similarity(q_vec, matrix).ravel()

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for idx_i, ch in enumerate(chunks):
        score = float(sims[idx_i])
        if hs_dotted and hs_dotted in (ch.get("text") or ""):
            score += 0.65
        elif ch.get("chapter") == chap:
            score += 0.25
        if ch.get("chunk_role") in ("general_rules_of_interpretation", "change_record"):
            score += 0.08
        if score > 0.05:
            scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    results: List[Dict[str, Any]] = []
    seen_ids = set()
    for sc, ch in scored[: top_k * 2]:
        cid = ch["chunk_id"]
        if cid in seen_ids:
            continue
        seen_ids.add(cid)
        raw_txt = ch.get("text") or ""
        if hs_dotted and hs_dotted in raw_txt:
            pos = raw_txt.find(hs_dotted)
            start = max(0, pos - 120)
            excerpt = raw_txt[start : start + 450].strip()
        else:
            excerpt = raw_txt[:450].strip()
        results.append({
            "chunk_id": cid,
            "score": round(sc, 4),
            "document_name": ch["document_name"],
            "chunk_role": ch.get("chunk_role"),
            "page_number": ch["page_number"],
            "hs_code": ch.get("hs_code"),
            "chapter": ch.get("chapter"),
            "effective_date": ch.get("effective_date"),
            "verification_status": ch.get("verification_status", "EXTRACTED_UNVERIFIED"),
            "clause_excerpt": excerpt,
        })
        if len(results) >= top_k:
            break
    return results


def query_usa_tariff_records(
    hs_code: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    init_db(db_path)
    conn = get_connection(db_path)
    try:
        cnt = conn.execute(
            "SELECT COUNT(*) AS cnt FROM destination_tariff_records WHERE destination_country = 'US'"
        ).fetchone()
        if not cnt or int(cnt["cnt"]) == 0:
            conn.close()
            ingest_usa_documents(db_path=db_path)
            conn = get_connection(db_path)

        clean_hs = re.sub(r"\D", "", hs_code or "")[:8]
        if clean_hs:
            rows = conn.execute(
                """
                SELECT id, destination_country, hs8, dest_tariff_code, dest_tariff_formatted,
                       description, unit, duty_rate, prohibited, is_incomplete, page_number,
                       source_document, source_sha256, effective_from, effective_to, verification_status
                FROM destination_tariff_records
                WHERE destination_country = 'US' AND hs8 LIKE ?
                ORDER BY dest_tariff_code
                LIMIT ?
                """,
                (f"{clean_hs}%", limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, destination_country, hs8, dest_tariff_code, dest_tariff_formatted,
                       description, unit, duty_rate, prohibited, is_incomplete, page_number,
                       source_document, source_sha256, effective_from, effective_to, verification_status
                FROM destination_tariff_records
                WHERE destination_country = 'US'
                ORDER BY hs8, dest_tariff_code
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()
