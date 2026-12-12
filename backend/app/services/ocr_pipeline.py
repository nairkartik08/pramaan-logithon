"""Adaptive PDF & Image OCR pipeline with coordinate-aware extraction and quality checks."""

from __future__ import annotations

import hashlib
import io
import re
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

import cv2
import fitz  # PyMuPDF
import numpy as np
import pdfplumber
from PIL import Image, ImageOps

MAX_DOCUMENT_BYTES = 12 * 1024 * 1024
MAX_DOCUMENT_PAGES = 20

DocumentKind = Literal[
    "digital_pdf",
    "scanned_pdf",
    "mixed_pdf",
    "image_png",
    "image_jpeg",
]


@dataclass
class ExtractedLine:
    page_number: int
    text: str
    bbox: List[float]  # [x0, y0, x1, y1]
    extraction_method: str  # native_pdf_text | ocr_rapidocr | ocr_targeted_region
    confidence: Optional[float] = None
    cells: List[Tuple[float, str]] = field(default_factory=list)


@dataclass
class ExtractedTable:
    page_number: int
    headers: List[str]
    rows: List[List[str]]
    extraction_method: str
    bbox: Optional[List[float]] = None


@dataclass
class OCRQualityReport:
    overall_confidence: Optional[float] = None
    low_confidence_count: int = 0
    low_confidence_lines: List[Dict[str, Any]] = field(default_factory=list)
    suspicious_numeric_tokens: List[str] = field(default_factory=list)
    targeted_retries: int = 0
    unreadable_regions: int = 0
    rotation_degrees_applied: int = 0
    deskew_degrees_applied: float = 0.0
    warnings: List[str] = field(default_factory=list)


@dataclass
class ExtractedPageData:
    page_number: int
    mode: Literal["native_pdf", "ocr", "hybrid"]
    text: str
    lines: List[ExtractedLine]
    tables: List[ExtractedTable]
    width: float
    height: float
    ocr_confidence: Optional[float] = None


@dataclass
class ExtractedDocumentContent:
    file_hash: str
    document_kind: DocumentKind
    page_count: int
    full_text: str
    pages: List[ExtractedPageData]
    tables: List[ExtractedTable]
    extraction_methods: List[str]
    quality_report: OCRQualityReport


@lru_cache(maxsize=1)
def _get_rapidocr():
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR()


def _detect_magic_kind(content: bytes, filename: Optional[str] = None) -> str:
    if not content:
        raise ValueError("Uploaded document is empty.")
    if len(content) > MAX_DOCUMENT_BYTES:
        raise ValueError("Uploaded document exceeds the 12 MB size limit.")
    if content.startswith(b"%PDF-"):
        return "pdf"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image_png"
    if content.startswith(b"\xff\xd8\xff"):
        return "image_jpeg"
    ext = (filename or "").lower().rsplit(".", 1)[-1] if filename and "." in filename else ""
    if ext in {"png", "jpg", "jpeg"}:
        raise ValueError(f"Uploaded file {filename or 'image'} is corrupted or not a valid PNG/JPEG image.")
    raise ValueError(
        f"Unsupported or unreadable document format{f' ({filename})' if filename else ''}. Upload a PDF, PNG, or JPEG file."
    )


def _cluster_words_into_lines(
    words: Sequence[Tuple[float, float, float, float, str]],
    page_number: int,
    extraction_method: str,
    y_tolerance: float = 4.0,
) -> List[ExtractedLine]:
    """Group positioned words (x0, y0, x1, y1, text) into reading-order lines."""
    if not words:
        return []
    sorted_words = sorted(words, key=lambda w: ((w[1] + w[3]) / 2.0, w[0]))
    clusters: List[List[Tuple[float, float, float, float, str]]] = []
    cluster_ys: List[float] = []
    for w in sorted_words:
        yc = (w[1] + w[3]) / 2.0
        if cluster_ys and abs(yc - cluster_ys[-1]) <= y_tolerance:
            clusters[-1].append(w)
            n = len(clusters[-1])
            cluster_ys[-1] = (cluster_ys[-1] * (n - 1) + yc) / n
        else:
            clusters.append([w])
            cluster_ys.append(yc)

    lines: List[ExtractedLine] = []
    for grp in clusters:
        grp.sort(key=lambda w: w[0])
        parts: List[str] = []
        cells: List[Tuple[float, str]] = []
        cell_buf: List[str] = []
        cell_x0 = grp[0][0]
        prev_x1: Optional[float] = None
        for x0, _y0, x1, _y1, txt in grp:
            if prev_x1 is not None:
                gap = x0 - prev_x1
                if gap > 18.0:
                    cells.append((round(cell_x0, 2), " ".join(cell_buf).strip()))
                    cell_buf = [txt]
                    cell_x0 = x0
                    parts.append(" | " + txt)
                elif gap > 1.0:
                    cell_buf.append(txt)
                    parts.append(" " + txt)
                else:
                    cell_buf.append(txt)
                    parts.append(txt)
            else:
                cell_buf.append(txt)
                parts.append(txt)
            prev_x1 = x1
        if cell_buf:
            cells.append((round(cell_x0, 2), " ".join(cell_buf).strip()))
        line_text = re.sub(r"\s+", " ", "".join(parts)).strip()
        if not line_text:
            continue
        bbox = [
            round(min(w[0] for w in grp), 2),
            round(min(w[1] for w in grp), 2),
            round(max(w[2] for w in grp), 2),
            round(max(w[3] for w in grp), 2),
        ]
        lines.append(
            ExtractedLine(
                page_number=page_number,
                text=line_text,
                bbox=bbox,
                extraction_method=extraction_method,
                cells=cells,
            )
        )
    return lines


def _normalize_table_rows(raw_rows: Sequence[Sequence[Optional[str]]]) -> Optional[Tuple[List[str], List[List[str]]]]:
    cleaned_rows: List[List[str]] = []
    for row in raw_rows:
        cells = [re.sub(r"\s+", " ", (c or "").strip()) for c in row]
        if any(cells):
            cleaned_rows.append(cells)
    if len(cleaned_rows) < 2:
        return None
    headers = cleaned_rows[0]
    body = cleaned_rows[1:]
    return headers, body


def _extract_native_page(
    page: fitz.Page,
    plumber_page: Optional[Any],
    page_number: int,
) -> ExtractedPageData:
    raw_words = page.get_text("words") or []
    words = [(float(w[0]), float(w[1]), float(w[2]), float(w[3]), str(w[4])) for w in raw_words if str(w[4]).strip()]
    lines = _cluster_words_into_lines(words, page_number, "native_pdf_text")
    native_plain = (page.get_text("text") or "").strip()

    tables: List[ExtractedTable] = []
    seen_sigs = set()

    # 1. pdfplumber table extraction (best for bordered/grid trade invoices)
    if plumber_page is not None:
        try:
            for tbl_obj in plumber_page.find_tables() or []:
                raw = tbl_obj.extract()
                norm = _normalize_table_rows(raw or [])
                if not norm:
                    continue
                headers, rows = norm
                sig = (tuple(headers), len(rows), tuple(rows[0]))
                if sig not in seen_sigs:
                    seen_sigs.add(sig)
                    tables.append(
                        ExtractedTable(
                            page_number=page_number,
                            headers=headers,
                            rows=rows,
                            extraction_method="pdfplumber_table",
                            bbox=[round(float(x), 2) for x in tbl_obj.bbox],
                        )
                    )
        except Exception:
            pass

    # 2. PyMuPDF find_tables fallback/complement
    try:
        finder = page.find_tables()
        for tbl in getattr(finder, "tables", []) or []:
            norm = _normalize_table_rows(tbl.extract() or [])
            if not norm:
                continue
            headers, rows = norm
            sig = (tuple(headers), len(rows), tuple(rows[0]))
            if sig not in seen_sigs:
                seen_sigs.add(sig)
                tables.append(
                    ExtractedTable(
                        page_number=page_number,
                        headers=headers,
                        rows=rows,
                        extraction_method="pymupdf_table",
                        bbox=[round(float(x), 2) for x in tbl.bbox] if tbl.bbox else None,
                    )
                )
    except Exception:
        pass

    # 3. Pipe-delimited ASCII/text table reconstruction
    pipe_rows: List[List[str]] = []
    for line in (native_plain.splitlines() if native_plain else []):
        if line.count("|") >= 3:
            cells = [c.strip() for c in line.split("|") if c.strip() or line.startswith("|")]
            if len(cells) >= 3:
                pipe_rows.append(cells)
        elif pipe_rows:
            norm = _normalize_table_rows(pipe_rows)
            if norm:
                headers, rows = norm
                sig = (tuple(headers), len(rows), tuple(rows[0]))
                if sig not in seen_sigs:
                    seen_sigs.add(sig)
                    tables.append(
                        ExtractedTable(
                            page_number=page_number,
                            headers=headers,
                            rows=rows,
                            extraction_method="pipe_table",
                        )
                    )
            pipe_rows = []
    if pipe_rows:
        norm = _normalize_table_rows(pipe_rows)
        if norm:
            headers, rows = norm
            sig = (tuple(headers), len(rows), tuple(rows[0]))
            if sig not in seen_sigs:
                seen_sigs.add(sig)
                tables.append(
                    ExtractedTable(
                        page_number=page_number,
                        headers=headers,
                        rows=rows,
                        extraction_method="pipe_table",
                    )
                )

    combined_text = native_plain
    if not combined_text and lines:
        combined_text = "\n".join(line.text for line in lines)

    rect = page.rect
    return ExtractedPageData(
        page_number=page_number,
        mode="native_pdf",
        text=combined_text,
        lines=lines,
        tables=tables,
        width=float(rect.width),
        height=float(rect.height),
    )


def _needs_ocr(page_data: ExtractedPageData, page: fitz.Page) -> bool:
    alnum = re.findall(r"[A-Za-z0-9]", page_data.text)
    if len(alnum) >= 35:
        return False
    images = page.get_images(full=False)
    return bool(images) or len(alnum) < 15


def _render_page_for_ocr(page: fitz.Page, ocr_dpi: int) -> np.ndarray:
    """Render page at target DPI while capping huge pixel-sized MediaBoxes to ~2500px max side."""
    max_dim = max(float(page.rect.width), float(page.rect.height), 1.0)
    target_zoom = float(ocr_dpi) / 72.0
    max_zoom = 2500.0 / max_dim
    # Ensure at least 1.0x zoom unless page is already oversized (>2500pt)
    zoom = min(target_zoom, max_zoom) if max_dim * target_zoom > 2500.0 else target_zoom
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


def _estimate_skew_angle(gray: np.ndarray) -> float:
    """Estimate small skew (-12..+12 deg) cleanly using foreground pixel minAreaRect."""
    try:
        inv = cv2.bitwise_not(gray)
        _, thresh = cv2.threshold(inv, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        coords = np.column_stack(np.where(thresh > 0))
        if len(coords) < 200:
            return 0.0
        if len(coords) > 25000:
            step = max(1, len(coords) // 25000)
            coords = coords[::step]
        angle = cv2.minAreaRect(coords)[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle
        if 0.4 < abs(angle) <= 12.0:
            return float(round(angle, 2))
    except Exception:
        pass
    return 0.0


def _preprocess_cv_image(bgr: np.ndarray, apply_deskew: bool = True) -> Tuple[np.ndarray, float]:
    """Gentle OCR preprocessing preserving thin digits while normalizing uneven lighting."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr.copy()

    # Check uneven background illumination
    bg_blur = cv2.GaussianBlur(gray, (51, 51), 0)
    if float(np.std(bg_blur)) > 18.0:
        gray = cv2.divide(gray, np.maximum(bg_blur, 1), scale=255)

    # Gentle CLAHE contrast improvement
    clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    # Mild denoise only if salt-and-pepper noise exists
    lap_var = float(cv2.Laplacian(enhanced, cv2.CV_64F).var())
    if lap_var > 2800.0:
        enhanced = cv2.medianBlur(enhanced, 3)

    deskew_deg = 0.0
    if apply_deskew:
        deskew_deg = _estimate_skew_angle(enhanced)
        if abs(deskew_deg) >= 0.4:
            h, w = enhanced.shape[:2]
            mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), deskew_deg, 1.0)
            enhanced = cv2.warpAffine(
                enhanced,
                mat,
                (w, h),
                flags=cv2.INTER_CUBIC,
                borderMode=cv2.BORDER_REPLICATE,
            )
    return cv2.cvtColor(enhanced, cv2.COLOR_GRAY2BGR), deskew_deg


def _score_ocr_items(items: Optional[List[Any]]) -> float:
    if not items:
        return 0.0
    total = 0.0
    for item in items:
        text = str(item[1] or "")
        conf = float(item[2] or 0.0)
        alnum = len(re.findall(r"[A-Za-z0-9]", text))
        total += alnum * conf
    return total


def _run_rapidocr_on_bgr(
    bgr: np.ndarray,
    page_number: int,
) -> Tuple[List[ExtractedLine], float, int, float]:
    ocr = _get_rapidocr()
    pre_bgr, deskew_deg = _preprocess_cv_image(bgr, apply_deskew=True)
    result, _ = ocr(pre_bgr)
    score_0 = _score_ocr_items(result)
    chosen_deg = 0
    chosen_bgr = pre_bgr
    chosen_result = result

    # Orientation probe when 0 deg returns sparse, low-confidence, or sideways (tall-box) detections
    mean_conf_0 = (
        sum(float(it[2] or 0.0) for it in result) / len(result)
        if result
        else 0.0
    )
    tall_boxes = 0
    if result:
        for it in result:
            poly = it[0]
            xs = [float(pt[0]) for pt in poly]
            ys = [float(pt[1]) for pt in poly]
            w_box = max(xs) - min(xs)
            h_box = max(ys) - min(ys)
            if h_box > max(1.0, w_box) * 1.35:
                tall_boxes += 1
    mostly_vertical = bool(result) and (tall_boxes / len(result)) >= 0.45

    if not result or len(result) < 4 or mean_conf_0 < 0.65 or mostly_vertical:
        for deg, rot_code in (
            (90, cv2.ROTATE_90_CLOCKWISE),
            (270, cv2.ROTATE_90_COUNTERCLOCKWISE),
            (180, cv2.ROTATE_180),
        ):
            rotated = cv2.rotate(bgr, rot_code)
            rot_pre, rot_deskew = _preprocess_cv_image(rotated, apply_deskew=True)
            rot_res, _ = ocr(rot_pre)
            sc = _score_ocr_items(rot_res)
            # If 0 deg was sideways, prefer horizontal detections even at slightly lower raw score
            if (mostly_vertical and sc > score_0 * 0.85) or (sc > score_0 * 1.25 and sc > 15.0):
                score_0 = sc
                chosen_deg = deg
                chosen_bgr = rot_pre
                chosen_result = rot_res
                deskew_deg = rot_deskew
                mostly_vertical = False

    raw_items = chosen_result or []
    lines: List[ExtractedLine] = []
    confidences: List[float] = []
    # Convert OCR detections to word/box tuples first to reconstruct multi-column rows cleanly
    box_words: List[Tuple[float, float, float, float, str, float]] = []
    for item in raw_items:
        poly, text, conf = item[0], str(item[1] or "").strip(), float(item[2] or 0.0)
        if not text:
            continue
        xs = [float(pt[0]) for pt in poly]
        ys = [float(pt[1]) for pt in poly]
        box_words.append((min(xs), min(ys), max(xs), max(ys), text, conf))
        confidences.append(conf)

    # Cluster horizontal items sharing a line (row in a scanned table!)
    box_words.sort(key=lambda w: ((w[1] + w[3]) / 2.0, w[0]))
    clusters: List[List[Tuple[float, float, float, float, str, float]]] = []
    cluster_ys: List[float] = []
    for bw in box_words:
        yc = (bw[1] + bw[3]) / 2.0
        box_h = max(12.0, bw[3] - bw[1])
        tol = max(12.0, box_h * 0.55)
        if cluster_ys and abs(yc - cluster_ys[-1]) <= tol:
            clusters[-1].append(bw)
            n = len(clusters[-1])
            cluster_ys[-1] = (cluster_ys[-1] * (n - 1) + yc) / n
        else:
            clusters.append([bw])
            cluster_ys.append(yc)

    for grp in clusters:
        grp.sort(key=lambda w: w[0])
        parts: List[str] = []
        cells: List[Tuple[float, str]] = []
        prev_x1: Optional[float] = None
        for x0, _y0, x1, _y1, txt, _conf in grp:
            cells.append((round(x0, 2), txt))
            if prev_x1 is not None and (x0 - prev_x1) > 35.0:
                parts.append(" | " + txt)
            elif prev_x1 is not None:
                parts.append(" " + txt)
            else:
                parts.append(txt)
            prev_x1 = x1
        row_text = "".join(parts).strip()
        row_conf = round(sum(w[5] for w in grp) / len(grp), 4)
        bbox = [
            round(min(w[0] for w in grp), 2),
            round(min(w[1] for w in grp), 2),
            round(max(w[2] for w in grp), 2),
            round(max(w[3] for w in grp), 2),
        ]
        lines.append(
            ExtractedLine(
                page_number=page_number,
                text=row_text,
                bbox=bbox,
                extraction_method="ocr_rapidocr",
                confidence=row_conf,
                cells=cells,
            )
        )

    # Targeted Stage D retry for low-confidence critical lines (HS / Qty / Weight / IEC / Invoice)
    critical_label = re.compile(
        r"\b(hs|hsn|itc|iec|gstin|qty|quantity|net|gross|fob|cif|invoice|origin)\b",
        re.IGNORECASE,
    )
    h_img, w_img = chosen_bgr.shape[:2]
    for line in lines:
        if line.confidence is not None and line.confidence < 0.78 and critical_label.search(line.text):
            x0, y0, x1, y1 = line.bbox
            pad = 12
            cx0 = max(0, int(x0) - pad)
            cy0 = max(0, int(y0) - pad)
            cx1 = min(w_img, int(x1) + pad)
            cy1 = min(h_img, int(y1) + pad)
            if (cx1 - cx0) > 10 and (cy1 - cy0) > 8:
                crop = chosen_bgr[cy0:cy1, cx0:cx1]
                up = cv2.resize(crop, (0, 0), fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
                retry_res, _ = ocr(up)
                if retry_res:
                    retry_text = " ".join(str(r[1]).strip() for r in retry_res if str(r[1]).strip())
                    retry_conf = round(
                        sum(float(r[2] or 0.0) for r in retry_res) / len(retry_res),
                        4,
                    )
                    if retry_conf > line.confidence + 0.03 and retry_text:
                        line.text = retry_text
                        line.confidence = retry_conf
                        line.extraction_method = "ocr_targeted_region"

    mean_conf = round(sum(confidences) / len(confidences), 4) if confidences else 0.0
    return lines, mean_conf, chosen_deg, deskew_deg


def _build_tables_from_lines(lines: Sequence[ExtractedLine], page_number: int) -> List[ExtractedTable]:
    """Reconstruct aligned multi-column rows from pipe-separated OCR/positioned lines."""
    candidate_rows: List[List[str]] = []
    tables: List[ExtractedTable] = []
    for line in lines:
        if "|" in line.text:
            cells = [c.strip() for c in line.text.split("|") if c.strip()]
            if len(cells) >= 3:
                candidate_rows.append(cells)
                continue
        if len(candidate_rows) >= 2:
            tables.append(
                ExtractedTable(
                    page_number=page_number,
                    headers=candidate_rows[0],
                    rows=candidate_rows[1:],
                    extraction_method="ocr_coordinate_table",
                )
            )
        candidate_rows = []
    if len(candidate_rows) >= 2:
        tables.append(
            ExtractedTable(
                page_number=page_number,
                headers=candidate_rows[0],
                rows=candidate_rows[1:],
                extraction_method="ocr_coordinate_table",
            )
        )
    return tables


def _assess_ocr_quality(
    pages: Sequence[ExtractedPageData],
    rotations: Sequence[int],
    deskews: Sequence[float],
) -> OCRQualityReport:
    report = OCRQualityReport()
    ocr_confs: List[float] = []
    for page in pages:
        for line in page.lines:
            if line.extraction_method == "ocr_targeted_region":
                report.targeted_retries += 1
            if line.confidence is not None:
                ocr_confs.append(line.confidence)
                if line.confidence < 0.72:
                    report.low_confidence_count += 1
                    report.low_confidence_lines.append(
                        {
                            "page_number": page.page_number,
                            "text": line.text[:160],
                            "confidence": line.confidence,
                            "bbox": line.bbox,
                        }
                    )
            if re.search(r"\bHSN?\s*(?:CODE)?\s*[:=-]?\s*[A-Za-z0-9. ]*[OISBZ][OISBZ0-9.]{3,}", line.text, re.I):
                report.suspicious_numeric_tokens.append(line.text[:80])
            if re.search(r"[\ufffd?]{2,}", line.text):
                report.unreadable_regions += 1

    if ocr_confs:
        report.overall_confidence = round(sum(ocr_confs) / len(ocr_confs), 4)
        if report.overall_confidence < 0.72:
            report.warnings.append(
                f"Low OCR confidence ({report.overall_confidence:.0%}); review extracted numbers and HS codes carefully."
            )
    if rotations:
        report.rotation_degrees_applied = max(rotations, key=abs)
    if deskews:
        report.deskew_degrees_applied = max(deskews, key=abs)
    if report.low_confidence_count > 0:
        report.warnings.append(
            f"{report.low_confidence_count} OCR line(s) had confidence below 72%."
        )
    return report


def extract_document_content(
    content: bytes,
    filename: Optional[str] = None,
    *,
    ocr_dpi: int = 300,
) -> ExtractedDocumentContent:
    """Adaptively extract native PDF text/tables and run RapidOCR only on scanned/image pages."""
    file_hash = hashlib.sha256(content).hexdigest()
    raw_kind = _detect_magic_kind(content, filename)

    if raw_kind in {"image_png", "image_jpeg"}:
        try:
            pil_img = Image.open(io.BytesIO(content))
            pil_img.verify()
            pil_img = ImageOps.exif_transpose(Image.open(io.BytesIO(content))).convert("RGB")
        except Exception as exc:
            raise ValueError(f"Uploaded image {filename or ''} is corrupted or unreadable.") from exc

        bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        ocr_lines, mean_conf, rot_deg, deskew_deg = _run_rapidocr_on_bgr(bgr, page_number=1)
        ocr_tables = _build_tables_from_lines(ocr_lines, page_number=1)
        page_text = "\n".join(line.text for line in ocr_lines).strip()
        if not page_text:
            raise ValueError(f"No readable text could be extracted via OCR from {filename or 'image'}.")
        page_data = ExtractedPageData(
            page_number=1,
            mode="ocr",
            text=page_text,
            lines=ocr_lines,
            tables=ocr_tables,
            width=float(pil_img.width),
            height=float(pil_img.height),
            ocr_confidence=mean_conf,
        )
        quality = _assess_ocr_quality([page_data], [rot_deg], [deskew_deg])
        return ExtractedDocumentContent(
            file_hash=file_hash,
            document_kind=raw_kind,
            page_count=1,
            full_text=page_text,
            pages=[page_data],
            tables=ocr_tables,
            extraction_methods=sorted({line.extraction_method for line in ocr_lines} or {"ocr_rapidocr"}),
            quality_report=quality,
        )

    # PDF path
    try:
        pdf_doc = fitz.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise ValueError(f"Uploaded file {filename or 'PDF'} is corrupted or not a readable PDF.") from exc

    if pdf_doc.is_encrypted:
        pdf_doc.close()
        raise ValueError(
            f"Uploaded PDF {filename or ''} is password-protected. Please upload an unlocked copy."
        )
    if len(pdf_doc) == 0:
        pdf_doc.close()
        raise ValueError("Uploaded PDF contains 0 pages.")
    if len(pdf_doc) > MAX_DOCUMENT_PAGES:
        page_total = len(pdf_doc)
        pdf_doc.close()
        raise ValueError(
            f"Uploaded PDF has {page_total} pages, exceeding the {MAX_DOCUMENT_PAGES}-page limit."
        )

    pages_out: List[ExtractedPageData] = []
    all_tables: List[ExtractedTable] = []
    methods_used: set[str] = set()
    rotations: List[int] = []
    deskews: List[float] = []
    native_pages = 0
    ocr_pages = 0

    try:
        with pdfplumber.open(io.BytesIO(content)) as plumber_doc:
            for idx, page in enumerate(pdf_doc, start=1):
                plumber_page = plumber_doc.pages[idx - 1] if idx - 1 < len(plumber_doc.pages) else None
                native_data = _extract_native_page(page, plumber_page, idx)
                if not _needs_ocr(native_data, page):
                    native_pages += 1
                    pages_out.append(native_data)
                    all_tables.extend(native_data.tables)
                    methods_used.update(line.extraction_method for line in native_data.lines)
                    methods_used.update(t.extraction_method for t in native_data.tables)
                    continue

                # Adaptive OCR for scanned or image-only page at ~300 DPI
                bgr = _render_page_for_ocr(page, ocr_dpi)
                ocr_lines, mean_conf, rot_deg, deskew_deg = _run_rapidocr_on_bgr(bgr, idx)
                rotations.append(rot_deg)
                deskews.append(deskew_deg)

                ocr_text = "\n".join(line.text for line in ocr_lines).strip()
                if ocr_text:
                    ocr_pages += 1
                    ocr_tables = _build_tables_from_lines(ocr_lines, idx)
                    # Keep native text too if hybrid/partial native existed
                    combined_lines = ocr_lines if not native_data.text else [*native_data.lines, *ocr_lines]
                    combined_text = ocr_text if not native_data.text else f"{native_data.text}\n{ocr_text}".strip()
                    combined_tables = [*native_data.tables, *ocr_tables]
                    mode: Literal["native_pdf", "ocr", "hybrid"] = (
                        "hybrid" if native_data.text else "ocr"
                    )
                    page_data = ExtractedPageData(
                        page_number=idx,
                        mode=mode,
                        text=combined_text,
                        lines=combined_lines,
                        tables=combined_tables,
                        width=native_data.width,
                        height=native_data.height,
                        ocr_confidence=mean_conf,
                    )
                    pages_out.append(page_data)
                    all_tables.extend(combined_tables)
                    methods_used.update(line.extraction_method for line in combined_lines)
                else:
                    ocr_pages += 1
                    pages_out.append(native_data)
                    all_tables.extend(native_data.tables)
    finally:
        pdf_doc.close()

    if native_pages > 0 and ocr_pages > 0:
        doc_kind: DocumentKind = "mixed_pdf"
    elif ocr_pages > 0:
        doc_kind = "scanned_pdf"
    else:
        doc_kind = "digital_pdf"

    full_text = "\n\n".join(p.text for p in pages_out if p.text).strip()
    quality = _assess_ocr_quality(pages_out, rotations, deskews)
    if not full_text:
        quality.unreadable_regions += 1
        quality.warnings.append(
            "No readable text could be extracted from this PDF via native text or OCR."
        )

    return ExtractedDocumentContent(
        file_hash=file_hash,
        document_kind=doc_kind,
        page_count=len(pages_out),
        full_text=full_text,
        pages=pages_out,
        tables=all_tables,
        extraction_methods=sorted(methods_used or ({"ocr_rapidocr"} if ocr_pages else {"native_pdf_text"})),
        quality_report=quality,
    )
