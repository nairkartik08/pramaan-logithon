"""Dynamic Country Source Registry & Official Compliance Adapters."""

import json
import re
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

from app.config import settings
from app.services.uae_ingestion import ingest_uae_documents, lookup_uae_tariff
from app.services.usa_ingestion import ingest_usa_documents, lookup_usa_tariff, retrieve_usa_rag_clauses

DEST_RULES_DIR = settings.DATA_DIR / "destination_rules"
REGISTRY_PATH = DEST_RULES_DIR / "country_registry" / "countries.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_country_registry(registry_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Load enabled countries and their official manifests without hardcoding country lists."""
    target = registry_path or REGISTRY_PATH
    if not target.exists():
        return []
    reg = json.loads(target.read_text(encoding="utf-8"))
    base_dir = target.parent.parent
    items: List[Dict[str, Any]] = []
    for entry in reg.get("countries", []):
        if not entry.get("enabled", True):
            continue
        manifest_file = base_dir / str(entry.get("manifest_path", ""))
        manifest: Dict[str, Any] = {}
        if manifest_file.exists():
            try:
                manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
            except Exception:
                manifest = {}
        items.append({**entry, "manifest": manifest})
    return items


def _probe_http_portal(name: str, url: str) -> Dict[str, Any]:
    try:
        resp = requests.get(
            url,
            timeout=6,
            headers={"User-Agent": "Mozilla/5.0 PRAMAAN-GlobalCompliance/1.0"},
        )
        ok = resp.status_code in (200, 202)
        if resp.status_code in (401, 403):
            return {
                "name": name,
                "url": url,
                "accessed_live": False,
                "http_status": resp.status_code,
                "access_status": f"ACCESS_DENIED (HTTP {resp.status_code})",
                "data_retrieval_status": "ACCESS_DENIED",
                "trust_status": "SOURCE_UNAVAILABLE",
                "last_successful_retrieval": None,
                "error_details": f"Portal returned HTTP {resp.status_code} (Access Denied). Using locally stored official PDFs instead.",
                "note": f"ACCESS_DENIED: Portal returned HTTP {resp.status_code}.",
            }
        return {
            "name": name,
            "url": url,
            "accessed_live": ok,
            "http_status": resp.status_code,
            "access_status": f"HTTP {resp.status_code}" if ok else f"HTTP {resp.status_code}",
            "data_retrieval_status": "HTML_PORTAL_ONLY_NO_STRUCTURED_API" if ok else "SOURCE_UNAVAILABLE",
            "trust_status": "NEEDS_REVIEW" if ok else "SOURCE_UNAVAILABLE",
            "last_successful_retrieval": None,
            "error_details": None if ok else f"Portal returned HTTP {resp.status_code}.",
            "note": (
                f"Official portal reachable (HTTP {resp.status_code}; HTML reference without open HS-measure JSON API — not treated as retrieved tariff data)."
                if ok
                else f"Portal returned HTTP {resp.status_code}."
            ),
        }
    except Exception as exc:
        return {
            "name": name,
            "url": url,
            "accessed_live": False,
            "http_status": None,
            "access_status": "UNREACHABLE",
            "data_retrieval_status": "FAILED",
            "trust_status": "SOURCE_UNAVAILABLE",
            "last_successful_retrieval": None,
            "error_details": f"Portal unreachable: {type(exc).__name__}",
            "note": f"Portal unreachable: {type(exc).__name__}",
        }


class CountryComplianceAdapter(ABC):
    """Base adapter for retrieving official destination tariff, restriction, and regulatory evidence."""

    def __init__(self, iso_code: str, country_name: str, manifest: Dict[str, Any]):
        self.iso_code = iso_code.upper()
        self.country_name = country_name
        self.manifest = manifest

    @abstractmethod
    def fetch_official_evidence(
        self,
        indian_hs8: str,
        product_description: str,
        origin_country: str,
        probe_live: bool = True,
        shipment_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Retrieve tariff mapping, duty details, regulatory hits, and source checks."""


class UaeComplianceAdapter(CountryComplianceAdapter):
    def fetch_official_evidence(
        self,
        indian_hs8: str,
        product_description: str,
        origin_country: str,
        probe_live: bool = True,
        shipment_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        uae_lookup = lookup_uae_tariff(
            indian_hs8,
            product_description,
            shipment_date=shipment_date,
        )
        sources_checked: List[Dict[str, Any]] = []
        for src in self.manifest.get("official_sources", []):
            if probe_live:
                sources_checked.append(_probe_http_portal(src["source_name"], src["url"]))
            else:
                sources_checked.append({
                    "name": src["source_name"], "url": src["url"],
                    "accessed_live": False, "http_status": None,
                    "trust_status": "NEEDS_REVIEW", "note": "Live probing skipped.",
                })

        matched = bool(uae_lookup.get("matched"))
        cands = uae_lookup.get("candidates", [])
        top = cands[0] if cands else None
        res_meta = uae_lookup.get("resolution") or {}

        tariff_details = None
        if top:
            tariff_details = {
                "standard_duty_rate": top.get("duty_rate"),
                "duty_basis": top.get("unit", "VALUE"),
                "duty_type": "Ad valorem" if "%" in str(top.get("duty_rate", "")) else "Special/Prohibited",
                "duty_verification_status": "EXTRACTED_UNVERIFIED",
                "duty_source": f"{top.get('source_document', 'gcc_tariff_annex_2024.pdf')} (Page {top.get('page_number', '?')})",
                "preferential_duty_rate": "Unverified (requires official India-UAE CEPA Annex 2A & Rules of Origin verification)" if origin_country == "IN" and not top.get("prohibited") else None,
                "trade_agreement": "India-UAE CEPA (Unverified)" if origin_country == "IN" else "MFN",
                "rules_of_origin_note": "Preferential CEPA rate & PSR (e.g. CTH/RVC) are not yet verified against official DGFT/UAE Customs schedules." if origin_country == "IN" else None,
                "vat_or_import_tax": "Not verified (UAE Federal Tax Authority VAT schedule not ingested)",
                "vat_verification_status": "UNVERIFIED",
            }

        citations = []
        if matched:
            for cand in cands[:3]:
                citations.append({
                    "document_id": "UAE-GCC-ANNEX-2024",
                    "document_title": f"GCC Integrated Customs Tariff Annex ({res_meta.get('resolution_no', 'Cabinet Resolution No. (119) of 2024')})",
                    "issuing_authority": "UAE Cabinet / Federal ICP",
                    "notification_no": res_meta.get("resolution_no", "Cabinet Resolution No. (119) of 2024"),
                    "source_url": "https://uaelegislation.gov.ae/en/legislations/2705/regulations",
                    "page_or_section": f"Page {cand['page_number']} · GCC HS {cand['gcc_hs12_formatted']} ({cand['duty_rate']})",
                    "effective_from": res_meta.get("effective_from", "2025-01-01"),
                    "effective_to": None,
                    "verification_status": "EXTRACTED_UNVERIFIED",
                })

        return {
            "dest_tariff_code": top["gcc_hs12_formatted"] if top else None,
            "dest_tariff_description": f"{top['description']} (Duty: {top['duty_rate']}, Unit: {top['unit']})" if top else None,
            "tariff_ambiguous": bool(uae_lookup.get("ambiguous")),
            "tariff_candidates": cands,
            "tariff_details": tariff_details,
            "effective_from": res_meta.get("effective_from", "2025-01-01"),
            "superseded_2022_excluded": bool(not shipment_date or shipment_date[:10] >= "2025-01-01"),
            "superseded_resolution": res_meta.get("repeals", "Cabinet Resolution No. (17) of 2022"),
            "prohibited_from_tariff": bool(top and top.get("prohibited")),
            "prohibition_detail": (
                f"GCC Tariff Annex (p.{top['page_number']}) marks {top['gcc_hs12_formatted']} as PROHIBITED."
                if (top and top.get("prohibited")) else None
            ),
            "official_sources_checked": sources_checked,
            "citations": citations,
            "trust_status": "EXTRACTED_UNVERIFIED" if matched else "NEEDS_REVIEW",
            "retrieved_at": _now_iso(),
        }


class UsaComplianceAdapter(CountryComplianceAdapter):
    def fetch_official_evidence(
        self,
        indian_hs8: str,
        product_description: str,
        origin_country: str,
        probe_live: bool = True,
        shipment_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        hs6 = indian_hs8[:6]
        sources_checked: List[Dict[str, Any]] = []
        citations: List[Dict[str, Any]] = []

        # 1. Local official 2026HTSRev24 PDF tariff lookup & RAG retrieval
        hts_lookup = lookup_usa_tariff(indian_hs8, product_description)
        rag_clauses = retrieve_usa_rag_clauses(indian_hs8, product_description, origin_country, top_k=5)
        local_cands = hts_lookup.get("candidates", [])
        candidates: List[Dict[str, Any]] = list(local_cands)
        ambiguous = bool(hts_lookup.get("ambiguous"))
        effective_from = hts_lookup.get("effective_from")

        for idx, cand in enumerate(local_cands[:3]):
            page_tag = cand.get("page_number")
            doc_suffix = f"p{page_tag}-{idx}" if page_tag is not None else f"{idx}"
            citations.append({
                "document_id": f"USA-HTS-{cand.get('hs8', 'DOC')}-{doc_suffix}",
                "document_title": f"Harmonized Tariff Schedule ({hts_lookup.get('revision', '2026 Revision 24')})",
                "issuing_authority": "U.S. International Trade Commission (USITC)",
                "notification_no": f"HTS {cand.get('hts_code')}",
                "source_url": "https://hts.usitc.gov/",
                "page_or_section": f"Page {cand.get('page_number')} · HTS {cand.get('hts_code')} (General: {cand.get('duty_rate', 'N/A')})",
                "effective_from": effective_from,
                "effective_to": None,
                "verification_status": "EXTRACTED_UNVERIFIED",
            })

        for cl in rag_clauses[:3]:
            if cl.get("document_name") == "2026HTSRev24.pdf" and local_cands:
                continue
            citations.append({
                "document_id": cl["chunk_id"],
                "document_title": cl["document_name"],
                "issuing_authority": "U.S. International Trade Commission (USITC)",
                "notification_no": f"HTS {cl.get('hs_code') or ('Ch.' + str(cl.get('chapter') or 'General'))}",
                "source_url": "https://hts.usitc.gov/",
                "page_or_section": f"Page {cl['page_number']} ({cl.get('chunk_role', 'clause')})",
                "effective_from": cl.get("effective_date"),
                "effective_to": None,
                "verification_status": cl.get("verification_status", "EXTRACTED_UNVERIFIED"),
            })

        # 2. Live USITC / Federal Register / CBP checks when probe_live=True
        live_cands: List[Dict[str, Any]] = []
        if not probe_live:
            for src in self.manifest.get("import_restriction_sources", []):
                sources_checked.append({
                    "name": src["name"], "url": src["url"],
                    "accessed_live": False, "http_status": None,
                    "trust_status": "NEEDS_REVIEW", "note": "Live probing skipped.",
                })
        else:
            usitc_url = f"https://hts.usitc.gov/reststop/search?keyword={hs6}"
            try:
                r = requests.get(usitc_url, timeout=8, headers={"User-Agent": "PRAMAAN-GlobalCompliance/1.0"})
                if r.status_code == 200 and isinstance(r.json(), list):
                    items = r.json()
                    exact = [i for i in items if re.sub(r"\D", "", str(i.get("htsno", ""))).startswith(indian_hs8)]
                    hs6_list = [i for i in items if re.sub(r"\D", "", str(i.get("htsno", ""))).startswith(hs6)]
                    live_cands = (exact or hs6_list)[:5]
                    sources_checked.append({
                        "name": "USITC Harmonized Tariff Schedule REST API",
                        "url": usitc_url, "accessed_live": True, "http_status": 200,
                        "trust_status": "DATA_RETRIEVED" if live_cands else "SOURCE_ACCESSIBLE",
                        "note": f"Retrieved {len(live_cands)} live HTS line(s).",
                    })
                else:
                    sources_checked.append({
                        "name": "USITC Harmonized Tariff Schedule REST API",
                        "url": usitc_url, "accessed_live": False, "http_status": r.status_code,
                        "trust_status": "NEEDS_REVIEW", "note": f"USITC returned HTTP {r.status_code}.",
                    })
            except Exception as exc:
                sources_checked.append({
                    "name": "USITC Harmonized Tariff Schedule REST API",
                    "url": usitc_url, "accessed_live": False, "http_status": None,
                    "trust_status": "NEEDS_REVIEW", "note": f"USITC error: {type(exc).__name__}",
                })

            term = "+".join(re.findall(r"[a-zA-Z]{3,}", product_description or "import")[:3]) or hs6
            fr_url = f"https://www.federalregister.gov/api/v1/documents.json?conditions[term]={term}&per_page=2"
            try:
                fr = requests.get(fr_url, timeout=6, headers={"User-Agent": "PRAMAAN-GlobalCompliance/1.0"})
                if fr.status_code == 200:
                    docs = fr.json().get("results", [])
                    sources_checked.append({
                        "name": "Federal Register API", "url": fr_url, "accessed_live": True, "http_status": 200,
                        "trust_status": "DATA_RETRIEVED" if docs else "SOURCE_ACCESSIBLE",
                        "note": f"Retrieved {len(docs)} Federal Register notice(s) for '{term}'.",
                    })
                    for d in docs[:2]:
                        citations.append({
                            "document_id": f"FR-{d.get('document_number', 'DOC')}",
                            "document_title": d.get("title", "Federal Register Notice"),
                            "issuing_authority": ", ".join(a.get("name", "") for a in d.get("agencies", [])) or "U.S. Federal Agency",
                            "notification_no": d.get("document_number", ""),
                            "source_url": d.get("html_url", fr_url),
                            "page_or_section": d.get("type", "Notice"),
                            "effective_from": d.get("publication_date"),
                            "effective_to": None,
                            "verification_status": "EXTRACTED_UNVERIFIED",
                        })
            except Exception as exc:
                sources_checked.append({"name": "Federal Register API", "url": fr_url, "accessed_live": False, "http_status": None, "trust_status": "NEEDS_REVIEW", "note": str(exc)})

            sources_checked.append(_probe_http_portal("U.S. Customs and Border Protection (CBP)", "https://www.cbp.gov/"))

        if not candidates and live_cands:
            candidates = live_cands
            distinct8 = {re.sub(r"\D", "", str(c.get("htsno", "")))[:8] for c in candidates if c.get("htsno")}
            ambiguous = len(distinct8) > 1

        top = candidates[0] if candidates else None
        tariff_details = None
        if top:
            code_str = top.get("hts_code") or top.get("htsno")
            rate_str = top.get("duty_rate") or top.get("general") or "See HTS"
            special_str = top.get("special_rate") or top.get("special")
            unit_str = top.get("unit") or "See HTS"
            src_doc = top.get("source_document") or "USITC HTS"
            src_page = top.get("page_number")
            chap = str(top.get("chapter") or (indian_hs8[:2] if indian_hs8 else ""))
            tariff_details = {
                "standard_duty_rate": rate_str,
                "duty_basis": unit_str,
                "duty_type": "MFN General Rate",
                "duty_verification_status": "EXTRACTED_UNVERIFIED",
                "duty_source": f"{src_doc} (Page {src_page})" if src_page else src_doc,
                "preferential_duty_rate": f"Not applicable for {origin_country} (Special: {special_str})" if special_str else "None (No active India-US FTA)",
                "trade_agreement": "MFN (No active India-US FTA)",
                "rules_of_origin_note": "19 CFR 134 country-of-origin marking applies; origin must be verified.",
                "vat_or_import_tax": "Not verified (US CBP MPF / state tax schedule not ingested)",
                "vat_verification_status": "UNVERIFIED",
                "additional_measures": (
                    f"Chapter {chap} iron/steel/aluminum: check Chapter 99 Section 232 additional duties/exclusions."
                    if chap in {"72", "73", "76"}
                    else top.get("other")
                ),
            }

        return {
            "dest_tariff_code": (top.get("hts_code") or top.get("htsno")) if top else None,
            "dest_tariff_description": top.get("description") if top else None,
            "tariff_ambiguous": ambiguous,
            "tariff_candidates": candidates,
            "tariff_details": tariff_details,
            "effective_from": effective_from,
            "prohibited_from_tariff": False,
            "prohibition_detail": None,
            "official_sources_checked": sources_checked,
            "citations": citations,
            "hts_lookup": hts_lookup,
            "rag_clauses": rag_clauses,
            "trust_status": "EXTRACTED_UNVERIFIED" if top else "NEEDS_REVIEW",
            "retrieved_at": _now_iso(),
        }


class UkComplianceAdapter(CountryComplianceAdapter):
    def fetch_official_evidence(
        self,
        indian_hs8: str,
        product_description: str,
        origin_country: str,
        probe_live: bool = True,
    ) -> Dict[str, Any]:
        hs6 = indian_hs8[:6]
        sources_checked: List[Dict[str, Any]] = []
        citations: List[Dict[str, Any]] = []
        dest_code: Optional[str] = None
        dest_desc: Optional[str] = None
        tariff_details = None

        if not probe_live:
            for src in self.manifest.get("import_restriction_sources", []):
                sources_checked.append({
                    "name": src["name"], "url": src["url"],
                    "accessed_live": False, "http_status": None,
                    "trust_status": "NEEDS_REVIEW", "note": "Live probing skipped.",
                })
            return {
                "dest_tariff_code": None, "dest_tariff_description": None,
                "tariff_ambiguous": False, "tariff_candidates": [],
                "tariff_details": None, "effective_from": None,
                "prohibited_from_tariff": False, "prohibition_detail": None,
                "official_sources_checked": sources_checked, "citations": citations,
                "trust_status": "NEEDS_REVIEW", "retrieved_at": _now_iso(),
            }

        search_url = f"https://www.trade-tariff.service.gov.uk/api/v2/search?q={hs6}"
        try:
            sr = requests.get(search_url, timeout=8, headers={"User-Agent": "PRAMAAN-GlobalCompliance/1.0"})
            if sr.status_code == 200:
                sdata = sr.json().get("data", {})
                entry = (sdata.get("attributes") or {}).get("entry") or {}
                endpoint = entry.get("endpoint")
                entry_id = entry.get("id")
                if endpoint and entry_id:
                    detail_url = f"https://www.trade-tariff.service.gov.uk/api/v2/{endpoint}/{entry_id}"
                    dr = requests.get(detail_url, timeout=8, headers={"User-Agent": "PRAMAAN-GlobalCompliance/1.0"})
                    if dr.status_code == 200:
                        djson = dr.json()
                        attrs = (djson.get("data") or {}).get("attributes") or {}
                        dest_code = attrs.get("goods_nomenclature_item_id") or entry_id
                        dest_desc = attrs.get("description_plain") or attrs.get("description")
                        tariff_details = {
                            "standard_duty_rate": "See UK Global Tariff measures on subheading",
                            "duty_basis": "Ad valorem / Specific per UK Trade Tariff",
                            "duty_type": "UK Global Tariff (UKGT)",
                            "preferential_duty_rate": "Check UK Developing Countries Trading Scheme (DCTS) for India" if origin_country == "IN" else None,
                            "trade_agreement": "UK DCTS / MFN",
                            "rules_of_origin_note": "UK DCTS Rules of Origin apply if claiming preferential rate.",
                            "vat_or_import_tax": "20% UK Standard VAT (unless zero-rated/exempt)",
                        }
                        citations.append({
                            "document_id": f"UKTT-{dest_code}",
                            "document_title": "UK Trade Tariff (HM Revenue & Customs)",
                            "issuing_authority": "HMRC / Department for Business and Trade",
                            "notification_no": f"UK Commodity/Subheading {dest_code}",
                            "source_url": f"https://www.trade-tariff.service.gov.uk/subheadings/{entry_id}",
                            "page_or_section": f"Subheading {dest_code}",
                            "effective_from": (attrs.get("validity_start_date") or "")[:10] or None,
                            "effective_to": (attrs.get("validity_end_date") or "")[:10] or None,
                            "verification_status": "EXTRACTED_UNVERIFIED",
                        })
                sources_checked.append({
                    "name": "UK Trade Tariff API v2", "url": search_url,
                    "accessed_live": True, "http_status": 200,
                    "trust_status": "DATA_RETRIEVED" if dest_code else "SOURCE_ACCESSIBLE",
                    "note": f"Mapped HS6 {hs6} -> UK {dest_code}" if dest_code else "Search returned no exact subheading.",
                })
            else:
                sources_checked.append({
                    "name": "UK Trade Tariff API v2", "url": search_url,
                    "accessed_live": False, "http_status": sr.status_code,
                    "trust_status": "NEEDS_REVIEW", "note": f"HTTP {sr.status_code}",
                })
        except Exception as exc:
            sources_checked.append({
                "name": "UK Trade Tariff API v2", "url": search_url,
                "accessed_live": False, "http_status": None,
                "trust_status": "NEEDS_REVIEW", "note": str(exc),
            })

        sources_checked.append(_probe_http_portal("UK Legislation", "https://www.legislation.gov.uk/"))
        return {
            "dest_tariff_code": dest_code,
            "dest_tariff_description": dest_desc,
            "tariff_ambiguous": False,
            "tariff_candidates": [{"code": dest_code, "description": dest_desc}] if dest_code else [],
            "tariff_details": tariff_details,
            "effective_from": None,
            "prohibited_from_tariff": False,
            "prohibition_detail": None,
            "official_sources_checked": sources_checked,
            "citations": citations,
            "trust_status": "EXTRACTED_UNVERIFIED" if dest_code else "NEEDS_REVIEW",
            "retrieved_at": _now_iso(),
        }


class PortalOnlyRegistryAdapter(CountryComplianceAdapter):
    """Reusable adapter for countries whose official portals are HTML-only (DE/EU, SG, or new countries)."""

    def fetch_official_evidence(
        self,
        indian_hs8: str,
        product_description: str,
        origin_country: str,
        probe_live: bool = True,
    ) -> Dict[str, Any]:
        sources_checked: List[Dict[str, Any]] = []
        for src in self.manifest.get("import_restriction_sources", []):
            if probe_live:
                sources_checked.append(_probe_http_portal(src["name"], src["url"]))
            else:
                sources_checked.append({
                    "name": src["name"], "url": src["url"],
                    "accessed_live": False, "http_status": None,
                    "trust_status": "NEEDS_REVIEW", "note": "Live probing skipped.",
                })
        return {
            "dest_tariff_code": None,
            "dest_tariff_description": None,
            "tariff_ambiguous": False,
            "tariff_candidates": [],
            "tariff_details": None,
            "effective_from": None,
            "prohibited_from_tariff": False,
            "prohibition_detail": None,
            "official_sources_checked": sources_checked,
            "citations": [],
            "trust_status": "SOURCE_ACCESSIBLE" if any(s["accessed_live"] for s in sources_checked) else "NEEDS_REVIEW",
            "retrieved_at": _now_iso(),
        }


def get_adapter_for_country(
    iso_code: str,
    registry_path: Optional[Path] = None,
) -> Optional[CountryComplianceAdapter]:
    code = (iso_code or "").strip().upper()
    for entry in load_country_registry(registry_path=registry_path):
        if entry["iso_code"].upper() == code:
            adapter_key = entry.get("adapter", "portal")
            name = entry.get("country_name", code)
            manifest = entry.get("manifest", {})
            if adapter_key == "uae":
                return UaeComplianceAdapter(code, name, manifest)
            if adapter_key == "usa":
                return UsaComplianceAdapter(code, name, manifest)
            if adapter_key == "uk":
                return UkComplianceAdapter(code, name, manifest)
            return PortalOnlyRegistryAdapter(code, name, manifest)
    return None


def get_country_source_status(
    iso_code: str,
    probe_live: bool = False,
    registry_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Return structured automatic source & document ingestion status for a destination country."""
    code = (iso_code or "").strip().upper()
    if code == "AE":
        ingest_uae_documents()
    elif code == "US":
        ingest_usa_documents()
    entry = next(
        (e for e in load_country_registry(registry_path=registry_path) if e["iso_code"].upper() == code),
        None,
    )
    if not entry:
        return {"destination_country": code, "sources": [], "summary": {"total_records": 0, "documents_ingested": 0}}

    manifest = entry.get("manifest", {})
    rows: List[Dict[str, Any]] = []
    total_records = 0

    # 1. Local official documents (e.g. UAE/documents/*.pdf)
    for doc in manifest.get("documents", []):
        recs = int(doc.get("records_extracted") or 0)
        total_records += recs
        errs = doc.get("errors") or []
        rows.append({
            "source_name": doc.get("filename", "Local Official PDF"),
            "issuing_authority": doc.get("issuing_authority", manifest.get("customs_authority", "Customs Authority")),
            "source_type": f"local_official_pdf ({doc.get('role', 'document')})",
            "url": doc.get("source_url"),
            "access_status": "LOCAL_STORAGE",
            "data_retrieval_status": "LOCAL_PDF_INGESTED" if int(doc.get("pages_extracted") or 0) > 0 else "EXTRACTION_FAILED",
            "last_successful_retrieval": manifest.get("generated_at"),
            "records_extracted": recs,
            "verification_status": str(doc.get("verification_status", "EXTRACTED_UNVERIFIED")).upper(),
            "error_details": "; ".join(errs) if errs else None,
            "effective_from": doc.get("effective_from"),
            "effective_to": doc.get("effective_to"),
            "sha256": doc.get("sha256"),
        })

    # 2. Remote official sources from manifest
    remote_sources = manifest.get("official_sources") or manifest.get("import_restriction_sources") or []
    for src in remote_sources:
        name = src.get("source_name") or src.get("name") or "Official Source"
        url = src.get("url")
        authority = src.get("issuing_authority") or manifest.get("customs_authority") or "Government Authority"
        src_type = src.get("source_type") or "official_portal"
        if probe_live and url:
            probe = _probe_http_portal(name, url)
            is_local_ref = src.get("retrieval_status") == "local_official_pdf_ingested"
            err_msg = probe.get("error_details")
            if is_local_ref and err_msg:
                err_msg = f"{err_msg} ({total_records} records indexed from {len(manifest.get('documents', []))} local official PDFs above.)"
            rows.append({
                "source_name": name,
                "issuing_authority": authority,
                "source_type": src_type,
                "url": url,
                "access_status": probe.get("access_status", "UNKNOWN"),
                "data_retrieval_status": probe.get("data_retrieval_status", "NEEDS_REVIEW"),
                "last_successful_retrieval": probe.get("last_successful_retrieval"),
                "records_extracted": 0,
                "verification_status": probe.get("trust_status", "NEEDS_REVIEW"),
                "error_details": err_msg,
            })
        else:
            cached_status = src.get("retrieval_status", "not_probed_yet")
            is_local_ref = cached_status == "local_official_pdf_ingested"
            rows.append({
                "source_name": name,
                "issuing_authority": authority,
                "source_type": src_type,
                "url": url,
                "access_status": "NOT_PROBED_YET" if not is_local_ref else "LOCAL_PDF_BACKUP",
                "data_retrieval_status": "HTML_PORTAL_REFERENCE" if not is_local_ref else "LOCAL_PDF_INGESTED",
                "last_successful_retrieval": manifest.get("generated_at") if is_local_ref else None,
                "records_extracted": 0,
                "verification_status": "NEEDS_REVIEW",
                "error_details": None,
            })

    return {
        "destination_country": code,
        "country_name": entry.get("country_name", code),
        "sources": rows,
        "summary": {
            "documents_ingested": len(manifest.get("documents", [])),
            "total_records": total_records,
            "last_ingested_at": manifest.get("generated_at"),
        },
    }
