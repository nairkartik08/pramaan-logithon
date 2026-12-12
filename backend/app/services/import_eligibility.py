"""Live Destination-Country Import Eligibility service (DE/EU, AE/UAE, US)."""

import hashlib
import json
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple

import pymupdf

from app.config import settings
from app.database import get_connection
from app.services.country_adapters import get_adapter_for_country, load_country_registry
from app.services.usa_rules_engine import evaluate_usa_rules

ImportEligibilityStatus = Literal["ALLOWED", "RESTRICTED", "PROHIBITED", "NEEDS_REVIEW"]
SourceTrustStatus = Literal[
    "SOURCE_ACCESSIBLE",
    "DATA_RETRIEVED",
    "EXTRACTED_UNVERIFIED",
    "VERIFIED",
    "NEEDS_REVIEW",
    "SUPERSEDED",
]

CACHE_TTL_HOURS = 24

IMPORT_ELIGIBILITY_DISCLAIMER = (
    "Informational compliance check based on accessible official sources and uploaded records; "
    "PRAMAAN does not provide government approval or guarantee customs clearance."
)

OFFICIAL_PORTALS: Dict[str, List[Dict[str, str]]] = {
    "DE": [
        {
            "name": "EU Access2Markets (My Trade Assistant)",
            "url": "https://trade.ec.europa.eu/access-to-markets/en/my-trade-assistant",
        },
        {
            "name": "EU Import Guide",
            "url": "https://trade.ec.europa.eu/access-to-markets/en/content/guide-import-goods",
        },
        {
            "name": "EU TARIC (Customs Tariff)",
            "url": "https://taxation-customs.ec.europa.eu/customs-4/calculation-customs-duties/customs-tariff/eu-customs-tariff-taric_en",
        },
    ],
    "AE": [
        {
            "name": "Abu Dhabi Customs Tariff Guide",
            "url": "https://www.adcustoms.gov.ae/en/Policies-and-Regulations/Customs-Duties-and-Tariff-Guide",
        },
        {
            "name": "UAE ICP Central Customs Tariff System",
            "url": "https://icp.gov.ae/en/central-customs-tariff-system/",
        },
        {
            "name": "UAE Official Tariff Annex (Cabinet Resolution 119/2024)",
            "url": "https://uaelegislation.gov.ae/en/legislations/2705/regulations",
        },
    ],
    "US": [
        {
            "name": "USITC Harmonized Tariff Schedule",
            "url": "https://hts.usitc.gov/",
        },
        {
            "name": "US Customs and Border Protection (CBP)",
            "url": "https://www.cbp.gov/",
        },
    ],
}

COUNTRY_NAMES = {
    "DE": "Germany (European Union)",
    "AE": "United Arab Emirates",
    "US": "United States",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    try:
        return date.fromisoformat(str(val).strip()[:10])
    except ValueError:
        return None


def _extract_pdf_or_text_with_ocr(file_bytes: bytes, filename: str) -> Tuple[str, bool, int]:
    """Extract text from PDF (with pytesseract OCR fallback) or plain text."""
    lower = (filename or "").lower()
    if not lower.endswith(".pdf"):
        try:
            return file_bytes.decode("utf-8", errors="replace"), False, 1
        except Exception:
            return "", False, 0

    ocr_used = False
    pages_text: List[str] = []
    doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    page_count = len(doc)
    try:
        for idx, page in enumerate(doc, start=1):
            txt = (page.get_text("text") or "").strip()
            if not txt:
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
                    txt = (pytesseract.image_to_string(img) or "").strip()
                    if txt:
                        ocr_used = True
                except Exception:
                    txt = ""
            if txt:
                pages_text.append(f"[Page {idx}] {txt}")
    finally:
        doc.close()
    return "\n\n".join(pages_text), ocr_used, page_count


def ingest_official_import_document(
    destination_country: str,
    document_title: str,
    issuing_authority: str,
    notification_no: str,
    source_url: str,
    file_bytes: bytes,
    filename: str,
    indian_hs8: Optional[str] = None,
    dest_tariff_code: Optional[str] = None,
    publication_date: Optional[str] = None,
    effective_from: Optional[str] = None,
    effective_to: Optional[str] = None,
    restriction_status: ImportEligibilityStatus = "NEEDS_REVIEW",
    conditions: Optional[List[str]] = None,
    certifications: Optional[List[str]] = None,
    labelling: Optional[List[str]] = None,
    india_conditions: Optional[List[str]] = None,
    page_or_section: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Store an official regulation PDF/document as extracted_unverified (never auto-verified)."""
    dest = destination_country.strip().upper()
    registered_codes = {c["iso_code"].upper() for c in load_country_registry()}
    if registered_codes and dest not in registered_codes:
        raise ValueError(f"Destination '{dest}' is not registered in country_registry/countries.json.")
    if not document_title.strip() or not issuing_authority.strip() or not notification_no.strip() or not source_url.strip():
        raise ValueError("document_title, issuing_authority, notification_no, and source_url are required.")

    sha256 = hashlib.sha256(file_bytes).hexdigest()
    upload_dir = settings.UPLOADS_DIR / "import_eligibility"
    upload_dir.mkdir(parents=True, exist_ok=True)
    doc_id = f"IMP-DOC-{uuid.uuid4().hex[:8].upper()}"
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", filename or "official_doc.pdf")
    stored_path = upload_dir / f"{doc_id}_{safe_name}"
    stored_path.write_bytes(file_bytes)

    extracted_text, ocr_used, page_count = _extract_pdf_or_text_with_ocr(file_bytes, safe_name)
    now = _now_iso()
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT INTO import_eligibility_documents (
                id, destination_country, indian_hs8, dest_tariff_code,
                document_title, issuing_authority, notification_no, source_url,
                publication_date, effective_from, effective_to,
                original_filename, stored_path, sha256_hash, extracted_text, ocr_used,
                restriction_status, conditions_json, certifications_json,
                labelling_json, india_conditions_json, page_or_section,
                verification_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'extracted_unverified', ?)
            """,
            (
                doc_id,
                dest,
                (indian_hs8 or "").strip() or None,
                (dest_tariff_code or "").strip() or None,
                document_title.strip(),
                issuing_authority.strip(),
                notification_no.strip(),
                source_url.strip(),
                publication_date,
                effective_from,
                effective_to,
                safe_name,
                str(stored_path),
                sha256,
                extracted_text,
                1 if ocr_used else 0,
                restriction_status,
                json.dumps(conditions or []),
                json.dumps(certifications or []),
                json.dumps(labelling or []),
                json.dumps(india_conditions or []),
                page_or_section or (f"1-{page_count}" if page_count else "1"),
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM import_eligibility_documents WHERE id = ?", (doc_id,)).fetchone()
        return _hydrate_doc(dict(row))
    finally:
        conn.close()


def verify_import_document(
    doc_id: str,
    actor: str,
    reviewer_attestation: str,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Explicitly verify an uploaded import-eligibility document after human review."""
    if not (actor or "").strip() or actor.strip().lower() in ("system", "system_seed", "auto"):
        raise ValueError("Explicit human reviewer identity is required.")
    if len((reviewer_attestation or "").strip()) < 10:
        raise ValueError("Explicit reviewer attestation (at least 10 characters) is required.")
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM import_eligibility_documents WHERE id = ?", (doc_id,)).fetchone()
        if not row:
            raise KeyError(f"Import document {doc_id} not found.")
        now = _now_iso()
        conn.execute(
            """
            UPDATE import_eligibility_documents
            SET verification_status = 'verified',
                reviewer_attestation = ?,
                verified_by = ?,
                verified_at = ?
            WHERE id = ?
            """,
            (reviewer_attestation.strip(), actor.strip(), now, doc_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM import_eligibility_documents WHERE id = ?", (doc_id,)).fetchone()
        return _hydrate_doc(dict(updated))
    finally:
        conn.close()


def _hydrate_doc(row: Dict[str, Any]) -> Dict[str, Any]:
    row["conditions"] = json.loads(row.get("conditions_json") or "[]")
    row["certifications"] = json.loads(row.get("certifications_json") or "[]")
    row["labelling"] = json.loads(row.get("labelling_json") or "[]")
    row["india_conditions"] = json.loads(row.get("india_conditions_json") or "[]")
    row["ocr_used"] = bool(row.get("ocr_used"))
    return row


def list_import_documents(
    dest_country: Optional[str] = None,
    indian_hs8: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        query = "SELECT * FROM import_eligibility_documents WHERE 1=1"
        params: List[Any] = []
        if dest_country:
            query += " AND destination_country = ?"
            params.append(dest_country.strip().upper())
        if indian_hs8:
            hs6 = indian_hs8.strip()[:6]
            query += " AND (indian_hs8 = ? OR indian_hs8 LIKE ? OR indian_hs8 IS NULL)"
            params.extend([indian_hs8.strip(), f"{hs6}%"])
        query += " ORDER BY created_at DESC"
        rows = conn.execute(query, params).fetchall()
        return [_hydrate_doc(dict(r)) for r in rows]
    finally:
        conn.close()


def _query_usitc_live(indian_hs8: str, product_description: str) -> Dict[str, Any]:
    """Query the official USITC Harmonized Tariff Schedule REST API."""
    hs6 = indian_hs8[:6]
    url = f"https://hts.usitc.gov/reststop/search?keyword={hs6}"
    try:
        resp = requests.get(
            url,
            timeout=8,
            headers={"User-Agent": "PRAMAAN-ImportEligibility/1.0"},
        )
        if resp.status_code != 200:
            return {"ok": False, "url": url, "status_code": resp.status_code, "matches": [], "error": f"HTTP {resp.status_code}"}
        items = resp.json()
        if not isinstance(items, list):
            return {"ok": False, "url": url, "status_code": resp.status_code, "matches": [], "error": "Unexpected USITC payload"}

        exact_or_hs8 = [i for i in items if re.sub(r"\D", "", str(i.get("htsno", ""))).startswith(indian_hs8)]
        hs6_items = [i for i in items if re.sub(r"\D", "", str(i.get("htsno", ""))).startswith(hs6)]
        candidates = exact_or_hs8 or hs6_items

        # Narrow by product_description tokens if multiple candidates exist
        desc_tokens = {t for t in re.findall(r"[a-z]{3,}", (product_description or "").lower()) if t not in {"and", "for", "with", "the", "other"}}
        if len(candidates) > 1 and desc_tokens:
            scored = []
            for c in candidates:
                c_tokens = set(re.findall(r"[a-z]{3,}", str(c.get("description", "")).lower()))
                overlap = len(desc_tokens & c_tokens)
                scored.append((overlap, c))
            max_ov = max(s[0] for s in scored)
            if max_ov > 0:
                candidates = [s[1] for s in scored if s[0] == max_ov]

        return {
            "ok": True,
            "url": url,
            "status_code": 200,
            "matches": candidates[:5],
        }
    except Exception as exc:
        return {"ok": False, "url": url, "status_code": None, "matches": [], "error": str(exc)}


def _probe_official_portal(name: str, url: str) -> Dict[str, Any]:
    """Check live HTTP reachability of an official portal without scraping/inventing HTML rules."""
    try:
        resp = requests.get(
            url,
            timeout=6,
            headers={"User-Agent": "Mozilla/5.0 PRAMAAN-ImportEligibility/1.0"},
        )
        return {
            "name": name,
            "url": url,
            "accessed_live": resp.status_code == 200,
            "http_status": resp.status_code,
            "note": (
                "Official portal reachable (HTML reference; no open HS-specific measure JSON API exposed)."
                if resp.status_code == 200
                else f"Portal returned HTTP {resp.status_code}."
            ),
        }
    except Exception as exc:
        return {
            "name": name,
            "url": url,
            "accessed_live": False,
            "http_status": None,
            "note": f"Portal unreachable: {type(exc).__name__}",
        }


def _get_cached_evidence(
    cache_key: str,
    db_path: Optional[Path] = None,
) -> Optional[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT payload_json, expires_at FROM destination_source_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
        if not row:
            return None
        if row["expires_at"] <= _now_iso():
            return None
        return json.loads(row["payload_json"])
    except Exception:
        return None
    finally:
        conn.close()


def _save_cached_evidence(
    cache_key: str,
    dest_country: str,
    indian_hs8: str,
    payload: Dict[str, Any],
    db_path: Optional[Path] = None,
) -> None:
    now_dt = datetime.now(timezone.utc)
    exp_dt = now_dt + timedelta(hours=CACHE_TTL_HOURS)
    conn = get_connection(db_path)
    try:
        conn.execute(
            """
            INSERT OR REPLACE INTO destination_source_cache (
                cache_key, destination_country, indian_hs8, payload_json, retrieved_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                cache_key,
                dest_country,
                indian_hs8,
                json.dumps(payload),
                now_dt.isoformat(),
                exp_dt.isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def _extract_clean_product_description(raw_desc: str) -> str:
    """Extract the actual commodity description if raw shipment text includes exporter/invoice headers."""
    text = (raw_desc or "").strip()
    if not text:
        return ""
    if "exporter legal name:" in text.lower() or "exporting " in text.lower():
        m = re.search(
            r"exporting\s+(.+?)(?:\s+from\s+[A-Z][a-zA-Z\s,]+\s+to\s+|\.|\n|$)",
            text,
            re.IGNORECASE,
        )
        if m:
            return re.sub(r"\s+", " ", m.group(1)).strip(" .,;")
    return text


def check_destination_import_eligibility(
    dest_country: str,
    indian_hs8: Optional[str] = None,
    product_description: Optional[str] = None,
    origin_country: str = "IN",
    shipment_date: Optional[date] = None,
    shipment_id: Optional[str] = None,
    probe_live: bool = True,
    force_refresh: bool = False,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Evaluate destination-country import eligibility dynamically via Country Source Registry & Adapters."""
    resolved_hs = (indian_hs8 or "").strip()
    resolved_desc = _extract_clean_product_description(product_description or "")
    resolved_dest = (dest_country or "").strip().upper()
    resolved_origin = (origin_country or "IN").strip().upper()
    resolved_date = shipment_date or date.today()
    shipment_source_docs: List[Dict[str, Any]] = []
    origin_country_verified = True

    if shipment_id:
        conn = get_connection(db_path)
        try:
            row = conn.execute("SELECT twin_json FROM shipments WHERE id = ?", (shipment_id,)).fetchone()
            if not row:
                raise KeyError(f"Shipment {shipment_id} not found.")
            twin_data = json.loads(row["twin_json"])
            if not twin_data.get("hs_confirmed") or not twin_data.get("confirmed_hs8"):
                raise ValueError("Confirmed 8-digit Indian HS code is required before checking destination import eligibility.")
            resolved_hs = resolved_hs or str(twin_data["confirmed_hs8"])
            if not resolved_desc:
                resolved_desc = _extract_clean_product_description(str(twin_data.get("product_description") or ""))
            resolved_dest = resolved_dest or str(twin_data.get("destination_country") or "").upper()
            resolved_origin = str(twin_data.get("origin_country") or resolved_origin).upper()
            origin_country_verified = bool(twin_data.get("origin_country_verified", True))
            shipment_source_docs = list(twin_data.get("source_documents") or [])
            if not shipment_date and twin_data.get("shipment_date"):
                resolved_date = date.fromisoformat(str(twin_data["shipment_date"])[:10])
        finally:
            conn.close()

    if not re.fullmatch(r"\d{8}", resolved_hs):
        raise ValueError("An exact 8-digit confirmed Indian HS code is required.")

    adapter = get_adapter_for_country(resolved_dest)
    if adapter is None:
        return {
            "destination_country": resolved_dest,
            "country_name": COUNTRY_NAMES.get(resolved_dest, resolved_dest),
            "customs_authority": None,
            "indian_hs_code": resolved_hs,
            "dest_tariff_code": None,
            "dest_tariff_description": None,
            "product_description": resolved_desc,
            "origin_country": resolved_origin,
            "shipment_date": resolved_date.isoformat(),
            "eligibility_status": "NEEDS_REVIEW",
            "trust_status": "NEEDS_REVIEW",
            "tariff_details": None,
            "reason": f"Destination '{resolved_dest}' is not yet registered in country_registry/countries.json.",
            "explanation": "Add a country entry and official manifest in backend/app/data/destination_rules/ to enable this corridor.",
            "required_permissions_and_certifications": [],
            "labelling_and_packaging_conditions": [],
            "india_origin_conditions": [],
            "citations": [],
            "official_sources_checked": [],
            "verification_status": "unverified",
            "last_retrieved_at": _now_iso(),
            "disclaimer": IMPORT_ELIGIBILITY_DISCLAIMER,
        }

    # 1. Adapter retrieval with TTL cache (bypassed when force_refresh=True or probe_live=False)
    desc_hash = hashlib.sha256(resolved_desc.lower().encode("utf-8")).hexdigest()[:10]
    docs_sig = ",".join(sorted(str(d.get("doc_type", "")) for d in shipment_source_docs))
    cache_key = f"{resolved_dest}::{resolved_hs}::{resolved_origin}::{resolved_date.isoformat()}::{desc_hash}::{docs_sig}"
    evidence: Optional[Dict[str, Any]] = None
    if probe_live and not force_refresh:
        evidence = _get_cached_evidence(cache_key, db_path=db_path)
    if evidence is None:
        if resolved_dest == "AE":
            evidence = adapter.fetch_official_evidence(
                indian_hs8=resolved_hs,
                product_description=resolved_desc,
                origin_country=resolved_origin,
                probe_live=probe_live,
                shipment_date=resolved_date.isoformat(),
            )
        else:
            evidence = adapter.fetch_official_evidence(
                indian_hs8=resolved_hs,
                product_description=resolved_desc,
                origin_country=resolved_origin,
                probe_live=probe_live,
            )
        if probe_live:
            _save_cached_evidence(cache_key, resolved_dest, resolved_hs, evidence, db_path=db_path)

    dest_tariff_code = evidence.get("dest_tariff_code")
    dest_tariff_desc = evidence.get("dest_tariff_description")
    tariff_ambiguous = bool(evidence.get("tariff_ambiguous"))
    tariff_candidates = evidence.get("tariff_candidates", [])
    tariff_details = evidence.get("tariff_details")
    official_sources_checked = evidence.get("official_sources_checked", [])
    citations: List[Dict[str, Any]] = list(evidence.get("citations", []))
    last_retrieved_at = evidence.get("retrieved_at") or _now_iso()

    # 2. Check stored/uploaded official documents effective on shipment_date
    docs = list_import_documents(dest_country=resolved_dest, indian_hs8=resolved_hs, db_path=db_path)
    effective_docs: List[Dict[str, Any]] = []
    for d in docs:
        eff_from = _parse_date(d.get("effective_from"))
        eff_to = _parse_date(d.get("effective_to"))
        if eff_from and resolved_date < eff_from:
            continue
        if eff_to and resolved_date > eff_to:
            continue
        effective_docs.append(d)

    verified_docs = [d for d in effective_docs if d.get("verification_status") == "verified"]

    perms: List[str] = []
    labelling: List[str] = []
    india_conds: List[str] = []
    adapter_eff_from_str = evidence.get("effective_from")
    for d in effective_docs:
        cit_ver = str(d.get("verification_status", "extracted_unverified"))
        page_label = d.get("page_or_section") or "1"
        if (
            cit_ver != "verified"
            and adapter_eff_from_str
            and d.get("effective_from")
            and str(d.get("effective_from")) != str(adapter_eff_from_str)
            and "119" in str(d.get("notification_no", ""))
        ):
            page_label = (
                f"{page_label} · DATE CONFLICT: unverified record says {d.get('effective_from')}, "
                f"official Cabinet Resolution 119/2024 Art. 3 specifies {adapter_eff_from_str}"
            )
        citations.append(
            {
                "document_id": d["id"],
                "document_title": d["document_title"],
                "issuing_authority": d["issuing_authority"],
                "notification_no": d["notification_no"],
                "source_url": d["source_url"],
                "page_or_section": page_label,
                "effective_from": d.get("effective_from"),
                "effective_to": d.get("effective_to"),
                "verification_status": cit_ver,
            }
        )
        # Only verified documents populate confirmed mandatory permissions/certifications
        if cit_ver == "verified":
            perms.extend(x for x in d["certifications"] + d["conditions"] if x not in perms)
            labelling.extend(x for x in d["labelling"] if x not in labelling)
            india_conds.extend(x for x in d["india_conditions"] if x not in india_conds)
        if not dest_tariff_code and d.get("dest_tariff_code"):
            dest_tariff_code = d["dest_tariff_code"]

    prohibited_doc = next((d for d in verified_docs if d["restriction_status"] == "PROHIBITED"), None)
    restricted_doc = next((d for d in verified_docs if d["restriction_status"] == "RESTRICTED"), None)
    allowed_doc = next((d for d in verified_docs if d["restriction_status"] == "ALLOWED"), None)

    adapter_eff_from = _parse_date(evidence.get("effective_from"))

    rules_checks: List[Dict[str, Any]] = []
    verification_summary: Optional[Dict[str, Any]] = None
    if resolved_dest == "US" and evidence.get("hts_lookup") is not None:
        usa_eval = evaluate_usa_rules(
            indian_hs8=resolved_hs,
            product_description=resolved_desc,
            origin_country=resolved_origin,
            shipment_date=resolved_date,
            hts_lookup=evidence["hts_lookup"],
            rag_clauses=evidence.get("rag_clauses") or [],
            effective_docs=effective_docs,
            origin_country_verified=origin_country_verified,
            shipment_source_docs=shipment_source_docs,
        )
        status = usa_eval["eligibility_status"]
        eligibility_decision = usa_eval["eligibility_decision"]
        trust_status = usa_eval["trust_status"]
        ver_status = usa_eval["verification_status"]
        reason = usa_eval["reason"]
        rules_checks = usa_eval["rules_checks"]
        verification_summary = usa_eval.get("verification_summary")
        explanation = (
            "Evaluated deterministically via USA Rules Engine using 2026HTSRev24 PDF tariff schedule, "
            "RAG-retrieved General Notes/GRI clauses, and verified regulatory records."
        )
    elif prohibited_doc:
        status: ImportEligibilityStatus = "PROHIBITED"
        eligibility_decision = "REJECTED"
        trust_status: SourceTrustStatus = "VERIFIED"
        reason = f"Explicit import prohibition found in {prohibited_doc['document_title']} ({prohibited_doc['notification_no']})."
        explanation = f"Import into {adapter.country_name} for HS {resolved_hs} is prohibited effective {prohibited_doc.get('effective_from') or 'current'}."
        ver_status = "verified"
    elif evidence.get("prohibited_from_tariff"):
        status = "PROHIBITED"
        eligibility_decision = "REJECTED"
        trust_status = "EXTRACTED_UNVERIFIED"
        reason = str(evidence.get("prohibition_detail") or f"Tariff schedule explicitly marks HS {resolved_hs} as PROHIBITED.")
        explanation = f"Official tariff annex marks this commodity as PROHIBITED for import into {adapter.country_name}."
        ver_status = "extracted_unverified"
    elif tariff_ambiguous:
        status = "NEEDS_REVIEW"
        eligibility_decision = "UNABLE_TO_DETERMINE"
        trust_status = "NEEDS_REVIEW"
        cand_list = ", ".join(
            str(c.get("gcc_hs12_formatted") or c.get("htsno") or c.get("code"))
            for c in tariff_candidates[:3]
        )
        reason = f"Multiple destination tariff classifications matched ({cand_list}); cannot map Indian HS {resolved_hs} unambiguously."
        explanation = "Confirm the exact destination tariff subheading before final eligibility determination."
        ver_status = "extracted_unverified" if dest_tariff_code else "unverified"
    elif adapter_eff_from and resolved_date < adapter_eff_from:
        status = "NEEDS_REVIEW"
        eligibility_decision = "UNABLE_TO_DETERMINE"
        trust_status = "NEEDS_REVIEW"
        reason = f"Shipment date {resolved_date.isoformat()} precedes current regulation effective date ({adapter_eff_from.isoformat()})."
        explanation = "An earlier historical tariff/regulation version applied on this shipment date; historical schedule verification is required."
        ver_status = "extracted_unverified"
    elif restricted_doc:
        status = "RESTRICTED"
        eligibility_decision = "CONDITIONAL"
        trust_status = "VERIFIED"
        reason = f"Conditional/restricted import under {restricted_doc['document_title']} ({restricted_doc['notification_no']})."
        explanation = (
            f"Import into {adapter.country_name} is permitted only if all listed permissions, certifications, "
            "and labelling conditions are satisfied."
        )
        ver_status = "verified"
    elif allowed_doc:
        status = "ALLOWED"
        eligibility_decision = "APPROVED"
        trust_status = "VERIFIED"
        reason = f"No import prohibition or restriction identified in verified official source ({allowed_doc['notification_no']})."
        explanation = (
            f"Checked official tariff & regulatory evidence for {adapter.country_name} on {resolved_date.isoformat()}. "
            "This does not guarantee customs clearance."
        )
        ver_status = "verified"
    else:
        status = "NEEDS_REVIEW"
        eligibility_decision = "UNABLE_TO_DETERMINE"
        trust_status = evidence.get("trust_status", "NEEDS_REVIEW")
        if effective_docs and not verified_docs:
            reason = "Official regulation record is 'extracted_unverified' and requires compliance verification."
            ver_status = "extracted_unverified"
        elif dest_tariff_code:
            reason = (
                f"Mapped to {adapter.country_name} tariff {dest_tariff_code}; tariff schedule retrieved ({trust_status}), "
                "but product-specific ministry/agency admissibility clearance is not yet independently verified."
            )
            ver_status = "extracted_unverified"
        else:
            reason = (
                f"Official portals checked ({trust_status}), but HS-specific import restriction & tariff JSON evidence "
                f"is unavailable for {adapter.country_name} (HS {resolved_hs}) on {resolved_date.isoformat()}."
            )
            ver_status = "unverified"
        explanation = (
            "Tariff duty availability or portal reachability (HTTP 200) does not confirm import admissibility. "
            "No identified restriction never automatically means ALLOWED."
        )

    superseded_note = None
    if evidence.get("superseded_2022_excluded"):
        superseded_note = (
            f"Excluded superseded 2022 tariff records ({evidence.get('superseded_resolution', 'Cabinet Resolution No. (17) of 2022')}); "
            f"using Cabinet Resolution No. (119) of 2024 effective {evidence.get('effective_from', '2025-01-01')}."
        )

    return {
        "destination_country": resolved_dest,
        "country_name": adapter.country_name,
        "customs_authority": adapter.manifest.get("customs_authority"),
        "indian_hs_code": resolved_hs,
        "dest_tariff_code": dest_tariff_code,
        "dest_tariff_description": dest_tariff_desc,
        "product_description": resolved_desc,
        "origin_country": resolved_origin,
        "shipment_date": resolved_date.isoformat(),
        "eligibility_status": status,
        "eligibility_decision": eligibility_decision,
        "superseded_note": superseded_note,
        "trust_status": trust_status,
        "tariff_details": tariff_details,
        "reason": reason,
        "explanation": explanation,
        "required_permissions_and_certifications": perms,
        "labelling_and_packaging_conditions": labelling,
        "india_origin_conditions": india_conds,
        "citations": citations,
        "rag_clauses": evidence.get("rag_clauses") or [],
        "rules_checks": rules_checks,
        "verification_summary": verification_summary,
        "official_sources_checked": official_sources_checked,
        "verification_status": ver_status,
        "last_retrieved_at": last_retrieved_at,
        "disclaimer": IMPORT_ELIGIBILITY_DISCLAIMER,
    }
