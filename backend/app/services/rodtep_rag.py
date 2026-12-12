"""RoDTEP RAG pipeline: PyMuPDF + OCR extraction, classification, persistent embeddings, and hybrid retrieval."""

import hashlib
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pymupdf
from rank_bm25 import BM25Okapi
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings

RODTEP_DATA_DIR = settings.DATA_DIR / "rodtep"
RODTEP_PDF_DIRS = [RODTEP_DATA_DIR / "pdf", RODTEP_DATA_DIR / "pdfs"]
RODTEP_PDF_DIR = RODTEP_DATA_DIR / "pdf"
RODTEP_INDEX_DIR = RODTEP_DATA_DIR / "index"
RODTEP_INDEX_PATH = RODTEP_INDEX_DIR / "chunks.json"
RODTEP_MANIFEST_PATH = RODTEP_INDEX_DIR / "manifest.json"
RODTEP_EMBEDDINGS_PATH = RODTEP_INDEX_DIR / "embeddings.npz"
RODTEP_OCR_CACHE_PATH = RODTEP_DATA_DIR / "ocr_cache.json"


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]+", (text or "").lower())


def _ocr_page_pixmap(page: pymupdf.Page) -> str:
    """OCR fallback for scanned PDF pages using pytesseract + Tesseract-OCR."""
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
        return pytesseract.image_to_string(img) or ""
    except Exception:
        return ""


def _load_ocr_cache() -> Dict[str, Dict[str, str]]:
    if RODTEP_OCR_CACHE_PATH.exists():
        try:
            return json.loads(RODTEP_OCR_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def extract_pdf_pages(pdf_path: Path) -> Tuple[List[Tuple[int, str]], bool]:
    """Extract (1-based page_number, text) from a PDF using PyMuPDF with OCR & OCR-cache fallback."""
    pages: List[Tuple[int, str]] = []
    ocr_used = False
    file_hash = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
    ocr_cache = _load_ocr_cache().get(file_hash, {})
    doc = pymupdf.open(str(pdf_path))
    try:
        for idx, page in enumerate(doc, start=1):
            text = (page.get_text("text") or "").strip()
            if not text:
                ocr_text = _ocr_page_pixmap(page).strip() or ocr_cache.get(str(idx), "").strip()
                if ocr_text:
                    ocr_used = True
                    text = ocr_text
            if text:
                pages.append((idx, text))
    finally:
        doc.close()
    return pages, ocr_used


def classify_document(text: str, filename: str, rel_path: str = "") -> str:
    """Classify a document based on its actual contents, never assuming from filename alone."""
    lower = (text or "").lower()
    rel_lower = (rel_path or filename).lower()
    if "reference_summary" in rel_lower:
        if "schedule gap notice" in lower or "current schedule gap" in lower:
            return "schedule_gap_notice"
        if "reference cover sheet" in lower or "not the icegate advisory itself" in lower:
            return "source_link_only"
        return "reference_summary"
    if (
        "schedule gap notice" in lower
        or "current schedule gap" in lower
        or "were not obtained as downloadable official pdfs" in lower
    ):
        return "schedule_gap_notice"
    if (
        "reference cover sheet" in lower
        or "not the icegate advisory itself" in lower
    ):
        return "source_link_only"
    if (
        "reference transcription" in lower
        or "reference summary" in lower
        or "reference material only" in lower
        or "not the signed gazette pdf" in lower
        or "not a replacement for the official gazette pdf" in lower
        or "not the complete ftp chapter" in lower
    ):
        return "reference_summary"
    if (
        "gazette of india" in lower
        or "directorate general of foreign trade" in lower
        or "central board of indirect taxes" in lower
        or "appendix 4r - rodtep schedule" in lower
        or "appendix 4re - rodtep schedule" in lower
        or "changes in tariff items under rodtep schedule" in lower
        or "chapter 4" in lower and "duty exemption" in lower
    ):
        return "official_primary"
    return "reference_summary"


def _detect_document_metadata(text: str, filename: str) -> Dict[str, Any]:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    title = lines[0] if lines else filename
    lower = text.lower()

    # Notification / Reference ID
    notif_match = re.search(
        r"(?:Notification|Public Notice|Circular)\s*(?:No[.:]?)?\s*([0-9]+/[0-9]{4}(?:-[0-9]{2,4})?)",
        text,
        re.IGNORECASE,
    )
    fn_notif_match = re.search(r"([0-9]+_[0-9]{4}-[0-9]{2})", filename)
    if notif_match:
        notification_no = notif_match.group(1)
    elif fn_notif_match:
        notification_no = fn_notif_match.group(1).replace("_", "/")
    elif "ftp" in lower and "chapter 4" in lower:
        notification_no = "FTP 2023 Chapter 4"
    elif "icegate" in lower and "escrip" in lower:
        notification_no = "ICEGATE eScrip v0.10"
    elif "gap" in lower and "appendix 4r" in lower:
        notification_no = "Appendix 4R/4RE Gap Notice"
    else:
        notification_no = filename

    # Issuing authority (check specific body/title before generic footer mention of DGFT)
    if "icegate" in lower:
        authority = "CBIC / ICEGATE"
    elif "foreign trade policy" in lower or "dgft" in lower:
        authority = "DGFT / Ministry of Commerce & Industry"
    else:
        authority = "Unverified / Development Reference"

    # Dates (supports e.g. '30 September 2026', '1 May 2026', 'May 30, 2024', '2026-09-30')
    date_matches = re.findall(
        r"\b(?:\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}|"
        r"(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|"
        r"\d{2}[./-]\d{2}[./-]\d{4}|\d{4}-\d{2}-\d{2})\b",
        text,
        re.IGNORECASE,
    )
    pub_date = date_matches[0] if len(date_matches) >= 1 else ""
    eff_match = re.search(
        r"effective\s+(?:from\s+)?(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})",
        text,
        re.IGNORECASE,
    )
    eff_date = eff_match.group(1) if eff_match else pub_date

    # Extract URLs cleanly across line wraps (e.g. '...03_C\nhapter04...' or '...-.pd\nf')
    joined_for_urls = re.sub(
        r"(https?://[^\s]*?(?:[/%_=-]|\.pd))\n([a-z0-9%._~:/?#\[\]@!$&'()*+,;=-]+)",
        r"\1\2",
        text,
    )
    urls = re.findall(r"https?://[^\s<>\"']+", joined_for_urls)
    source_url = urls[0].rstrip(".,)") if urls else ""

    # Appendix detection
    has_4r = "appendix 4r" in lower
    has_4re = "appendix 4re" in lower
    if has_4r and has_4re:
        appendix = "Appendix 4R / 4RE"
    elif has_4re:
        appendix = "Appendix 4RE"
    elif has_4r:
        appendix = "Appendix 4R"
    else:
        appendix = "General"

    source_type = classify_document(text, filename)
    verification_status = "verified" if source_type == "official_primary" else "unverified"

    return {
        "document_title": title,
        "issuing_authority": authority,
        "notification_no": notification_no,
        "publication_date": pub_date,
        "effective_date": eff_date,
        "source_url": source_url,
        "all_urls": [u.rstrip(".,)") for u in urls],
        "appendix": appendix,
        "source_type": source_type,
        "verification_status": verification_status,
    }


def split_into_clause_chunks(
    text: str,
    document_name: str,
    page_number: int,
    source_url: Optional[str] = None,
    verification_status: Optional[str] = None,
    doc_meta: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Split page text into meaningful clause/paragraph chunks preserving full metadata."""
    meta = doc_meta or _detect_document_metadata(text, document_name)
    resolved_url = source_url if source_url is not None else meta.get("source_url", "")
    resolved_status = verification_status or meta.get("verification_status", "unverified")

    # Split on heading/clause labels (e.g. 'Core provision:', 'Rates and caps:', 'Clause 2.1:') or blank lines
    raw_blocks = re.split(
        r"\n\s*\n|(?=\n(?:Core provision|Rates and caps|Other conditions|Changes|Rates|Relevant paragraphs|"
        r"Operational note|Purpose|What these schedules contain|Where to obtain|Current extension context|"
        r"Official [A-Za-z ]+|PIB release|DGFT-hosted PDF|PDF copy located|Clause|Para|Section|Appendix|\d+\.)\s*:?)",
        text,
    )
    chunks: List[Dict[str, Any]] = []

    for idx, block in enumerate(raw_blocks, start=1):
        cleaned = re.sub(r"\s+", " ", block).strip()
        if len(cleaned) < 25:
            continue
        heading_match = re.match(
            r"^([A-Za-z][A-Za-z0-9 /.-]{2,40}):\s+",
            cleaned,
        )
        clause_match = re.match(
            r"^((?:Clause|Para|Section|Appendix)\s+[A-Za-z0-9.-]+|\d+(?:\.\d+)*)",
            cleaned,
            re.IGNORECASE,
        )
        if heading_match:
            clause_label = heading_match.group(1).strip()
        elif clause_match:
            clause_label = clause_match.group(1).strip()
        else:
            clause_label = f"Paragraph {idx}"

        chunks.append(
            {
                "document_name": document_name,
                "document_title": meta.get("document_title", document_name),
                "issuing_authority": meta.get("issuing_authority", ""),
                "notification_no": meta.get("notification_no", document_name),
                "source_url": resolved_url,
                "page_number": page_number,
                "clause_or_section": clause_label,
                "publication_date": meta.get("publication_date", ""),
                "effective_date": meta.get("effective_date", ""),
                "appendix": meta.get("appendix", "General"),
                "source_type": meta.get("source_type", "reference_summary"),
                "verification_status": resolved_status,
                "text": cleaned,
            }
        )
    return chunks


def _discover_pdf_files(pdf_dir: Optional[Path] = None) -> List[Path]:
    if pdf_dir is not None:
        return sorted(pdf_dir.rglob("*.pdf")) if pdf_dir.exists() else []
    found: List[Path] = []
    seen_paths = set()
    for d in RODTEP_PDF_DIRS:
        if d.exists():
            for p in sorted(d.rglob("*.pdf")):
                resolved = str(p.resolve())
                if resolved not in seen_paths:
                    seen_paths.add(resolved)
                    found.append(p)
    return found


def _build_and_save_embeddings(chunks: List[Dict[str, Any]], index_dir: Path) -> bool:
    """Generate TF-IDF vector embeddings for chunks and persist them to disk."""
    if not chunks:
        return False
    texts = [c.get("text", "") for c in chunks]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
    matrix = vectorizer.fit_transform(texts).toarray().astype(np.float32)
    vocab = {k: int(v) for k, v in vectorizer.vocabulary_.items()}
    idf = vectorizer.idf_.astype(np.float32)
    index_dir.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        index_dir / "embeddings.npz",
        embeddings=matrix,
        idf=idf,
        vocab_json=np.array(json.dumps(vocab)),
    )
    return True


def ingest_rodtep_pdfs(
    pdf_dir: Optional[Path] = None,
    index_path: Optional[Path] = None,
    source_urls: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Recursively extract, deduplicate by SHA-256, classify, chunk, embed, and persist RoDTEP PDFs."""
    target_index = index_path or RODTEP_INDEX_PATH
    target_dir = target_index.parent
    target_dir.mkdir(parents=True, exist_ok=True)

    pdf_files = _discover_pdf_files(pdf_dir)
    all_chunks: List[Dict[str, Any]] = []
    manifest: List[Dict[str, Any]] = []
    duplicates: List[Dict[str, str]] = []
    seen_hashes: Dict[str, str] = {}
    source_urls = source_urls or {}

    for pdf_file in pdf_files:
        sha256 = hashlib.sha256(pdf_file.read_bytes()).hexdigest()
        if sha256 in seen_hashes:
            duplicates.append(
                {
                    "filename": pdf_file.name,
                    "duplicate_of": seen_hashes[sha256],
                    "sha256": sha256,
                }
            )
            continue
        seen_hashes[sha256] = pdf_file.name

        pages, ocr_used = extract_pdf_pages(pdf_file)
        # For massive 100+ page base tariff tables, consolidated_schedule.json handles tariff lookup;
        # index first 2 header pages in RAG to keep vector index fast and lightweight.
        rag_pages = pages[:2] if len(pages) > 50 else pages
        full_text = "\n\n".join(txt for _, txt in rag_pages)
        doc_meta = _detect_document_metadata(full_text, pdf_file.name)
        doc_meta["source_type"] = classify_document(full_text, pdf_file.name, str(pdf_file))
        doc_meta["verification_status"] = (
            "verified" if doc_meta["source_type"] == "official_primary" else "unverified"
        )
        override_url = source_urls.get(pdf_file.name)

        file_chunks = 0
        for page_num, page_text in rag_pages:
            page_chunks = split_into_clause_chunks(
                text=page_text,
                document_name=pdf_file.name,
                page_number=page_num,
                source_url=override_url,
                doc_meta=doc_meta,
            )
            all_chunks.extend(page_chunks)
            file_chunks += len(page_chunks)

        manifest.append(
            {
                "filename": pdf_file.name,
                "path": str(pdf_file),
                "sha256": sha256,
                "pages_extracted": len(pages),
                "chars_extracted": len(full_text),
                "ocr_used": ocr_used,
                "scanned_ocr_pending": len(full_text) == 0,
                "chunks_generated": file_chunks,
                "document_title": doc_meta["document_title"],
                "issuing_authority": doc_meta["issuing_authority"],
                "notification_no": doc_meta["notification_no"],
                "publication_date": doc_meta["publication_date"],
                "effective_date": doc_meta["effective_date"],
                "source_url": override_url or doc_meta["source_url"],
                "appendix": doc_meta["appendix"],
                "source_type": doc_meta["source_type"],
                "verification_status": doc_meta["verification_status"],
            }
        )

    target_index.write_text(json.dumps(all_chunks, indent=2), encoding="utf-8")
    (target_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (target_dir / "duplicates.json").write_text(json.dumps(duplicates, indent=2), encoding="utf-8")
    embeddings_ok = _build_and_save_embeddings(all_chunks, target_dir)

    return {
        "pdfs_discovered": len(pdf_files),
        "pdfs_indexed": len(manifest),
        "duplicates_skipped": len(duplicates),
        "duplicates": duplicates,
        "chunks_indexed": len(all_chunks),
        "embeddings_persisted": embeddings_ok,
        "index_path": str(target_index),
        "manifest": manifest,
    }


def load_indexed_chunks(
    pdf_dir: Optional[Path] = None,
    index_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    target_index = index_path or RODTEP_INDEX_PATH
    discovered = _discover_pdf_files(pdf_dir)

    if target_index.exists():
        try:
            data = json.loads(target_index.read_text(encoding="utf-8"))
            manifest_path = target_index.parent / "manifest.json"
            dup_path = target_index.parent / "duplicates.json"
            manifest_count = len(json.loads(manifest_path.read_text(encoding="utf-8"))) if manifest_path.exists() else 0
            dup_count = len(json.loads(dup_path.read_text(encoding="utf-8"))) if dup_path.exists() else 0
            if isinstance(data, list) and data and (manifest_count + dup_count) == len(discovered):
                return data
        except Exception:
            pass

    if discovered:
        ingest_rodtep_pdfs(pdf_dir=pdf_dir, index_path=target_index)
        if target_index.exists():
            return json.loads(target_index.read_text(encoding="utf-8"))
    return []


def get_document_status_report(
    pdf_dir: Optional[Path] = None,
    index_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Dynamic missing-document & ingestion status report."""
    target_index = index_path or RODTEP_INDEX_PATH
    manifest_path = target_index.parent / "manifest.json"
    embeddings_path = target_index.parent / "embeddings.npz"

    chunks = load_indexed_chunks(pdf_dir=pdf_dir, index_path=target_index)
    manifest: List[Dict[str, Any]] = []
    if manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            manifest = []

    duplicates: List[Dict[str, str]] = []
    dup_path = target_index.parent / "duplicates.json"
    if dup_path.exists():
        try:
            duplicates = json.loads(dup_path.read_text(encoding="utf-8"))
        except Exception:
            duplicates = []

    official_docs = [m for m in manifest if m.get("source_type") == "official_primary"]
    has_official_4r = any("appendix+4r+" in m.get("filename", "").lower() for m in official_docs)
    has_official_4re = any("appendix+4re+" in m.get("filename", "").lower() for m in official_docs)
    has_notif_41 = any("41_notification" in m.get("filename", "").lower() or "41/2026-27" in m.get("notification_no", "") for m in official_docs)
    has_notif_15 = any("nend4" in m.get("filename", "").lower() or "15/2026-27" in m.get("notification_no", "") for m in official_docs)
    scanned_pending = [m["filename"] for m in manifest if m.get("scanned_ocr_pending")]

    missing_official_items: List[Dict[str, str]] = []
    if not has_official_4r:
        missing_official_items.append(
            {
                "title": "Official DGFT Appendix 4R Schedule (DTA exports)",
                "url": "https://www.dgft.gov.in/",
            }
        )
    if not has_official_4re:
        missing_official_items.append(
            {
                "title": "Official DGFT Appendix 4RE Schedule (AA/EOU/SEZ exports)",
                "url": "https://www.dgft.gov.in/",
            }
        )
    if not has_notif_41:
        missing_official_items.append(
            {
                "title": "Signed Gazette PDF for DGFT Notification No. 41/2026-27 (30 Sep 2026 extension)",
                "url": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2318052",
            }
        )
    if not has_notif_15:
        missing_official_items.append(
            {
                "title": "Signed Gazette PDF for DGFT Notification No. 15/2026-27",
                "url": "https://egazette.gov.in/WriteReadData/2026/272726.pdf",
            }
        )

    missing_official = [f"{item['title']} — {item['url']}" for item in missing_official_items]

    return {
        "files_detected": len(manifest) + len(duplicates),
        "files_indexed": len(manifest),
        "duplicates_skipped": len(duplicates),
        "duplicates": duplicates,
        "scanned_ocr_pending": scanned_pending,
        "chunks_indexed": len(chunks),
        "embeddings_persisted": embeddings_path.exists(),
        "legal_verification_status": "verified" if (has_official_4r and has_official_4re) else "unverified",
        "appendix_4r_missing": not has_official_4r,
        "appendix_4re_missing": not has_official_4re,
        "documents": manifest,
        "missing_official_documents": missing_official,
        "pending_official_documents": missing_official_items,
    }


def _matches_topic(chunk: Dict[str, Any], topic: Optional[str]) -> bool:
    if not topic or topic.lower() in ("all", "any"):
        return True
    t = topic.lower().strip()
    haystack = (
        f"{chunk.get('document_name', '')} {chunk.get('document_title', '')} "
        f"{chunk.get('notification_no', '')} {chunk.get('appendix', '')} {chunk.get('text', '')[:300]}"
    ).lower()
    if t == "rodtep":
        return "rodtep" in haystack or "appendix 4r" in haystack or "4re" in haystack
    if t in ("ftp", "ftp_rules", "ftp rules"):
        return "ftp" in haystack or "foreign trade policy" in haystack or "chapter 4" in haystack or "4.54" in haystack or "4.59" in haystack
    if t in ("dgft", "dgft_notifications", "dgft notifications"):
        return "notification" in haystack or "nend4" in haystack or "dgft" in haystack
    if t == "icegate":
        return "icegate" in haystack or "escrip" in haystack or "e-scrip" in haystack
    return True


def _matches_filters(
    chunk: Dict[str, Any],
    filter_notification: Optional[str] = None,
    filter_appendix: Optional[str] = None,
    filter_source_type: Optional[str] = None,
    filter_date: Optional[str] = None,
    filter_topic: Optional[str] = None,
) -> bool:
    if not _matches_topic(chunk, filter_topic):
        return False
    if filter_notification and filter_notification.lower() not in chunk.get("notification_no", "").lower():
        return False
    if filter_appendix and filter_appendix.lower() not in chunk.get("appendix", "").lower():
        return False
    if filter_source_type and filter_source_type.lower() != chunk.get("source_type", "").lower():
        return False
    if filter_date and filter_date not in f"{chunk.get('publication_date', '')} {chunk.get('effective_date', '')}":
        return False
    return True


def retrieve_rodtep_clauses(
    query: str,
    hs_code: str = "",
    schedule: str = "",
    top_k: int = 5,
    chunks: Optional[List[Dict[str, Any]]] = None,
    pdf_dir: Optional[Path] = None,
    index_path: Optional[Path] = None,
    filter_notification: Optional[str] = None,
    filter_appendix: Optional[str] = None,
    filter_source_type: Optional[str] = None,
    filter_date: Optional[str] = None,
    filter_topic: Optional[str] = None,
) -> Dict[str, Any]:
    """Hybrid BM25 + semantic retrieval with metadata & topic filtering, deduplication, and HS8 priority."""
    corpus_chunks = chunks if chunks is not None else load_indexed_chunks(pdf_dir=pdf_dir, index_path=index_path)
    status_report = (
        get_document_status_report(pdf_dir=pdf_dir, index_path=index_path)
        if chunks is None
        else {"missing_official_documents": [], "documents": []}
    )

    filtered_chunks = [
        c for c in corpus_chunks
        if _matches_filters(
            c,
            filter_notification=filter_notification,
            filter_appendix=filter_appendix,
            filter_source_type=filter_source_type,
            filter_date=filter_date,
            filter_topic=filter_topic,
        )
    ]

    if not filtered_chunks:
        return {
            "clauses": [],
            "missing_documents": status_report.get("missing_official_documents", []),
            "document_status": status_report,
        }

    search_query = f"{hs_code} {schedule} {query}".strip()
    texts = [c.get("text", "") for c in filtered_chunks]
    tokenized_corpus = [_tokenize(t) for t in texts]
    bm25 = BM25Okapi(tokenized_corpus)
    bm25_scores = bm25.get_scores(_tokenize(search_query))
    max_bm25 = max(bm25_scores) if len(bm25_scores) and max(bm25_scores) > 0 else 1.0

    vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
    try:
        tfidf_matrix = vectorizer.fit_transform(texts)
        query_vec = vectorizer.transform([search_query])
        sem_scores = cosine_similarity(query_vec, tfidf_matrix).flatten()
    except ValueError:
        sem_scores = [0.0] * len(texts)

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for idx, chunk in enumerate(filtered_chunks):
        norm_bm25 = max(0.0, float(bm25_scores[idx]) / float(max_bm25)) if max_bm25 > 0 else 0.0
        sem = max(0.0, float(sem_scores[idx]))
        combined = 0.55 * norm_bm25 + 0.45 * sem
        if hs_code and hs_code in chunk.get("text", ""):
            combined += 0.50
        if schedule and schedule.lower() in chunk.get("text", "").lower():
            combined += 0.15
        if chunk.get("source_type") == "official_primary":
            combined += 0.15
        if combined > 0.01 or (filter_notification or filter_source_type or filter_appendix):
            scored.append((combined, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)

    seen_keys = set()
    results: List[Dict[str, Any]] = []
    for score, chunk in scored:
        dedup_key = (
            chunk.get("document_name", ""),
            chunk.get("page_number", 0),
            chunk.get("clause_or_section", ""),
        )
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        results.append(
            {
                "document_name": chunk.get("document_name", ""),
                "notification_no": chunk.get("notification_no", ""),
                "source_url": chunk.get("source_url", ""),
                "page_number": chunk.get("page_number", 1),
                "clause_or_section": chunk.get("clause_or_section", ""),
                "publication_date": chunk.get("publication_date", ""),
                "effective_date": chunk.get("effective_date", ""),
                "appendix": chunk.get("appendix", "General"),
                "source_type": chunk.get("source_type", "reference_summary"),
                "verification_status": chunk.get("verification_status", "unverified"),
                "excerpt": chunk.get("text", ""),
                "score": round(score, 4),
            }
        )
        if len(results) >= top_k:
            break

    return {
        "clauses": results,
        "missing_documents": status_report.get("missing_official_documents", []),
        "document_status": status_report,
    }


def explain_rodtep_with_llm(
    validation: Dict[str, Any],
    clauses: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Generate natural-language explanation of deterministic validation + retrieved clauses."""
    status = validation["eligibility_status"]
    hs_code = validation["hs_code"]
    schedule = validation["applicable_schedule"]
    category = validation["exporter_category"]
    product = validation.get("product_description") or f"HS {hs_code}"
    rate_pct = validation.get("rate_pct")
    unverified_rate = validation.get("unverified_starter_rate_pct")

    if status == "ELIGIBLE" and rate_pct is not None:
        deterministic_summary = (
            f"{product} (HS {hs_code}) is deterministically marked {status} under {schedule} "
            f"for {category} exporters with a verified rate of {rate_pct}%."
        )
    elif status == "NEEDS_REVIEW":
        rate_note = (
            f" Starter dataset lists an unverified reference rate of {unverified_rate}%, which is NOT confirmed."
            if unverified_rate is not None
            else ""
        )
        deterministic_summary = (
            f"{product} (HS {hs_code}) under {schedule} ({category}) is marked NEEDS_REVIEW. "
            f"{validation.get('verification_note', '')}{rate_note}"
        ).strip()
    elif status == "EXPIRED":
        deterministic_summary = (
            f"{product} (HS {hs_code}) is marked EXPIRED for shipment date {validation['shipment_date']}. "
            f"{validation.get('verification_note', '')}"
        ).strip()
    elif status == "INSUFFICIENT_EVIDENCE":
        deterministic_summary = (
            f"No verified RoDTEP schedule entry or official DGFT clause was found for HS {hs_code} "
            f"({schedule}, {category}). Status: INSUFFICIENT_EVIDENCE."
        )
    else:
        deterministic_summary = (
            f"HS {hs_code} is marked {status} under {schedule} ({category}). "
            f"{validation.get('verification_note', '')}"
        ).strip()

    if settings.DEMO_CACHE or (not settings.GEMINI_API_KEY and not settings.GROQ_API_KEY):
        return deterministic_summary, "deterministic"

    clause_snippets = "\n".join(
        f"- [{c['document_name']} p.{c['page_number']} | {c['source_type']} | {c['notification_no']}] {c['excerpt'][:300]}"
        for c in clauses[:3]
    ) or "No official notification PDFs indexed."

    prompt = (
        "You are PRAMAAN's compliance explainer. Explain ONLY the deterministic RoDTEP result below "
        "using the retrieved clauses. Do NOT invent rates, caps, or override the status.\n\n"
        f"Deterministic Summary: {deterministic_summary}\n"
        f"Status: {status}\nSchedule: {schedule}\nExporter Category: {category}\n"
        f"Retrieved Clauses:\n{clause_snippets}\n\n"
        "Write a concise 2-3 sentence explanation for the exporter."
    )

    if settings.GEMINI_API_KEY:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            text = (resp.text or "").strip()
            if text:
                return text, "gemini-3.5-flash-lite"
        except Exception:
            pass

    if settings.GROQ_API_KEY:
        try:
            from groq import Groq

            client = Groq(api_key=settings.GROQ_API_KEY)
            resp = client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0,
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return text, "groq"
        except Exception:
            pass

    return deterministic_summary, "deterministic"


REFERENCE_MODE_LABEL = "Based on reference documents – not legally verified"


def answer_reference_policy_question(
    question: str,
    clauses: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Answer a RoDTEP policy question using retrieved reference clauses only."""
    if not clauses:
        return (
            f"{REFERENCE_MODE_LABEL}. No matching reference clauses were found for: '{question}'.",
            "deterministic",
        )

    top = clauses[0]
    deterministic_answer = (
        f"{REFERENCE_MODE_LABEL}. From {top['document_name']} (p.{top['page_number']}, "
        f"{top['clause_or_section']}): {top['excerpt']}"
    )

    if settings.DEMO_CACHE or (not settings.GEMINI_API_KEY and not settings.GROQ_API_KEY):
        return deterministic_answer, "deterministic"

    clause_snippets = "\n".join(
        f"- [{c['document_name']} p.{c['page_number']} | {c['clause_or_section']}] {c['excerpt']}"
        for c in clauses[:4]
    )
    prompt = (
        "You are PRAMAAN's RoDTEP policy assistant. Answer the user's question clearly and concisely "
        "in 2-3 plain-English sentences using ONLY the retrieved clauses below. "
        "Do NOT repeat disclaimers like 'Based on the provided reference documents' or 'not legally verified', "
        "and do NOT put raw PDF filenames or bracketed citations in your text (the UI shows those separately). "
        "Do NOT invent rates or caps not present in the clauses.\n\n"
        f"Question: {question}\n"
        f"Retrieved Clauses:\n{clause_snippets}\n\n"
        "Plain-English Answer:"
    )

    if settings.GEMINI_API_KEY:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            text = (resp.text or "").strip()
            if text:
                return text, "gemini-3.5-flash-lite"
        except Exception:
            pass

    if settings.GROQ_API_KEY:
        try:
            from groq import Groq

            client = Groq(api_key=settings.GROQ_API_KEY)
            resp = client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0,
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return text, "groq"
        except Exception:
            pass

    return deterministic_answer, "deterministic"

    clause_snippets = "\n".join(
        f"- [{c['document_name']} p.{c['page_number']} | {c['source_type']} | {c['notification_no']}] {c['excerpt'][:300]}"
        for c in clauses[:3]
    ) or "No official notification PDFs indexed."

    prompt = (
        "You are PRAMAAN's compliance explainer. Explain ONLY the deterministic RoDTEP result below "
        "using the retrieved clauses. Do NOT invent rates, caps, or override the status.\n\n"
        f"Deterministic Summary: {deterministic_summary}\n"
        f"Status: {status}\nSchedule: {schedule}\nExporter Category: {category}\n"
        f"Retrieved Clauses:\n{clause_snippets}\n\n"
        "Write a concise 2-3 sentence explanation for the exporter."
    )

    if settings.GEMINI_API_KEY:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            text = (resp.text or "").strip()
            if text:
                return text, "gemini-3.5-flash-lite"
        except Exception:
            pass

    if settings.GROQ_API_KEY:
        try:
            from groq import Groq

            client = Groq(api_key=settings.GROQ_API_KEY)
            resp = client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0,
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return text, "groq"
        except Exception:
            pass

    return deterministic_summary, "deterministic"


REFERENCE_MODE_LABEL = "Based on reference documents – not legally verified"


def answer_reference_policy_question(
    question: str,
    clauses: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Answer a RoDTEP policy question using retrieved reference clauses only."""
    if not clauses:
        return (
            f"{REFERENCE_MODE_LABEL}. No matching reference clauses were found for: '{question}'.",
            "deterministic",
        )

    top = clauses[0]
    deterministic_answer = (
        f"{REFERENCE_MODE_LABEL}. From {top['document_name']} (p.{top['page_number']}, "
        f"{top['clause_or_section']}): {top['excerpt']}"
    )

    if settings.DEMO_CACHE or (not settings.GEMINI_API_KEY and not settings.GROQ_API_KEY):
        return deterministic_answer, "deterministic"

    clause_snippets = "\n".join(
        f"- [{c['document_name']} p.{c['page_number']} | {c['clause_or_section']}] {c['excerpt']}"
        for c in clauses[:4]
    )
    prompt = (
        "You are PRAMAAN's RoDTEP policy assistant. Answer the user's question clearly and concisely "
        "in 2-3 plain-English sentences using ONLY the retrieved clauses below. "
        "Do NOT repeat disclaimers like 'Based on the provided reference documents' or 'not legally verified', "
        "and do NOT put raw PDF filenames or bracketed citations in your text (the UI shows those separately). "
        "Do NOT invent rates or caps not present in the clauses.\n\n"
        f"Question: {question}\n"
        f"Retrieved Clauses:\n{clause_snippets}\n\n"
        "Plain-English Answer:"
    )

    if settings.GEMINI_API_KEY:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            text = (resp.text or "").strip()
            if text:
                return text, "gemini-3.5-flash-lite"
        except Exception:
            pass

    if settings.GROQ_API_KEY:
        try:
            from groq import Groq

            client = Groq(api_key=settings.GROQ_API_KEY)
            resp = client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0,
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return text, "groq"
        except Exception:
            pass

    return deterministic_answer, "deterministic"
