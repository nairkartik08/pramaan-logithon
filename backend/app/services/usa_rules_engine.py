"""Deterministic USA Destination Compliance Rules Engine.

RAG retrieves traceable evidence from ingested USITC HTS & regulatory PDFs;
this Rules Engine evaluates that evidence deterministically to produce:
APPROVED | REJECTED | CONDITIONAL | UNABLE_TO_DETERMINE.
"""

from datetime import date
from typing import Any, Dict, List, Optional


def evaluate_usa_rules(
    indian_hs8: str,
    product_description: str,
    origin_country: str,
    shipment_date: date,
    hts_lookup: Dict[str, Any],
    rag_clauses: List[Dict[str, Any]],
    effective_docs: List[Dict[str, Any]],
    origin_country_verified: bool = True,
    shipment_source_docs: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Evaluate USA import compliance deterministically from tariff + RAG + verified documents."""
    checks: List[Dict[str, Any]] = []
    candidates = hts_lookup.get("candidates", [])
    top = candidates[0] if candidates else None
    ambiguous = bool(hts_lookup.get("ambiguous"))
    eff_from_str = hts_lookup.get("effective_from")
    revision = hts_lookup.get("revision") or "2026 Revision 24"

    # 1. HS Classification Validity
    if not top:
        checks.append({
            "rule": "HS Classification Validity",
            "status": "MISSING",
            "detail": f"No matching US HTS subheading found for Indian HS {indian_hs8} in {revision}.",
        })
    elif ambiguous:
        c_list = ", ".join(c.get("hts_code", "") for c in candidates[:3])
        checks.append({
            "rule": "HS Classification Validity",
            "status": "AMBIGUOUS",
            "detail": f"Multiple US HTS subheadings matched ({c_list}); GRI classification confirmation required.",
        })
    else:
        checks.append({
            "rule": "HS Classification Validity",
            "status": "MATCHED_UNVERIFIED" if top.get("verification_status") != "VERIFIED" else "PASS",
            "detail": f"Mapped Indian HS {indian_hs8} to US HTS {top['hts_code']} ({top.get('description', '')}) [{top.get('source_document')} p.{top.get('page_number')}].",
        })

    # 2. Effective Date & Revision Check
    date_outdated = False
    if eff_from_str:
        try:
            eff_date = date.fromisoformat(str(eff_from_str)[:10])
            if shipment_date < eff_date:
                date_outdated = True
                checks.append({
                    "rule": "Effective Date & HTS Revision",
                    "status": "OUTDATED_REVISION_CONFLICT",
                    "detail": f"Shipment date {shipment_date.isoformat()} precedes {revision} date ({eff_date.isoformat()}). Earlier 2026 HTS revision must be checked.",
                })
            else:
                checks.append({
                    "rule": "Effective Date & HTS Revision",
                    "status": "PASS",
                    "detail": f"{revision} ({eff_date.isoformat()}) is applicable on shipment date {shipment_date.isoformat()}.",
                })
        except ValueError:
            pass

    # 3. Applicable US Customs Duty & Special Programs
    if top:
        origin_up = (origin_country or "IN").strip().upper()
        special_note = (
            "India is not an active US FTA partner or active GSP beneficiary; MFN General Rate applies."
            if origin_up == "IN"
            else f"Special rate eligibility depends on verified {origin_up} origin and US FTA/GSP program status."
        )
        checks.append({
            "rule": "Applicable US Customs Duty",
            "status": top.get("verification_status", "EXTRACTED_UNVERIFIED"),
            "detail": f"General Rate: {top.get('duty_rate', 'UNKNOWN')} per {top.get('unit', 'HTS')}; Special: {top.get('special_rate') or 'None'}; Col 2: {top.get('col2_rate') or 'N/A'}. {special_note}",
        })

    # 4. General Notes & General Rules of Interpretation (GRI)
    gn_hits = [c for c in rag_clauses if c.get("chunk_role") in ("general_notes", "general_rules_of_interpretation")]
    checks.append({
        "rule": "General Notes & GRI",
        "status": "EVIDENCE_RETRIEVED" if gn_hits else "NO_SPECIFIC_NOTE_HIT",
        "detail": (
            f"Retrieved {len(gn_hits)} General Notes / GRI clause(s) (e.g., {gn_hits[0]['document_name']} p.{gn_hits[0]['page_number']})."
            if gn_hits
            else "No chapter-specific General Note override matched; standard GRI 1 classification applies."
        ),
    })

    uploaded_by_type = {
        str(d.get("doc_type", "")).strip().lower(): str(d.get("original_filename", "uploaded.pdf"))
        for d in (shipment_source_docs or [])
        if d.get("doc_type")
    }

    # 5. Country-of-Origin & 19 CFR 134 Marking
    marking_file = uploaded_by_type.get("country_of_origin_marking_evidence")
    if marking_file and origin_country_verified:
        checks.append({
            "rule": "Country-of-Origin & 19 CFR 134 Marking",
            "status": "EVIDENCE_UPLOADED",
            "detail": f"Origin {origin_country.upper()} verified with marking evidence ({marking_file}) per 19 CFR 134.",
        })
    else:
        checks.append({
            "rule": "Country-of-Origin & 19 CFR 134 Marking",
            "status": "NEEDS_REVIEW" if not marking_file else "ORIGIN_UNVERIFIED",
            "detail": (
                f"Origin {origin_country.upper()} requires Country of Origin Marking Evidence PDF per 19 CFR 134 ('Made in {origin_country.upper()}')."
                if origin_country_verified
                else f"Origin country ({origin_country.upper()}) is not verified; cannot assume origin qualification."
            ),
        })

    # 6. Additional Duties (Chapter 99 / Change Record)
    chap = indian_hs8[:2] if len(indian_hs8) >= 2 else ""
    if chap in {"72", "73", "76"}:
        checks.append({
            "rule": "Additional Duties (Chapter 99 / Section 232)",
            "status": "NEEDS_REVIEW",
            "detail": f"Chapter {chap} iron/steel/aluminum articles may be subject to Chapter 99 Section 232 additional duties/exclusions (see Change Record_2026HTSRev24.pdf Ch. 99); verify applicable subheadings before entry.",
        })
    else:
        checks.append({
            "rule": "Additional Duties (Chapter 99)",
            "status": "NEEDS_REVIEW",
            "detail": "Check HTS Chapter 99 proclamations/notices for any product- or origin-specific surcharges.",
        })

    # 7. Supporting Product & Manufacturer Evidence (Tech Spec + Manufacturer Declaration)
    tech_file = uploaded_by_type.get("product_technical_specification")
    mfg_file = uploaded_by_type.get("manufacturer_declaration")
    if tech_file and mfg_file:
        checks.append({
            "rule": "Product Technical & Manufacturer Evidence",
            "status": "EVIDENCE_UPLOADED",
            "detail": f"Attached {tech_file} and {mfg_file} for HTS specification & manufacturer compliance review.",
        })
    else:
        missing_supp = [
            name for key, name in (
                ("product_technical_specification", "Product Technical Specification"),
                ("manufacturer_declaration", "Manufacturer Declaration"),
            )
            if key not in uploaded_by_type
        ]
        checks.append({
            "rule": "Product Technical & Manufacturer Evidence",
            "status": "PENDING_EVIDENCE",
            "detail": f"Missing supporting PDF(s): {', '.join(missing_supp)}.",
        })

    # 8. Transport & Commercial Clearance Docs (Invoice, Packing List, Bill of Lading)
    inv_file = uploaded_by_type.get("commercial_invoice")
    pl_file = uploaded_by_type.get("packing_list")
    bol_file = uploaded_by_type.get("bill_of_lading")
    if inv_file and pl_file and bol_file:
        checks.append({
            "rule": "Commercial & Transport Docs (CI, PL, BoL)",
            "status": "EVIDENCE_UPLOADED",
            "detail": f"All 3 transport/commercial PDFs attached ({inv_file}, {pl_file}, {bol_file}).",
        })
    else:
        missing_tr = [
            name for key, name in (
                ("commercial_invoice", "Commercial Invoice"),
                ("packing_list", "Packing List"),
                ("bill_of_lading", "Bill of Lading"),
            )
            if key not in uploaded_by_type
        ]
        checks.append({
            "rule": "Commercial & Transport Docs (CI, PL, BoL)",
            "status": "PENDING_EVIDENCE",
            "detail": f"Missing shipment document(s): {', '.join(missing_tr)}.",
        })

    # 9. Origin & Trade Supporting Docs (Certificate of Origin, Buyer PO, Supplier Invoice)
    coo_file = uploaded_by_type.get("certificate_of_origin")
    po_file = uploaded_by_type.get("buyer_purchase_order")
    sup_file = uploaded_by_type.get("supplier_invoice")
    if coo_file or po_file or sup_file:
        attached = [f for f in (coo_file, po_file, sup_file) if f]
        checks.append({
            "rule": "Origin & Order Supporting Docs (CoO, PO, Supplier Inv)",
            "status": "EVIDENCE_UPLOADED",
            "detail": f"Attached {len(attached)} supporting origin/trade PDF(s): {', '.join(attached)}.",
        })
    else:
        checks.append({
            "rule": "Origin & Order Supporting Docs (CoO, PO, Supplier Inv)",
            "status": "OPTIONAL_NOT_ATTACHED",
            "detail": "Optional Certificate of Origin, Buyer PO, or Supplier Invoice not yet attached.",
        })

    # 7. Verified Documents / Prohibitions / Conditions
    verified_docs = [d for d in effective_docs if d.get("verification_status") == "verified"]
    prohibited_doc = next((d for d in verified_docs if d.get("restriction_status") == "PROHIBITED"), None)
    restricted_doc = next((d for d in verified_docs if d.get("restriction_status") == "RESTRICTED"), None)
    allowed_doc = next((d for d in verified_docs if d.get("restriction_status") == "ALLOWED"), None)

    if prohibited_doc:
        decision = "REJECTED"
        elig_status = "PROHIBITED"
        trust_status = "VERIFIED"
        ver_status = "verified"
        reason = f"Explicit US import prohibition in verified document {prohibited_doc['document_title']} ({prohibited_doc['notification_no']})."
    elif date_outdated:
        decision = "UNABLE_TO_DETERMINE"
        elig_status = "NEEDS_REVIEW"
        trust_status = "NEEDS_REVIEW"
        ver_status = "extracted_unverified"
        reason = f"Shipment date {shipment_date.isoformat()} precedes {revision} ({eff_from_str}); historical HTS revision required."
    elif ambiguous or not top:
        decision = "UNABLE_TO_DETERMINE"
        elig_status = "NEEDS_REVIEW"
        trust_status = "NEEDS_REVIEW"
        ver_status = "extracted_unverified" if top else "unverified"
        reason = (
            f"Multiple US HTS classifications matched ({', '.join(c.get('hts_code', '') for c in candidates[:3])}); unambiguous classification required."
            if ambiguous
            else f"No matching US HTS subheading found for HS {indian_hs8} in {revision}."
        )
    elif restricted_doc:
        decision = "CONDITIONAL"
        elig_status = "RESTRICTED"
        trust_status = "VERIFIED"
        ver_status = "verified"
        reason = f"Conditional US import under verified {restricted_doc['document_title']} ({restricted_doc['notification_no']}); mandatory conditions must be fulfilled."
    elif allowed_doc and origin_country_verified:
        decision = "APPROVED"
        elig_status = "ALLOWED"
        trust_status = "VERIFIED"
        ver_status = "verified"
        reason = f"All mandatory US HTS and verified regulatory checks satisfied ({allowed_doc['notification_no']})."
    elif allowed_doc and not origin_country_verified:
        decision = "CONDITIONAL"
        elig_status = "RESTRICTED"
        trust_status = "VERIFIED"
        ver_status = "verified"
        reason = "Verified regulatory clearance exists, but country-of-origin verification (19 CFR 134) is still required."
    else:
        decision = "UNABLE_TO_DETERMINE"
        elig_status = "NEEDS_REVIEW"
        trust_status = "EXTRACTED_UNVERIFIED"
        ver_status = "extracted_unverified"
        reason = (
            f"Mapped to US HTS {top['hts_code']} (General Rate: {top.get('duty_rate', 'UNKNOWN')}, {top.get('source_document')} p.{top.get('page_number')}), "
            "but extracted HTS/RAG records are EXTRACTED_UNVERIFIED and agency/Chapter 99 admissibility is not independently verified."
        )

    matched_statuses = {"PASS", "PASS_SUBJECT_TO_MARKING", "EVIDENCE_RETRIEVED", "MATCHED_UNVERIFIED", "EVIDENCE_UPLOADED"}
    matched_checks = sum(1 for c in checks if c.get("status") in matched_statuses)
    total_checks = len(checks)
    if decision == "APPROVED":
        partial_status = "VERIFIED"
    elif matched_checks > 0:
        partial_status = "PARTIALLY_VERIFIED"
    else:
        partial_status = "UNVERIFIED"

    verification_summary = {
        "status": partial_status,
        "matched_checks": matched_checks,
        "total_checks": total_checks,
        "label": f"{partial_status} ({matched_checks}/{total_checks} checks matched from official sources)",
    }

    return {
        "eligibility_status": elig_status,
        "eligibility_decision": decision,
        "trust_status": trust_status,
        "verification_status": ver_status,
        "reason": reason,
        "rules_checks": checks,
        "verification_summary": verification_summary,
    }
