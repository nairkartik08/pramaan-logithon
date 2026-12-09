"""Intake & HS Classification service (Three Brains, One Rule)."""

import hashlib
import json
import re
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import fitz  # PyMuPDF
from rank_bm25 import BM25Okapi

from app.config import settings
from app.database import get_connection
from app.schemas import (
    HSCandidate,
    HSClassifyResponse,
    IntakeResponse,
    ShipmentTwin,
)

SCOMET_KEYWORDS = {
    "scomet",
    "dual-use",
    "dual use",
    "nuclear",
    "uranium",
    "munition",
    "explosive",
    "missile",
    "chemical weapon",
    "restricted",
}

MANDATORY_SLOTS = {
    "exporter_type": "What is your exporter category (e.g., Manufacturer Exporter, Merchant Exporter, Status Holder)?",
    "iec_code": "Please provide your 10-digit Importer-Exporter Code (IEC).",
    "gst_route": "Which GST export route applies (LUT without payment of IGST, or IGST-paid)?",
    "input_sourcing": "Are inputs domestically sourced, imported under Advance Authorisation, or mixed?",
}

COUNTRY_ALIASES = {
    "germany": "DE",
    "de": "DE",
    "uae": "AE",
    "dubai": "AE",
    "united arab emirates": "AE",
    "ae": "AE",
    "usa": "US",
    "united states": "US",
    "us": "US",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_hs_master() -> List[Dict[str, Any]]:
    master_path = settings.DATA_DIR / "itc_hs_master.json"
    return json.loads(master_path.read_text(encoding="utf-8"))


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def extract_text_from_pdf(file_bytes: bytes) -> str:
    """Extract text from PDF using PyMuPDF; returns empty string for scanned/image PDFs."""
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        pages = [page.get_text("text") for page in doc]
        doc.close()
        return "\n".join(pages).strip()
    except Exception:
        return ""


def _deterministic_extract_fields(text: str) -> Dict[str, Any]:
    """Offline deterministic regex/keyword extraction from natural-language prompt or PDF text."""
    lower = text.lower()

    dest = "DE"
    for alias, code in COUNTRY_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", lower):
            dest = code
            break

    fob_match = re.search(r"(?:inr|rs\.?|₹)\s*([\d,]+(?:\.\d+)?)", lower)
    fob_value = float(fob_match.group(1).replace(",", "")) if fob_match else 0.0

    qty_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:pcs|pieces|nos|units|kgs|kg)\b", lower)
    quantity = float(qty_match.group(1)) if qty_match else 1.0

    iec_match = re.search(r"\biec[:\s#-]*([a-z0-9]{10})\b", lower)
    iec_code = iec_match.group(1).upper() if iec_match else None

    exporter_match = re.search(r"exporter[:\s]+([A-Za-z0-9 &.,-]+)", text, re.IGNORECASE)
    exporter_name = exporter_match.group(1).strip() if exporter_match else "Demo Exporter Pvt Ltd"

    gst_route = None
    if "lut" in lower:
        gst_route = "LUT"
    elif "igst" in lower:
        gst_route = "IGST"

    exporter_type = None
    if "manufacturer" in lower:
        exporter_type = "Manufacturer Exporter"
    elif "merchant" in lower:
        exporter_type = "Merchant Exporter"

    input_sourcing = None
    if "domestic" in lower:
        input_sourcing = "Domestic"
    elif "advance authorisation" in lower or "imported" in lower:
        input_sourcing = "Imported / AA"

    return {
        "exporter_name": exporter_name,
        "exporter_type": exporter_type,
        "iec_code": iec_code,
        "gst_route": gst_route,
        "input_sourcing": input_sourcing,
        "product_description": text.strip()[:400] or "Unspecified export product",
        "destination_country": dest,
        "incoterm": "FOB",
        "fob_value_inr": fob_value,
        "quantity": quantity,
        "unit": "PCS",
        "shipment_date": date.today().isoformat(),
    }


def _llm_extract_fields(text: str) -> Tuple[Dict[str, Any], str]:
    """Use Gemini 3.5 Flash Lite (or Groq fallback) for structured field extraction only."""
    if settings.DEMO_CACHE or (not settings.GEMINI_API_KEY and not settings.GROQ_API_KEY):
        return _deterministic_extract_fields(text), "deterministic"

    prompt = (
        "Extract export shipment fields as JSON with keys: "
        "exporter_name, exporter_type, iec_code, gst_route, input_sourcing, "
        "product_description, destination_country (2-letter ISO), incoterm, "
        "fob_value_inr (number), quantity (number), unit, shipment_date (YYYY-MM-DD). "
        f"Text:\n{text}"
    )

    if settings.GEMINI_API_KEY:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
            )
            raw = (resp.text or "").strip()
            json_match = re.search(r"\{.*\}", raw, re.DOTALL)
            if json_match:
                return json.loads(json_match.group(0)), "gemini-3.5-flash-lite"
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
            raw = (resp.choices[0].message.content or "").strip()
            json_match = re.search(r"\{.*\}", raw, re.DOTALL)
            if json_match:
                return json.loads(json_match.group(0)), "groq"
        except Exception:
            pass

    return _deterministic_extract_fields(text), "deterministic"


def detect_missing_slots(twin: ShipmentTwin) -> Tuple[List[str], List[str]]:
    missing: List[str] = []
    questions: List[str] = []
    for field, question in MANDATORY_SLOTS.items():
        val = getattr(twin, field, None)
        if not val:
            missing.append(field)
            questions.append(question)
    return missing, questions


def classify_hs_bm25(
    shipment_id: str,
    product_description: str,
    top_k: int = 3,
) -> HSClassifyResponse:
    """Hybrid BM25 retrieval + constrained re-ranking strictly over itc_hs_master.json."""
    master = _load_hs_master()
    corpus = [
        _tokenize(f"{item['description']} {' '.join(item.get('keywords', []))}")
        for item in master
    ]
    bm25 = BM25Okapi(corpus)
    query_tokens = _tokenize(product_description)
    raw_scores = bm25.get_scores(query_tokens)

    lower_desc = product_description.lower()
    scomet_hit = any(kw in lower_desc for kw in SCOMET_KEYWORDS)

    scored: List[Tuple[float, Dict[str, Any], List[str]]] = []
    for idx, item in enumerate(master):
        base_score = float(raw_scores[idx])
        matched = [kw for kw in item.get("keywords", []) if kw in lower_desc]
        boosted = base_score + 0.5 * len(matched)
        scored.append((boosted, item, matched))

    scored.sort(key=lambda x: x[0], reverse=True)
    max_score = max((s[0] for s in scored), default=0.0)

    candidates: List[HSCandidate] = []
    for score, item, matched in scored[:top_k]:
        if max_score > 0:
            confidence = round(min(0.99, max(0.15, score / (max_score + 1.0))), 2)
        else:
            confidence = 0.25
        candidates.append(
            HSCandidate(
                hs_code=item["hs_code"],
                description=item["description"],
                score=round(score, 3),
                confidence=confidence,
                matched_keywords=matched,
            )
        )

    # Disambiguation for ambiguous "cotton shirt" (knit vs. woven)
    disambiguation_prompt: Optional[str] = None
    if "shirt" in lower_desc and "knitted" not in lower_desc and "woven" not in lower_desc:
        disambiguation_prompt = (
            "Is the cotton shirt knitted/crocheted (HS 61091000) or woven/not knitted (HS 62052000)?"
        )

    top_conf = candidates[0].confidence if candidates else 0.0
    escalate = scomet_hit or top_conf < 0.75 or disambiguation_prompt is not None
    escalation_reason = None
    if scomet_hit:
        escalation_reason = "Potential SCOMET / restricted item indicator detected."
    elif disambiguation_prompt:
        escalation_reason = "Ambiguous apparel construction (knitted vs. woven)."
    elif top_conf < 0.75:
        escalation_reason = f"Top HS confidence ({top_conf:.2f}) is below 0.75 threshold."

    explanation = (
        f"Retrieved {len(candidates)} candidate HS codes from ITC-HS master using BM25 lexical matching."
    )

    return HSClassifyResponse(
        shipment_id=shipment_id,
        candidates=candidates,
        explanation=explanation,
        disambiguation_prompt=disambiguation_prompt,
        escalate_to_expert=escalate,
        escalation_reason=escalation_reason,
    )


def parse_intake(
    prompt_text: Optional[str] = None,
    file_bytes: Optional[bytes] = None,
    filename: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> IntakeResponse:
    """Parse prompt and/or PDF into ShipmentTwin, persist to SQLite, and return HS candidates."""
    extracted_pdf_text = ""
    if file_bytes and filename:
        extracted_pdf_text = extract_text_from_pdf(file_bytes)

    combined_text = "\n".join(p for p in [prompt_text or "", extracted_pdf_text] if p).strip()
    if not combined_text:
        combined_text = "Export shipment"

    fields, source = _llm_extract_fields(combined_text)
    shipment_id = f"SHP-{uuid.uuid4().hex[:8].upper()}"

    twin = ShipmentTwin(
        shipment_id=shipment_id,
        exporter_name=fields.get("exporter_name") or "Demo Exporter Pvt Ltd",
        exporter_type=fields.get("exporter_type"),
        iec_code=fields.get("iec_code"),
        gst_route=fields.get("gst_route"),
        input_sourcing=fields.get("input_sourcing"),
        product_description=fields.get("product_description") or combined_text[:200],
        hs_code=None,
        confirmed_hs8=None,
        hs_confirmed=False,
        origin_country="IN",
        destination_country=(fields.get("destination_country") or "DE")[:2].upper(),
        incoterm=fields.get("incoterm") or "FOB",
        fob_value_inr=float(fields.get("fob_value_inr") or 0.0),
        quantity=float(fields.get("quantity") or 1.0),
        unit=fields.get("unit") or "PCS",
        shipment_date=date.fromisoformat(fields.get("shipment_date") or date.today().isoformat()),
        status="draft",
    )

    now = _now_iso()
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO shipments (
                id, exporter_name, iec_code, hs_code, hs_confirmed,
                origin_country, destination_country, incoterm,
                fob_value_inr, fob_currency, gross_weight_kg, net_weight_kg,
                shipment_date, status, twin_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                twin.shipment_id,
                twin.exporter_name,
                twin.iec_code,
                None,
                0,
                twin.origin_country,
                twin.destination_country,
                twin.incoterm,
                twin.fob_value_inr,
                "INR",
                twin.gross_weight_kg,
                twin.net_weight_kg,
                twin.shipment_date.isoformat(),
                twin.status,
                twin.model_dump_json(),
                now,
                now,
            ),
        )

        if file_bytes and filename:
            doc_id = f"DOC-{uuid.uuid4().hex[:8].upper()}"
            sha256 = hashlib.sha256(file_bytes).hexdigest()
            stored_path = settings.UPLOADS_DIR / f"{shipment_id}_{filename}"
            stored_path.write_bytes(file_bytes)
            conn.execute(
                """
                INSERT INTO shipment_documents (
                    id, shipment_id, doc_type, original_filename,
                    stored_path, sha256_hash, extracted_json, uploaded_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    doc_id,
                    shipment_id,
                    "intake_pdf",
                    filename,
                    str(stored_path),
                    sha256,
                    json.dumps({"text_length": len(extracted_pdf_text)}),
                    now,
                ),
            )

        conn.commit()
    finally:
        conn.close()

    missing, questions = detect_missing_slots(twin)
    hs_resp = classify_hs_bm25(shipment_id, twin.product_description)

    return IntakeResponse(
        shipment=twin,
        hs_candidates=hs_resp.candidates,
        missing_fields=missing,
        slot_questions=questions,
        extraction_source=source,
    )


def confirm_hs(
    shipment_id: str,
    hs_code: str,
    confirmed_by: str = "exporter",
    override: bool = False,
    db_path: Optional[Path] = None,
) -> ShipmentTwin:
    """Validate HS code against ITC-HS master (or explicit override), lock confirmed_hs8, and log audit."""
    master_codes = {item["hs_code"] for item in _load_hs_master()}
    if not override and hs_code not in master_codes:
        raise ValueError(f"HS code {hs_code} is not in ITC-HS master catalogue.")

    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"Shipment {shipment_id} not found.")

        twin = ShipmentTwin.model_validate_json(row["twin_json"])
        twin.hs_code = hs_code
        twin.confirmed_hs8 = hs_code
        twin.hs_confirmed = True
        twin.status = "hs_confirmed"

        now = _now_iso()
        conn.execute(
            """
            UPDATE shipments
            SET hs_code = ?, hs_confirmed = 1, status = ?, twin_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (hs_code, twin.status, twin.model_dump_json(), now, shipment_id),
        )
        conn.execute(
            """
            INSERT INTO audit_logs (shipment_id, actor, action, details_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                shipment_id,
                confirmed_by,
                "HS_CONFIRMED",
                json.dumps({"confirmed_hs8": hs_code, "override": override}),
                now,
            ),
        )
        conn.commit()
        return twin
    finally:
        conn.close()
