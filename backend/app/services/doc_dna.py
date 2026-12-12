"""Modular Document DNA rule engine, line-item matcher, 3-way Twin check & draft reconciliation."""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

from app.database import get_connection
from app.schemas import (
    DocDnaLineMatch,
    DocDnaRuleFinding,
    DocumentFieldEvidence,
    DocumentLineItem,
    ExtractedDocumentRecord,
    ShipmentDocumentSource,
    ShipmentTwin,
)
from app.services.doc_extractor import (
    _to_decimal,
    normalize_country,
    normalize_currency,
    normalize_date_str,
    normalize_hs_code,
    normalize_unit,
    record_to_flat_fields,
)
from app.services.hs_classifier import classify_hs_product, get_retrieval_index, known_hs_codes

RULE_ENGINE_VERSION = "2.0.0"
DEFAULT_NET_WEIGHT_TOLERANCE_PCT = float(os.getenv("DOC_DNA_NET_WEIGHT_TOLERANCE_PCT", "1.0"))
DEFAULT_GROSS_WEIGHT_TOLERANCE_PCT = float(os.getenv("DOC_DNA_GROSS_WEIGHT_TOLERANCE_PCT", "2.0"))
WEIGHT_ROUNDING_TOLERANCE_KG = Decimal("0.05")
MONEY_ROUNDING_TOLERANCE = Decimal("0.50")

_ENTITY_SUFFIXES = (
    r"\b(?:private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|corp\.?|gmbh|llc|co\.?)\b"
)

_CONTRADICTION_GROUPS: Tuple[Tuple[str, Sequence[Tuple[str, str]]], ...] = (
    (
        "construction",
        (
            (r"\b(?:knitted|knit|crocheted)\b", "knitted"),
            (r"\bwoven\b", "woven"),
        ),
    ),
    (
        "material",
        (
            (r"\bstainless\s+steel\b", "stainless steel"),
            (r"\balumin(?:i)?um\b", "aluminium"),
            (r"\bcotton\b", "cotton"),
            (r"\bpolyester\b", "polyester"),
            (r"\bplastic\b", "plastic"),
            (r"\bceramic|porcelain|stoneware|earthenware\b", "ceramic"),
            (r"\bleather\b", "leather"),
        ),
    ),
    (
        "state",
        (
            (r"\bfresh\b", "fresh"),
            (r"\bdried|dehydrated\b", "dried"),
            (r"\bfrozen\b", "frozen"),
            (r"\bground|powder(?:ed)?\b", "ground/powder"),
            (r"\bwhole\b", "whole"),
        ),
    ),
    (
        "power_source",
        (
            (r"\bgas(?:-|\s+)(?:fired|powered|water\s+heater)\b|\blpg\b", "gas"),
            (r"\belectric(?:al)?\b", "electric"),
            (r"\bsolar\b", "solar"),
            (r"\bmanual\b", "manual"),
        ),
    ),
)

_EQUIV_PIECE_UNITS = {"PCS", "NOS", "UNIT", "SET"}
_LENGTH_OR_VOLUME_OR_WEIGHT = {"KG", "G", "MT", "LB", "LTR", "MTR", "SQM"}


def _normalize_legal_name(name: Optional[str]) -> str:
    if not name:
        return ""
    cleaned = re.sub(r"[.,/&()-]+", " ", name.lower())
    cleaned = re.sub(_ENTITY_SUFFIXES, " ", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip()


def _strict_legal_name(name: Optional[str]) -> str:
    if not name:
        return ""
    cleaned = re.sub(r"[.,]+", " ", name.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _desc_tokens(text: Optional[str]) -> set[str]:
    if not text:
        return set()
    stop = {"of", "and", "the", "for", "with", "in", "to", "a", "an", "pure", "100"}
    return {
        tok
        for tok in re.findall(r"[a-z0-9]+", text.lower())
        if len(tok) > 1 and tok not in stop
    }


def _detect_attribute_contradictions(desc_a: str, desc_b: str) -> List[str]:
    conflicts: List[str] = []
    la, lb = desc_a.lower(), desc_b.lower()
    for axis, patterns in _CONTRADICTION_GROUPS:
        vals_a = {label for pat, label in patterns if re.search(pat, la)}
        vals_b = {label for pat, label in patterns if re.search(pat, lb)}
        if vals_a and vals_b and vals_a.isdisjoint(vals_b):
            conflicts.append(f"{axis}: {', '.join(sorted(vals_a))} vs {', '.join(sorted(vals_b))}")
    return conflicts


def _to_legacy_severity(severity: str) -> Literal["HIGH", "MED", "INFO"]:
    if severity in {"CRITICAL", "HIGH"}:
        return "HIGH"
    if severity == "MEDIUM":
        return "MED"
    return "INFO"


def _coerce_record(
    payload: ExtractedDocumentRecord | Dict[str, Any],
    doc_type: Literal["commercial_invoice", "packing_list"],
) -> ExtractedDocumentRecord:
    if isinstance(payload, ExtractedDocumentRecord):
        return payload

    data = dict(payload)
    # Build record cleanly without inventing sibling fields
    qty = _to_decimal(data.get("quantity"))
    net_wt = _to_decimal(data.get("net_weight_kg"))
    gross_wt = _to_decimal(data.get("gross_weight_kg"))
    unit_price = _to_decimal(data.get("unit_price"))
    subtotal = _to_decimal(data.get("subtotal"))
    discount = _to_decimal(data.get("discount"))
    freight = _to_decimal(data.get("freight_charges"))
    insurance = _to_decimal(data.get("insurance_charges"))
    tax = _to_decimal(data.get("tax_amount"))
    other = _to_decimal(data.get("other_charges"))
    total_val = _to_decimal(data.get("total_invoice_value") or data.get("invoice_value"))
    fob_val = _to_decimal(data.get("fob_value") or data.get("fob_value_inr"))
    cif_val = _to_decimal(data.get("cif_value"))
    cfr_val = _to_decimal(data.get("cfr_value"))

    hs_raw = data.get("hs_code_raw") or data.get("hs_code")
    hs_norm, hs_raw_clean, _ = normalize_hs_code(str(hs_raw) if hs_raw is not None else None)
    uqc_raw = data.get("uqc_raw") or data.get("uqc") or data.get("unit")
    uqc_norm = normalize_unit(str(uqc_raw)) if uqc_raw else None
    curr = normalize_currency(data.get("currency") or data.get("fob_currency"))
    inc_raw = data.get("incoterm")
    inc = str(inc_raw).strip().upper() if inc_raw and str(inc_raw).strip() else None
    orig_raw = data.get("country_of_origin") or data.get("origin_country")
    orig = normalize_country(str(orig_raw)) if orig_raw else None
    dest_raw = data.get("destination_country")
    dest = normalize_country(str(dest_raw)) if dest_raw else None

    line_items_raw = data.get("line_items") or []
    line_items: List[DocumentLineItem] = []
    for li in line_items_raw:
        if isinstance(li, DocumentLineItem):
            line_items.append(li)
        elif isinstance(li, dict):
            line_items.append(DocumentLineItem.model_validate(li))

    ev_raw = data.get("field_evidence") or {}
    field_evidence: Dict[str, DocumentFieldEvidence] = {}
    if isinstance(ev_raw, dict):
        for k, v in ev_raw.items():
            if isinstance(v, DocumentFieldEvidence):
                field_evidence[k] = v
            elif isinstance(v, dict):
                field_evidence[k] = DocumentFieldEvidence.model_validate(v)

    pkg_raw = data.get("package_count")
    pkg_cnt: Optional[int] = None
    if pkg_raw is not None and str(pkg_raw).strip() != "":
        try:
            pkg_cnt = int(float(pkg_raw))
        except (TypeError, ValueError):
            pkg_cnt = None

    return ExtractedDocumentRecord(
        document_id=data.get("document_id"),
        doc_type=doc_type,
        original_filename=data.get("original_filename"),
        document_kind=data.get("document_kind"),
        page_count=int(data.get("page_count") or 1),
        extraction_methods=list(data.get("extraction_methods") or ["deterministic"]),
        overall_ocr_confidence=data.get("overall_ocr_confidence"),
        quality_warnings=list(data.get("quality_warnings") or []),
        exporter_name=(str(data["exporter_name"]).strip() or None) if data.get("exporter_name") is not None else None,
        exporter_address=data.get("exporter_address"),
        iec_code=(str(data["iec_code"]).strip().upper() or None) if data.get("iec_code") else None,
        gstin=(str(data["gstin"]).strip().upper() or None) if data.get("gstin") else None,
        pan=data.get("pan"),
        exporter_type=data.get("exporter_type"),
        importer_name=(str(data["importer_name"]).strip() or None) if data.get("importer_name") else None,
        importer_country=data.get("importer_country"),
        consignee_name=data.get("consignee_name"),
        invoice_number=data.get("invoice_number"),
        invoice_date=normalize_date_str(data.get("invoice_date")) or data.get("invoice_date"),
        related_invoice_number=data.get("related_invoice_number"),
        related_invoice_date=normalize_date_str(data.get("related_invoice_date")) or data.get("related_invoice_date"),
        packing_list_number=data.get("packing_list_number"),
        packing_list_date=normalize_date_str(data.get("packing_list_date")) or data.get("packing_list_date"),
        po_number=data.get("po_number"),
        product_description=(str(data["product_description"]).strip() or None) if data.get("product_description") else None,
        sku=data.get("sku"),
        hs_code=hs_norm,
        hs_code_raw=hs_raw_clean,
        country_of_origin=orig,
        origin_country=orig,
        origin_declaration=(str(data["origin_declaration"]).strip() or None) if data.get("origin_declaration") else None,
        quantity=float(qty) if qty is not None else None,
        uqc=uqc_norm,
        uqc_raw=str(uqc_raw).strip() if uqc_raw else None,
        package_count=pkg_cnt,
        carton_count=data.get("carton_count"),
        bag_count=data.get("bag_count"),
        pallet_count=data.get("pallet_count"),
        package_type=data.get("package_type"),
        qty_per_package=_to_decimal(data.get("qty_per_package")) and float(_to_decimal(data.get("qty_per_package"))),  # type: ignore[arg-type]
        net_weight_kg=float(net_wt) if net_wt is not None else None,
        gross_weight_kg=float(gross_wt) if gross_wt is not None else None,
        weight_unit=data.get("weight_unit"),
        currency=curr,
        unit_price=float(unit_price) if unit_price is not None else None,
        subtotal=float(subtotal) if subtotal is not None else None,
        discount=float(discount) if discount is not None else None,
        freight_charges=float(freight) if freight is not None else None,
        insurance_charges=float(insurance) if insurance is not None else None,
        insurance_ref=(str(data["insurance_ref"]).strip() or None) if data.get("insurance_ref") else None,
        other_charges=float(other) if other is not None else None,
        tax_amount=float(tax) if tax is not None else None,
        total_invoice_value=float(total_val) if total_val is not None else None,
        fob_value=float(fob_val) if fob_val is not None else None,
        fob_value_inr=float(_to_decimal(data.get("fob_value_inr"))) if _to_decimal(data.get("fob_value_inr")) is not None else None,
        cif_value=float(cif_val) if cif_val is not None else None,
        cfr_value=float(cfr_val) if cfr_val is not None else None,
        incoterm=inc,
        incoterm_location=data.get("incoterm_location"),
        payment_terms=data.get("payment_terms"),
        destination_country=dest,
        port_of_loading=data.get("port_of_loading"),
        port_of_discharge=data.get("port_of_discharge"),
        shipment_date=normalize_date_str(data.get("shipment_date")) or data.get("shipment_date"),
        gst_route=data.get("gst_route"),
        trade_agreement=data.get("trade_agreement"),
        line_items=line_items,
        field_evidence=field_evidence,
    )


def match_line_items(
    inv_items: Sequence[DocumentLineItem],
    pkl_items: Sequence[DocumentLineItem],
) -> List[DocDnaLineMatch]:
    """Match line items out-of-order without requiring identical HS codes or identical quantities."""
    if not inv_items and not pkl_items:
        return []

    used_pkl: set[int] = set()
    matches: List[DocDnaLineMatch] = []

    for inv in inv_items:
        best_idx: Optional[int] = None
        best_score = -1.0
        best_method = "product_description"
        inv_toks = _desc_tokens(inv.description)

        for idx, pkl in enumerate(pkl_items):
            if idx in used_pkl:
                continue
            score = 0.0
            method = "product_description"
            if inv.sku and pkl.sku and inv.sku.strip().lower() == pkl.sku.strip().lower():
                score += 5.0
                method = "sku"
            elif inv.po_line_ref and pkl.po_line_ref and inv.po_line_ref.strip() == pkl.po_line_ref.strip():
                score += 4.5
                method = "po_line_ref"

            pkl_toks = _desc_tokens(pkl.description)
            if inv_toks and pkl_toks:
                jaccard = len(inv_toks & pkl_toks) / max(1, len(inv_toks | pkl_toks))
                score += jaccard * 3.0

            # Weak tie-breaker only (never blocks pairing when HS/qty mismatch!)
            if inv.hs_code and pkl.hs_code and inv.hs_code == pkl.hs_code:
                score += 0.35
            if inv.quantity is not None and pkl.quantity is not None and inv.quantity == pkl.quantity:
                score += 0.25

            if score > best_score and (score >= 0.9 or (len(inv_items) == 1 and len(pkl_items) == 1)):
                best_score = score
                best_idx = idx
                best_method = method

        if best_idx is None:
            matches.append(
                DocDnaLineMatch(
                    match_status="UNMATCHED_INVOICE",
                    match_method="unmatched",
                    invoice_item=inv,
                    packing_list_item=None,
                    discrepancies=["Line item present on Commercial Invoice is missing from Packing List."],
                )
            )
            continue

        used_pkl.add(best_idx)
        pkl = pkl_items[best_idx]
        item_diffs: List[str] = []
        if inv.description and pkl.description:
            contras = _detect_attribute_contradictions(inv.description, pkl.description)
            if contras:
                item_diffs.append(f"Product attribute conflict ({'; '.join(contras)})")
        if inv.hs_code and pkl.hs_code and inv.hs_code != pkl.hs_code:
            item_diffs.append(f"HS code differs ({inv.hs_code} vs {pkl.hs_code})")
        if inv.quantity is not None and pkl.quantity is not None and inv.quantity != pkl.quantity:
            item_diffs.append(f"Quantity differs ({inv.quantity} vs {pkl.quantity})")
        if inv.uqc and pkl.uqc and inv.uqc != pkl.uqc:
            item_diffs.append(f"UQC differs ({inv.uqc} vs {pkl.uqc})")
        if inv.net_weight_kg is not None and pkl.net_weight_kg is not None and inv.net_weight_kg != pkl.net_weight_kg:
            item_diffs.append(f"Net weight differs ({inv.net_weight_kg} vs {pkl.net_weight_kg} kg)")

        matches.append(
            DocDnaLineMatch(
                match_status="MISMATCHED" if item_diffs else "MATCHED",
                match_method=best_method,
                invoice_item=inv,
                packing_list_item=pkl,
                discrepancies=item_diffs,
            )
        )

    for idx, pkl in enumerate(pkl_items):
        if idx not in used_pkl:
            matches.append(
                DocDnaLineMatch(
                    match_status="UNMATCHED_PACKING_LIST",
                    match_method="unmatched",
                    invoice_item=None,
                    packing_list_item=pkl,
                    discrepancies=["Line item present on Packing List is missing from Commercial Invoice."],
                )
            )
    return matches


def _classify_discrepancy(
    finding: DocDnaRuleFinding,
    inv: ExtractedDocumentRecord,
    pkl: ExtractedDocumentRecord,
) -> Tuple[str, Optional[str]]:
    """Classify every Document DNA finding into Section 13 Discrepancy Types A-F."""
    if finding.status == "MATCH":
        return "NONE", None
    if finding.status == "NOT_APPLICABLE":
        return "TYPE_F_OPTIONAL_OMISSION", None
    if finding.status in {"WARNING", "UNVERIFIED", "NOT_CHECKED"} and not finding.blocks_approval:
        return "TYPE_F_OPTIONAL_OMISSION", None

    ev_uncertain = any(
        ev is not None and ev.extraction_status in {"LOW_CONFIDENCE", "UNREADABLE", "AMBIGUOUS"}
        for ev in (finding.invoice_evidence, finding.packing_list_evidence)
    )
    if ev_uncertain or (finding.status == "REVIEW_REQUIRED" and "ocr" in finding.message.lower()):
        affected = "Commercial Invoice"
        if finding.packing_list_evidence and finding.packing_list_evidence.extraction_status in {"LOW_CONFIDENCE", "UNREADABLE", "AMBIGUOUS"}:
            affected = (
                "Commercial Invoice & Packing List"
                if finding.invoice_evidence and finding.invoice_evidence.extraction_status in {"LOW_CONFIDENCE", "UNREADABLE", "AMBIGUOUS"}
                else "Packing List"
            )
        return "TYPE_E_EXTRACTION_UNCERTAINTY", affected

    if finding.status == "SANITY_FAIL" or finding.comparison_method in {
        "document_internal_validation",
        "mathematical_validation",
    }:
        affected = "Packing List" if "packing list" in finding.message.lower() and "invoice" not in finding.message.lower() else "Commercial Invoice"
        return "TYPE_C_INTERNAL_INCONSISTENCY", affected

    if finding.status == "MISSING_REQUIRED" or (
        finding.status == "NOT_CHECKED" and finding.blocks_approval
    ):
        inv_missing = str(finding.invoice_val).upper() == "MISSING"
        pkl_missing = str(finding.packing_list_val).upper() == "MISSING"
        affected = (
            "Commercial Invoice & Packing List"
            if inv_missing and pkl_missing
            else ("Commercial Invoice" if inv_missing else "Packing List")
        )
        return "TYPE_D_MISSING_REQUIRED_DOC_INFO", affected

    if "shipment_twin" in finding.documents_compared and finding.status in {"MISMATCH", "UNVERIFIED"}:
        return "TYPE_A_SHIPMENT_DISCREPANCY", "Shipment Digital Twin"

    if finding.status in {"MISMATCH", "REVIEW_REQUIRED", "WARNING"}:
        return "TYPE_B_DOCUMENT_DISCREPANCY", "Commercial Invoice & Packing List"

    return "NONE", None


def _make_finding(
    *,
    rule_id: str,
    check: str,
    rule_name: str,
    category: str,
    documents_compared: Sequence[str],
    fields: Sequence[str],
    comparison_method: str,
    status: str,
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"],
    invoice_val: Any,
    packing_list_val: Any,
    message: str,
    explanation: str,
    suggested_action: str,
    source_reference: str,
    blocks_approval: bool,
    shipment_twin_val: Any = None,
    difference: Optional[str] = None,
    tolerance_applied: Optional[str] = None,
    inv_rec: Optional[ExtractedDocumentRecord] = None,
    pkl_rec: Optional[ExtractedDocumentRecord] = None,
    evidence_field: Optional[str] = None,
) -> DocDnaRuleFinding:
    return DocDnaRuleFinding(
        rule_id=rule_id,
        check=check,
        rule_name=rule_name,
        category=category,
        documents_compared=list(documents_compared),
        fields=list(fields),
        comparison_method=comparison_method,
        status=status,  # type: ignore[arg-type]
        severity=severity,
        legacy_severity=_to_legacy_severity(severity),
        invoice_val=invoice_val,
        packing_list_val=packing_list_val,
        shipment_twin_val=shipment_twin_val,
        difference=difference,
        tolerance_applied=tolerance_applied,
        message=message,
        explanation=explanation,
        suggested_action=suggested_action,
        source_reference=source_reference,
        blocks_approval=blocks_approval,
        invoice_evidence=inv_rec.field_evidence.get(evidence_field) if inv_rec and evidence_field else None,
        packing_list_evidence=pkl_rec.field_evidence.get(evidence_field) if pkl_rec and evidence_field else None,
    )


def evaluate_document_dna(
    invoice: ExtractedDocumentRecord | Dict[str, Any],
    packing_list: ExtractedDocumentRecord | Dict[str, Any],
    *,
    shipment_twin: Optional[ShipmentTwin] = None,
    net_weight_tolerance_pct: float = DEFAULT_NET_WEIGHT_TOLERANCE_PCT,
    gross_weight_tolerance_pct: float = DEFAULT_GROSS_WEIGHT_TOLERANCE_PCT,
    compliance_score: float = 100.0,
    claims_score: float = 100.0,
) -> Dict[str, Any]:
    """Run modular Document DNA extraction verification + cross-document + Twin validation."""
    inv = _coerce_record(invoice, "commercial_invoice")
    pkl = _coerce_record(packing_list, "packing_list")
    twin = shipment_twin

    line_matches = match_line_items(inv.line_items, pkl.line_items)
    results: List[DocDnaRuleFinding] = []
    catalogue = known_hs_codes()

    # R01: Exporter Legal Name
    inv_exp = inv.exporter_name or ""
    pkl_exp = pkl.exporter_name or ""
    twin_exp = twin.exporter_name if twin and twin.exporter_name else None
    inv_strict, pkl_strict = _strict_legal_name(inv_exp), _strict_legal_name(pkl_exp)
    inv_norm, pkl_norm = _normalize_legal_name(inv_exp), _normalize_legal_name(pkl_exp)
    if not inv_exp or not pkl_exp:
        results.append(_make_finding(
            rule_id="R01", check="exporter_legal_name", rule_name="Exporter Legal Name",
            category="Identity", documents_compared=["commercial_invoice", "packing_list"],
            fields=["exporter_name"], comparison_method="entity_comparison",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val=inv_exp or "MISSING", packing_list_val=pkl_exp or "MISSING",
            shipment_twin_val=twin_exp,
            message="Exporter legal name is missing on Commercial Invoice or Packing List.",
            explanation="Exporter legal identity must appear on both shipping documents.",
            suggested_action="Verify OCR/extraction and confirm the exporter's registered legal name.",
            source_reference="Shipping Bill Exporter Identity Rule",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="exporter_name",
        ))
    elif inv_strict != pkl_strict and inv_norm != pkl_norm:
        results.append(_make_finding(
            rule_id="R01", check="exporter_legal_name", rule_name="Exporter Legal Name",
            category="Identity", documents_compared=["commercial_invoice", "packing_list"],
            fields=["exporter_name"], comparison_method="entity_comparison",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=inv_exp, packing_list_val=pkl_exp, shipment_twin_val=twin_exp,
            difference=f"'{inv_exp}' vs '{pkl_exp}'",
            message=f"Exporter legal name mismatch: '{inv_exp}' vs '{pkl_exp}'.",
            explanation="Different exporter entity names across Commercial Invoice and Packing List block customs clearance.",
            suggested_action="Reissue the mismatched document with the identical IEC-registered exporter legal name.",
            source_reference="Shipping Bill Exporter Identity Rule",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="exporter_name",
        ))
    elif twin_exp and _normalize_legal_name(twin_exp) != inv_norm:
        results.append(_make_finding(
            rule_id="R01", check="exporter_legal_name", rule_name="Exporter Legal Name",
            category="Identity", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
            fields=["exporter_name"], comparison_method="entity_comparison",
            status="MISMATCH", severity="HIGH",
            invoice_val=inv_exp, packing_list_val=pkl_exp, shipment_twin_val=twin_exp,
            difference=f"Documents '{inv_exp}' vs Twin '{twin_exp}'",
            message=f"Documents agree on exporter '{inv_exp}', which differs from Shipment Twin '{twin_exp}'.",
            explanation="Exporter legal name in the active shipment record disagrees with the uploaded documents.",
            suggested_action="Review and correct the shipment fields.",
            source_reference="3-Way Twin Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="exporter_name",
        ))
    else:
        fmt_note = " (harmless punctuation/suffix normalization applied)" if inv_strict != pkl_strict else ""
        results.append(_make_finding(
            rule_id="R01", check="exporter_legal_name", rule_name="Exporter Legal Name",
            category="Identity", documents_compared=["commercial_invoice", "packing_list"],
            fields=["exporter_name"], comparison_method="entity_comparison",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv_exp, packing_list_val=pkl_exp, shipment_twin_val=twin_exp,
            message=f"Exporter legal name matches across documents{fmt_note}.",
            explanation="Exporter entity matches cleanly.",
            suggested_action="None", source_reference="Shipping Bill Exporter Identity Rule",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="exporter_name",
        ))

    # R02: Product Description & Attribute Contradiction Check
    inv_desc = inv.product_description or ""
    pkl_desc = pkl.product_description or ""
    twin_desc = twin.product_description if twin and twin.product_description else None
    unmatched_items = [m for m in line_matches if m.match_status in {"UNMATCHED_INVOICE", "UNMATCHED_PACKING_LIST"}]
    if not inv_desc and not pkl_desc:
        results.append(_make_finding(
            rule_id="R02", check="product_description", rule_name="Product Description",
            category="Product", documents_compared=["commercial_invoice", "packing_list"],
            fields=["product_description"], comparison_method="semantic_and_attribute_comparison",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val="MISSING", packing_list_val="MISSING", shipment_twin_val=twin_desc,
            message="Product description is missing in both Commercial Invoice and Packing List.",
            explanation="Goods description is mandatory for tariff verification and customs filing.",
            suggested_action="Provide or verify extracted goods description.",
            source_reference="Goods Description Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="product_description",
        ))
    elif not inv_desc or not pkl_desc:
        results.append(_make_finding(
            rule_id="R02", check="product_description", rule_name="Product Description",
            category="Product", documents_compared=["commercial_invoice", "packing_list"],
            fields=["product_description"], comparison_method="semantic_and_attribute_comparison",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val=inv_desc or "MISSING", packing_list_val=pkl_desc or "MISSING", shipment_twin_val=twin_desc,
            message="Product description could not be extracted from one of the documents.",
            explanation="One document is missing a readable goods description.",
            suggested_action="Inspect the uploaded document and confirm product description.",
            source_reference="Goods Description Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="product_description",
        ))
    else:
        attr_contras = _detect_attribute_contradictions(inv_desc, pkl_desc)
        t1, t2 = _desc_tokens(inv_desc), _desc_tokens(pkl_desc)
        overlap = len(t1 & t2) / max(1, len(t1 | t2)) if (t1 or t2) else 0.0
        if attr_contras or overlap < 0.35 or unmatched_items:
            reason = "; ".join(attr_contras) if attr_contras else (
                f"{len(unmatched_items)} unmatched line item(s)" if unmatched_items else f"Low token similarity ({overlap:.0%})"
            )
            results.append(_make_finding(
                rule_id="R02", check="product_description", rule_name="Product Description",
                category="Product", documents_compared=["commercial_invoice", "packing_list"],
                fields=["product_description"], comparison_method="semantic_and_attribute_comparison",
                status="MISMATCH", severity="HIGH",
                invoice_val=inv_desc, packing_list_val=pkl_desc, shipment_twin_val=twin_desc,
                difference=reason,
                message=f"Product description mismatch: {reason}.",
                explanation="Goods description or classification-critical product attributes contradict between documents.",
                suggested_action="Align product descriptions, material/construction specs, and line items across documents.",
                source_reference="Product Identity & Attribute Check",
                blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="product_description",
            ))
        else:
            twin_desc_contras = (
                _detect_attribute_contradictions(inv_desc, twin_desc)
                if twin_desc
                else []
            )
            twin_overlap = (
                len(_desc_tokens(inv_desc) & _desc_tokens(twin_desc))
                / max(1, len(_desc_tokens(inv_desc) | _desc_tokens(twin_desc)))
                if twin_desc and _desc_tokens(twin_desc)
                else 1.0
            )
            if twin_desc and (twin_desc_contras or twin_overlap < 0.25):
                reason = "; ".join(twin_desc_contras) if twin_desc_contras else f"Low token similarity vs Shipment Twin ({twin_overlap:.0%})"
                results.append(_make_finding(
                    rule_id="R02", check="product_description", rule_name="Product Description",
                    category="Product", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
                    fields=["product_description"], comparison_method="three_way_comparison",
                    status="MISMATCH", severity="HIGH",
                    invoice_val=inv_desc, packing_list_val=pkl_desc, shipment_twin_val=twin_desc,
                    difference=reason,
                    message=f"Shipment Twin product description contradicts documents ({reason}).",
                    explanation="Classification-critical attributes (e.g. knitted vs woven, material) differ between Shipment Twin and uploaded documents.",
                    suggested_action="Review and correct the shipment fields or upload matching documents.",
                    source_reference="3-Way Twin Consistency",
                    blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="product_description",
                ))
            else:
                results.append(_make_finding(
                    rule_id="R02", check="product_description", rule_name="Product Description",
                    category="Product", documents_compared=["commercial_invoice", "packing_list"],
                    fields=["product_description"], comparison_method="semantic_and_attribute_comparison",
                    status="MATCH", severity="INFORMATIONAL",
                    invoice_val=inv_desc, packing_list_val=pkl_desc, shipment_twin_val=twin_desc,
                    message="Product descriptions are consistent across Commercial Invoice and Packing List.",
                    explanation="Matched product identity with zero attribute contradictions.",
                    suggested_action="None", source_reference="Product Identity & Attribute Check",
                    blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="product_description",
                ))

    # R03: HS Code Format & Extraction Check A
    inv_hs_ev = inv.field_evidence.get("hs_code")
    pkl_hs_ev = pkl.field_evidence.get("hs_code")
    inv_hs = inv.hs_code
    pkl_hs = pkl.hs_code
    inv_hs_status = inv_hs_ev.extraction_status if inv_hs_ev else ("EXTRACTED" if inv_hs else "MISSING")
    pkl_hs_status = pkl_hs_ev.extraction_status if pkl_hs_ev else ("EXTRACTED" if pkl_hs else "MISSING")

    if inv_hs_status in {"LOW_CONFIDENCE", "AMBIGUOUS", "UNREADABLE"} or pkl_hs_status in {"LOW_CONFIDENCE", "AMBIGUOUS", "UNREADABLE"}:
        results.append(_make_finding(
            rule_id="R03", check="hs_code_format", rule_name="HS Code Extraction & Format",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="format_validation",
            status="REVIEW_REQUIRED", severity="HIGH",
            invoice_val=inv.hs_code_raw or inv_hs or inv_hs_status,
            packing_list_val=pkl.hs_code_raw or pkl_hs or pkl_hs_status,
            message="OCR uncertainty or ambiguous HS format detected; manual HS confirmation required.",
            explanation="An HS code contained low-confidence or ambiguous OCR characters (e.g. O/0, I/1, S/5, B/8).",
            suggested_action="Inspect the original document HS region and confirm the exact 8-digit ITC-HS code.",
            source_reference="HS Check A - Format & Extraction Quality",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    elif not inv_hs and not pkl_hs:
        results.append(_make_finding(
            rule_id="R03", check="hs_code_format", rule_name="HS Code Extraction & Format",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="format_validation",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val="MISSING", packing_list_val="MISSING",
            message="HS code is missing from both Commercial Invoice and Packing List.",
            explanation="Commercial Invoice requires an 8-digit ITC-HS code; missing values cannot pass validation.",
            suggested_action="Declare the 8-digit ITC-HS tariff code on the Commercial Invoice.",
            source_reference="HS Check A - Format & Extraction Quality",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    elif (inv_hs and len(inv_hs) == 6) or (pkl_hs and len(pkl_hs) == 6):
        results.append(_make_finding(
            rule_id="R03", check="hs_code_format", rule_name="HS Code Extraction & Format",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="format_validation",
            status="WARNING", severity="MEDIUM",
            invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
            message="One or both documents declare a 6-digit international HS code rather than an 8-digit Indian ITC-HS code.",
            explanation="Indian export filing requires an 8-digit ITC-HS code; 6-digit prefix alone does not verify sub-tariff level.",
            suggested_action="Confirm the complete 8-digit ITC-HS code.",
            source_reference="HS Check A - Format & Extraction Quality",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    else:
        results.append(_make_finding(
            rule_id="R03", check="hs_code_format", rule_name="HS Code Extraction & Format",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="format_validation",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
            message="Extracted HS code formatting is valid.",
            explanation="Leading zeros preserved as strings; separators normalized.",
            suggested_action="None", source_reference="HS Check A - Format & Extraction Quality",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))

    # R04: Cross-Document HS Code Consistency Check B
    line_hs_mismatch = any(
        m.invoice_item and m.packing_list_item
        and m.invoice_item.hs_code and m.packing_list_item.hs_code
        and m.invoice_item.hs_code != m.packing_list_item.hs_code
        for m in line_matches
    )
    if not inv_hs or not pkl_hs:
        results.append(_make_finding(
            rule_id="R04", check="hs_code", rule_name="8-Digit HS Code Consistency",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="exact_equality",
            status="MISSING_REQUIRED" if not inv_hs else "WARNING",
            severity="HIGH" if not inv_hs else "MEDIUM",
            invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
            shipment_twin_val=twin.confirmed_hs8 if twin else None,
            message=(
                "Commercial Invoice HS code is missing."
                if not inv_hs
                else "Packing List omits HS code; cannot cross-verify HS parity against Commercial Invoice."
            ),
            explanation="HS code comparison cannot pass when one or both documents omit the HS code.",
            suggested_action="Supply the missing HS code on the affected document or confirm in Shipment Twin.",
            source_reference="HS Check B - Cross-Document Consistency",
            blocks_approval=not inv_hs, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    elif len(inv_hs) != len(pkl_hs) and (inv_hs.startswith(pkl_hs) or pkl_hs.startswith(inv_hs)):
        results.append(_make_finding(
            rule_id="R04", check="hs_code", rule_name="8-Digit HS Code Consistency",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="exact_equality",
            status="REVIEW_REQUIRED", severity="MEDIUM",
            invoice_val=inv_hs, packing_list_val=pkl_hs,
            shipment_twin_val=twin.confirmed_hs8 if twin else None,
            difference=f"6-digit prefix agrees, 8-digit precision differs ({inv_hs} vs {pkl_hs})",
            message=f"HS 6-digit prefix matches ({inv_hs[:6]}), but full 8-digit verification is incomplete ({inv_hs} vs {pkl_hs}).",
            explanation="A 6-digit heading match does not guarantee identical 8-digit Indian tariff classification.",
            suggested_action="Confirm the complete 8-digit ITC-HS code on both documents.",
            source_reference="HS Check B - Cross-Document Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    elif inv_hs != pkl_hs or line_hs_mismatch:
        results.append(_make_finding(
            rule_id="R04", check="hs_code", rule_name="8-Digit HS Code Consistency",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="exact_equality",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=inv_hs, packing_list_val=pkl_hs,
            shipment_twin_val=twin.confirmed_hs8 if twin else None,
            difference=f"{inv_hs} vs {pkl_hs}",
            message=f"HS code mismatch: Commercial Invoice declares '{inv_hs}' vs Packing List '{pkl_hs}'.",
            explanation="Different HS codes between Commercial Invoice and Packing List halt customs clearance and incentive claims.",
            suggested_action="Reconcile the HS classification across both documents against ITC-HS before filing.",
            source_reference="HS Check B - Cross-Document Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    else:
        results.append(_make_finding(
            rule_id="R04", check="hs_code", rule_name="8-Digit HS Code Consistency",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="exact_equality",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv_hs, packing_list_val=pkl_hs,
            shipment_twin_val=twin.confirmed_hs8 if twin else None,
            message=f"8-digit HS code '{inv_hs}' matches across Commercial Invoice and Packing List.",
            explanation="Exact string match with leading zeros preserved.",
            suggested_action="None", source_reference="HS Check B - Cross-Document Consistency",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))

    # R05: HS Catalogue Validity Check C (authoritative Indian ITC-HS master)
    inv_in_cat = bool(inv_hs and len(inv_hs) == 8 and inv_hs in catalogue)
    pkl_in_cat = bool(pkl_hs and len(pkl_hs) == 8 and pkl_hs in catalogue)
    if (inv_hs and len(inv_hs) == 8 and not inv_in_cat) or (pkl_hs and len(pkl_hs) == 8 and not pkl_in_cat):
        results.append(_make_finding(
            rule_id="R05", check="hs_catalogue_validity", rule_name="ITC-HS Catalogue Validity",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="catalogue_lookup",
            status="MISMATCH", severity="HIGH",
            invoice_val=f"{inv_hs} ({'valid' if inv_in_cat else 'NOT FOUND'})" if inv_hs else "MISSING",
            packing_list_val=f"{pkl_hs} ({'valid' if pkl_in_cat else 'NOT FOUND'})" if pkl_hs else "MISSING",
            message="One or more extracted HS codes do not exist in the loaded Indian ITC-HS catalogue.",
            explanation="An 8-digit code absent from the official ITC-HS catalogue cannot be filed or used for incentives.",
            suggested_action="Verify the tariff code in HS Intelligence against the current DGFT ITC-HS schedule.",
            source_reference="HS Check C - ITC-HS Catalogue Master",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    elif not inv_hs and not pkl_hs:
        results.append(_make_finding(
            rule_id="R05", check="hs_catalogue_validity", rule_name="ITC-HS Catalogue Validity",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="catalogue_lookup",
            status="NOT_CHECKED", severity="LOW",
            invoice_val="MISSING", packing_list_val="MISSING",
            message="Catalogue lookup skipped because no HS code was extracted.",
            explanation="Cannot verify ITC-HS membership without an extracted HS code.",
            suggested_action="Enter or verify the HS code.",
            source_reference="HS Check C - ITC-HS Catalogue Master",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))
    else:
        results.append(_make_finding(
            rule_id="R05", check="hs_catalogue_validity", rule_name="ITC-HS Catalogue Validity",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code"], comparison_method="catalogue_lookup",
            status="MATCH" if (inv_in_cat or pkl_in_cat) else "REVIEW_REQUIRED",
            severity="INFORMATIONAL" if (inv_in_cat or pkl_in_cat) else "MEDIUM",
            invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
            message="Extracted 8-digit HS code(s) exist in the ITC-HS catalogue." if (inv_in_cat or pkl_in_cat) else "6-digit prefix requires 8-digit verification in ITC-HS catalogue.",
            explanation="Checked against local authoritative Indian ITC-HS catalogue.",
            suggested_action="None" if (inv_in_cat or pkl_in_cat) else "Confirm full 8-digit tariff item.",
            source_reference="HS Check C - ITC-HS Catalogue Master",
            blocks_approval=not (inv_in_cat or pkl_in_cat),
            inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
        ))

    # R06: HS Product Compatibility Check D (catches same wrong HS code on both docs!)
    primary_hs = inv_hs or pkl_hs
    primary_desc = inv_desc or pkl_desc
    if primary_hs and primary_desc and len(primary_hs) == 8:
        try:
            idx = get_retrieval_index()
            entry = idx.by_code.get(primary_hs)
            hs_eval = classify_hs_product(
                shipment_id=(twin.shipment_id if twin else "DOC-CHECK"),
                product_description=primary_desc,
                top_k=25,
                printed_hs_code=None,
            )
            top_codes = {c.hs_code for c in hs_eval.candidates}
            top_chapters = {c.hs_code[:2] for c in hs_eval.candidates[:8]}
            entry_compatible = False
            if entry is not None:
                entry_blob = f"{entry.description} {entry.heading_desc} {entry.subheading_desc} {entry.chapter_title}".lower()
                # Compare both normal tokens and space-collapsed stems ("toothbrushes" <-> "tooth brushes")
                prod_compact = re.sub(r"[^a-z0-9]", "", primary_desc.lower())
                entry_compact = re.sub(r"[^a-z0-9]", "", entry_blob)
                desc_toks = _desc_tokens(primary_desc)
                entry_toks = _desc_tokens(entry_blob)
                stem_match = any(
                    len(t) >= 4 and (t.rstrip("es") in entry_compact or t[:5] in entry_compact)
                    for t in desc_toks
                    if t not in {"manual", "plastic", "stainless", "steel", "cotton", "pure", "ground", "knitted"}
                )
                entry_compatible = bool(
                    (desc_toks & entry_toks)
                    or stem_match
                    or (entry.description and re.sub(r"[^a-z0-9]", "", entry.description.lower())[:6] in prod_compact)
                ) and not _detect_attribute_contradictions(primary_desc, entry_blob)

            is_compatible = (
                primary_hs in top_codes
                or primary_hs[:4] in {c.hs_code[:4] for c in hs_eval.candidates[:5]}
                or entry_compatible
            )
            if not is_compatible and hs_eval.candidates:
                suggested_top = hs_eval.candidates[0].hs_code
                results.append(_make_finding(
                    rule_id="R06", check="hs_product_compatibility", rule_name="HS vs Product Compatibility",
                    category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
                    fields=["hs_code", "product_description"], comparison_method="regulatory_classification_check",
                    status="MISMATCH" if primary_hs[:2] not in top_chapters else "REVIEW_REQUIRED",
                    severity="HIGH",
                    invoice_val=f"{inv_hs} ({inv_desc[:40]})" if inv_hs else "MISSING",
                    packing_list_val=f"{pkl_hs} ({pkl_desc[:40]})" if pkl_hs else "MISSING",
                    difference=f"Declared {primary_hs} vs expected family {suggested_top} ({hs_eval.candidates[0].description[:45]})",
                    message=(
                        f"HS code '{primary_hs}' is incompatible with product description '{primary_desc[:60]}' "
                        f"(expected near {suggested_top})."
                    ),
                    explanation="Matching HS codes on both documents do not pass if the classification contradicts the described product.",
                    suggested_action=f"Verify HS classification in HS Intelligence (top candidate: {suggested_top}).",
                    source_reference="HS Check D - GRI / Catalogue Product Compatibility",
                    blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
                ))
            else:
                results.append(_make_finding(
                    rule_id="R06", check="hs_product_compatibility", rule_name="HS vs Product Compatibility",
                    category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
                    fields=["hs_code", "product_description"], comparison_method="regulatory_classification_check",
                    status="MATCH", severity="INFORMATIONAL",
                    invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
                    message=f"HS code '{primary_hs}' is compatible with product '{primary_desc[:60]}'.",
                    explanation="Product description and attributes align with the declared ITC-HS chapter/heading.",
                    suggested_action="None", source_reference="HS Check D - GRI / Catalogue Product Compatibility",
                    blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
                ))
        except Exception:
            results.append(_make_finding(
                rule_id="R06", check="hs_product_compatibility", rule_name="HS vs Product Compatibility",
                category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
                fields=["hs_code", "product_description"], comparison_method="regulatory_classification_check",
                status="UNVERIFIED", severity="LOW",
                invoice_val=inv_hs, packing_list_val=pkl_hs,
                message="Could not complete catalogue compatibility verification.",
                explanation="HS classification engine check unavailable.",
                suggested_action="Verify HS classification manually.",
                source_reference="HS Check D", blocks_approval=False,
            ))
    else:
        results.append(_make_finding(
            rule_id="R06", check="hs_product_compatibility", rule_name="HS vs Product Compatibility",
            category="Tariff", documents_compared=["commercial_invoice", "packing_list"],
            fields=["hs_code", "product_description"], comparison_method="regulatory_classification_check",
            status="NOT_CHECKED", severity="LOW",
            invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
            message="HS vs product compatibility requires both an 8-digit HS code and product description.",
            explanation="Skipped due to missing HS or description.",
            suggested_action="Provide both HS code and product description.",
            source_reference="HS Check D", blocks_approval=False,
        ))

    # R07: HS vs Confirmed Shipment Digital Twin (3-way comparison)
    if twin is not None:
        twin_hs = twin.confirmed_hs8 or twin.hs_code
        if not twin.hs_confirmed:
            results.append(_make_finding(
                rule_id="R07", check="hs_shipment_twin", rule_name="HS vs Shipment Digital Twin",
                category="Tariff", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
                fields=["hs_code", "confirmed_hs8"], comparison_method="three_way_comparison",
                status="UNVERIFIED", severity="MEDIUM",
                invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
                shipment_twin_val=f"{twin_hs or 'UNCONFIRMED'} (unconfirmed)",
                message="Shipment Digital Twin HS code is not yet confirmed in HS Intelligence.",
                explanation="Documents must match the independently confirmed 8-digit HS code on the Shipment Twin.",
                suggested_action="Confirm the 8-digit HS code in HS Intelligence.",
                source_reference="3-Way Twin Consistency",
                blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
            ))
        elif (inv_hs and inv_hs != twin_hs) or (pkl_hs and pkl_hs != twin_hs):
            results.append(_make_finding(
                rule_id="R07", check="hs_shipment_twin", rule_name="HS vs Shipment Digital Twin",
                category="Tariff", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
                fields=["hs_code", "confirmed_hs8"], comparison_method="three_way_comparison",
                status="MISMATCH", severity="CRITICAL",
                invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
                shipment_twin_val=twin_hs,
                difference=f"Twin {twin_hs} vs Docs ({inv_hs} / {pkl_hs})",
                message=f"Confirmed Shipment HS '{twin_hs}' differs from uploaded documents (Invoice '{inv_hs}', Packing List '{pkl_hs}').",
                explanation="Shipment Digital Twin classification and physical shipping documents do not match.",
                suggested_action="Confirm whether the Shipment Twin or shipping documents need correction.",
                source_reference="3-Way Twin Consistency",
                blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
            ))
        else:
            results.append(_make_finding(
                rule_id="R07", check="hs_shipment_twin", rule_name="HS vs Shipment Digital Twin",
                category="Tariff", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
                fields=["hs_code", "confirmed_hs8"], comparison_method="three_way_comparison",
                status="MATCH", severity="INFORMATIONAL",
                invoice_val=inv_hs or "MISSING", packing_list_val=pkl_hs or "MISSING",
                shipment_twin_val=twin_hs,
                message=f"Confirmed Shipment HS code '{twin_hs}' matches extracted documents.",
                explanation="3-way alignment across Invoice, Packing List, and Shipment Digital Twin.",
                suggested_action="None", source_reference="3-Way Twin Consistency",
                blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="hs_code",
            ))

    # R08: Quantity Comparison (Decimal exactness, never confused with packages or weight)
    inv_q = _to_decimal(inv.quantity)
    pkl_q = _to_decimal(pkl.quantity)
    twin_q = _to_decimal(twin.quantity) if twin and twin.quantity > 0 else None
    if inv_q is None or pkl_q is None or inv_q <= 0 or pkl_q <= 0:
        results.append(_make_finding(
            rule_id="R08", check="quantity", rule_name="Shipment Quantity",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["quantity"], comparison_method="numerical_decimal_comparison",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val=float(inv_q) if inv_q is not None else "MISSING",
            packing_list_val=float(pkl_q) if pkl_q is not None else "MISSING",
            shipment_twin_val=float(twin_q) if twin_q is not None else None,
            message="Quantity is missing or non-positive on Commercial Invoice or Packing List.",
            explanation="Accurate positive quantity must be present on both documents.",
            suggested_action="Verify extracted quantities on both documents.",
            source_reference="Zero-Tolerance Quantity Parity",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="quantity",
        ))
    elif inv_q != pkl_q:
        pct = abs(inv_q - pkl_q) / max(inv_q, Decimal("1")) * Decimal("100")
        results.append(_make_finding(
            rule_id="R08", check="quantity", rule_name="Shipment Quantity",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["quantity"], comparison_method="numerical_decimal_comparison",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=float(inv_q), packing_list_val=float(pkl_q),
            shipment_twin_val=float(twin_q) if twin_q is not None else None,
            difference=f"{float(inv_q - pkl_q):+g} ({pct:.2f}%)",
            tolerance_applied="0% (exact quantity parity)",
            message=f"Quantity mismatch: Commercial Invoice {float(inv_q):g} vs Packing List {float(pkl_q):g} ({pct:.2f}% difference).",
            explanation="Invoice billed quantity must match physically packed quantity on the Packing List.",
            suggested_action="Confirm physical count and correct either the Packing List or Commercial Invoice revision.",
            source_reference="Zero-Tolerance Quantity Parity",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="quantity",
        ))
    elif twin_q is not None and twin_q != inv_q:
        results.append(_make_finding(
            rule_id="R08", check="quantity", rule_name="Shipment Quantity",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
            fields=["quantity"], comparison_method="numerical_decimal_comparison",
            status="MISMATCH", severity="MEDIUM",
            invoice_val=float(inv_q), packing_list_val=float(pkl_q), shipment_twin_val=float(twin_q),
            difference=f"Docs {float(inv_q):g} vs Twin {float(twin_q):g}",
            message=f"Documents agree on quantity ({float(inv_q):g}), but Shipment Twin lists {float(twin_q):g}.",
            explanation="Shipment Twin quantity disagrees with both uploaded documents.",
            suggested_action="Sync Shipment Twin quantity to match the verified documents.",
            source_reference="3-Way Twin Consistency",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="quantity",
        ))
    else:
        results.append(_make_finding(
            rule_id="R08", check="quantity", rule_name="Shipment Quantity",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["quantity"], comparison_method="numerical_decimal_comparison",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=float(inv_q), packing_list_val=float(pkl_q),
            shipment_twin_val=float(twin_q) if twin_q is not None else None,
            tolerance_applied="0%",
            message=f"Quantity matches cleanly ({float(inv_q):g}).",
            explanation="Exact quantity parity confirmed.",
            suggested_action="None", source_reference="Zero-Tolerance Quantity Parity",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="quantity",
        ))

    # R09: UQC & Unit Compatibility Check
    inv_u = inv.uqc
    pkl_u = pkl.uqc
    twin_u = normalize_unit(twin.unit) if twin and twin.unit else None
    if not inv_u or not pkl_u:
        results.append(_make_finding(
            rule_id="R09", check="uqc", rule_name="UQC & Unit Compatibility",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["uqc"], comparison_method="unit_compatibility",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val=inv.uqc_raw or inv_u or "MISSING",
            packing_list_val=pkl.uqc_raw or pkl_u or "MISSING",
            shipment_twin_val=twin_u,
            message="UQC / commercial unit is missing on one or both documents.",
            explanation="Unit of quantity is required to interpret quantities meaningfully.",
            suggested_action="Specify the standard UQC (e.g. PCS, KG, NOS) on both documents.",
            source_reference="ICEGATE Standard UQC Mapping",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="uqc",
        ))
    elif inv_u == pkl_u:
        alias_note = ""
        if inv.uqc_raw and pkl.uqc_raw and inv.uqc_raw.upper() != pkl.uqc_raw.upper():
            alias_note = f" (normalized aliases: '{inv.uqc_raw}' / '{pkl.uqc_raw}')"
        results.append(_make_finding(
            rule_id="R09", check="uqc", rule_name="UQC & Unit Compatibility",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["uqc"], comparison_method="unit_compatibility",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv.uqc_raw or inv_u, packing_list_val=pkl.uqc_raw or pkl_u, shipment_twin_val=twin_u,
            message=f"UQC matches ({inv_u}){alias_note}.",
            explanation="Compatible normalized UQC codes.",
            suggested_action="None", source_reference="ICEGATE Standard UQC Mapping",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="uqc",
        ))
    elif inv_u in _EQUIV_PIECE_UNITS and pkl_u in _EQUIV_PIECE_UNITS:
        results.append(_make_finding(
            rule_id="R09", check="uqc", rule_name="UQC & Unit Compatibility",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["uqc"], comparison_method="unit_compatibility",
            status="WARNING", severity="MEDIUM",
            invoice_val=inv.uqc_raw or inv_u, packing_list_val=pkl.uqc_raw or pkl_u, shipment_twin_val=twin_u,
            difference=f"Equivalent discrete units declared differently ({inv_u} vs {pkl_u})",
            message=f"Compatible unit difference: Invoice uses '{inv_u}' while Packing List uses '{pkl_u}'.",
            explanation="Both are discrete count units, but ICEGATE Shipping Bill filing expects consistent UQC code.",
            suggested_action=f"Align declared UQC to {inv_u} before customs submission.",
            source_reference="ICEGATE Standard UQC Mapping",
            blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="uqc",
        ))
    else:
        results.append(_make_finding(
            rule_id="R09", check="uqc", rule_name="UQC & Unit Compatibility",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["uqc"], comparison_method="unit_compatibility",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=inv.uqc_raw or inv_u, packing_list_val=pkl.uqc_raw or pkl_u, shipment_twin_val=twin_u,
            difference=f"Incompatible units: {inv_u} vs {pkl_u}",
            message=f"Incompatible UQC mismatch: Invoice declares '{inv_u}' vs Packing List '{pkl_u}'.",
            explanation="Discrete count units and weight/volume units are not directly comparable without conversion.",
            suggested_action="Correct the mismatched UQC and verify underlying quantities.",
            source_reference="ICEGATE Standard UQC Mapping",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="uqc",
        ))

    # R10: Package & Carton Count (same packaging level + arithmetic)
    inv_pkg, pkl_pkg = inv.package_count, pkl.package_count
    inv_pt, pkl_pt = inv.package_type or "Packages", pkl.package_type or "Packages"
    if inv_pkg is None and pkl_pkg is None:
        results.append(_make_finding(
            rule_id="R10", check="package_count", rule_name="Package & Carton Count",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["package_count", "package_type"], comparison_method="numerical_comparison",
            status="NOT_APPLICABLE", severity="INFORMATIONAL",
            invoice_val="N/A", packing_list_val="N/A",
            message="Package counts not declared on either document.",
            explanation="Skipped because neither document specified package count.",
            suggested_action="None", source_reference="Packaging Manifest Rule", blocks_approval=False,
        ))
    elif inv_pkg is None or pkl_pkg is None:
        results.append(_make_finding(
            rule_id="R10", check="package_count", rule_name="Package & Carton Count",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["package_count", "package_type"], comparison_method="numerical_comparison",
            status="MISSING_REQUIRED" if pkl_pkg is None else "MATCH",
            severity="MEDIUM" if pkl_pkg is None else "INFORMATIONAL",
            invoice_val=f"{inv_pkg} {inv_pt}" if inv_pkg is not None else "Not stated",
            packing_list_val=f"{pkl_pkg} {pkl_pt}" if pkl_pkg is not None else "MISSING",
            message=(
                f"Packing List shows {pkl_pkg} {pkl_pt}; Commercial Invoice omits optional package count."
                if inv_pkg is None
                else "Packing List is missing required package count."
            ),
            explanation="Packing List must declare total packages.",
            suggested_action="Ensure Packing List explicitly states total carton/bag count.",
            source_reference="Packaging Manifest Rule",
            blocks_approval=(pkl_pkg is None), inv_rec=inv, pkl_rec=pkl, evidence_field="package_count",
        ))
    elif inv_pt.lower() != pkl_pt.lower() and "packages" not in {inv_pt.lower(), pkl_pt.lower()} and (
        ("pallet" in inv_pt.lower() or "pallet" in pkl_pt.lower()) and inv_pkg != pkl_pkg
    ):
        # Legitimate multi-level packaging (e.g. 100 Cartons packed onto 5 Pallets)
        results.append(_make_finding(
            rule_id="R10", check="package_count", rule_name="Package & Carton Count",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["package_count", "package_type"], comparison_method="packaging_level_check",
            status="REVIEW_REQUIRED", severity="LOW",
            invoice_val=f"{inv_pkg} {inv_pt}", packing_list_val=f"{pkl_pkg} {pkl_pt}",
            message=f"Different packaging hierarchy levels declared ({inv_pkg} {inv_pt} vs {pkl_pkg} {pkl_pt}).",
            explanation="Cartons vs Pallets are hierarchical packaging levels rather than a direct count mismatch.",
            suggested_action="Verify pallet-to-carton breakdown if required by carrier.",
            source_reference="Packaging Manifest Rule", blocks_approval=False, inv_rec=inv, pkl_rec=pkl,
        ))
    elif inv_pkg != pkl_pkg:
        results.append(_make_finding(
            rule_id="R10", check="package_count", rule_name="Package & Carton Count",
            category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
            fields=["package_count", "package_type"], comparison_method="numerical_comparison",
            status="MISMATCH", severity="HIGH",
            invoice_val=f"{inv_pkg} {inv_pt}", packing_list_val=f"{pkl_pkg} {pkl_pt}",
            difference=f"{inv_pkg - pkl_pkg:+d} {inv_pt}",
            message=f"Package count mismatch: Commercial Invoice lists {inv_pkg} {inv_pt} vs Packing List {pkl_pkg} {pkl_pt}.",
            explanation="Mismatch at the same packaging level causes container/manifest holds.",
            suggested_action="Confirm actual package count loaded and correct the discrepant document.",
            source_reference="Packaging Manifest Rule", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="package_count",
        ))
    else:
        # Check packaging arithmetic when qty_per_package is given
        qpp = _to_decimal(inv.qty_per_package or pkl.qty_per_package)
        arith_mismatch = bool(qpp and pkl_q and Decimal(pkl_pkg) * qpp != pkl_q)
        if arith_mismatch:
            expected_q = float(Decimal(pkl_pkg) * qpp)
            results.append(_make_finding(
                rule_id="R10", check="package_count", rule_name="Package & Carton Count",
                category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
                fields=["package_count", "qty_per_package", "quantity"], comparison_method="mathematical_validation",
                status="MISMATCH", severity="HIGH",
                invoice_val=f"{inv_pkg} {inv_pt}", packing_list_val=f"{pkl_pkg} {pkl_pt} x {float(qpp):g}",
                difference=f"Expected qty {expected_q:g} vs stated {float(pkl_q):g}",
                message=f"Packaging arithmetic mismatch: {pkl_pkg} x {float(qpp):g} = {expected_q:g}, differs from total quantity {float(pkl_q):g}.",
                explanation="Package count multiplied by per-package quantity must equal total shipment quantity.",
                suggested_action="Verify units per carton/bag vs total shipment quantity.",
                source_reference="Packaging Arithmetic Rule", blocks_approval=True, inv_rec=inv, pkl_rec=pkl,
            ))
        else:
            results.append(_make_finding(
                rule_id="R10", check="package_count", rule_name="Package & Carton Count",
                category="Quantity & Packaging", documents_compared=["commercial_invoice", "packing_list"],
                fields=["package_count", "package_type"], comparison_method="numerical_comparison",
                status="MATCH", severity="INFORMATIONAL",
                invoice_val=f"{inv_pkg} {inv_pt}", packing_list_val=f"{pkl_pkg} {pkl_pt}",
                message=f"Package count matches ({inv_pkg} {inv_pt}).",
                explanation="Same-level packaging counts match.",
                suggested_action="None", source_reference="Packaging Manifest Rule", blocks_approval=False,
            ))

    # R11: Net Weight (Unit-normalized + Configurable Tolerance)
    inv_nw = _to_decimal(inv.net_weight_kg)
    pkl_nw = _to_decimal(pkl.net_weight_kg)
    twin_nw = _to_decimal(twin.net_weight_kg) if twin and twin.net_weight_kg > 0 else None
    tol_pct_dec = Decimal(str(net_weight_tolerance_pct))
    if inv_nw is None and pkl_nw is None:
        results.append(_make_finding(
            rule_id="R11", check="net_weight", rule_name="Net Weight (KG)",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["net_weight_kg"], comparison_method="numerical_comparison_with_tolerance",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val="MISSING", packing_list_val="MISSING",
            message="Net weight is missing on both documents.",
            explanation="Net weight is required on Packing List for customs verification.",
            suggested_action="Confirm net weight from physical weighing slip.",
            source_reference=f"Configurable Net Weight Tolerance ({net_weight_tolerance_pct}%)",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="net_weight_kg",
        ))
    elif inv_nw is None or pkl_nw is None:
        results.append(_make_finding(
            rule_id="R11", check="net_weight", rule_name="Net Weight (KG)",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["net_weight_kg"], comparison_method="numerical_comparison_with_tolerance",
            status="MISSING_REQUIRED" if pkl_nw is None else "UNVERIFIED",
            severity="HIGH" if pkl_nw is None else "LOW",
            invoice_val=f"{float(inv_nw):g} kg" if inv_nw is not None else "Not stated",
            packing_list_val=f"{float(pkl_nw):g} kg" if pkl_nw is not None else "MISSING",
            shipment_twin_val=float(twin_nw) if twin_nw is not None else None,
            message="Packing List omits Net Weight." if pkl_nw is None else f"Packing List net weight {float(pkl_nw):g} kg (Invoice omits net weight).",
            explanation="Packing List requires Net Weight; Invoice omission is only informational unless required by buyer.",
            suggested_action="Confirm net weight." if pkl_nw is None else "None",
            source_reference=f"Configurable Net Weight Tolerance ({net_weight_tolerance_pct}%)",
            blocks_approval=(pkl_nw is None), inv_rec=inv, pkl_rec=pkl, evidence_field="net_weight_kg",
        ))
    else:
        abs_diff = abs(inv_nw - pkl_nw)
        base = max(inv_nw, pkl_nw, Decimal("1"))
        pct_diff = (abs_diff / base) * Decimal("100")
        if abs_diff <= WEIGHT_ROUNDING_TOLERANCE_KG:
            results.append(_make_finding(
                rule_id="R11", check="net_weight", rule_name="Net Weight (KG)",
                category="Weight", documents_compared=["commercial_invoice", "packing_list"],
                fields=["net_weight_kg"], comparison_method="numerical_comparison_with_tolerance",
                status="MATCH", severity="INFORMATIONAL",
                invoice_val=float(inv_nw), packing_list_val=float(pkl_nw),
                shipment_twin_val=float(twin_nw) if twin_nw is not None else None,
                tolerance_applied=f"{net_weight_tolerance_pct}% (configured policy)",
                message=f"Net weight matches ({float(inv_nw):g} kg).",
                explanation="Net weight agrees across documents.",
                suggested_action="None", source_reference=f"Configured Net Weight Tolerance ({net_weight_tolerance_pct}%)",
                blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="net_weight_kg",
            ))
        elif pct_diff <= tol_pct_dec:
            results.append(_make_finding(
                rule_id="R11", check="net_weight", rule_name="Net Weight (KG)",
                category="Weight", documents_compared=["commercial_invoice", "packing_list"],
                fields=["net_weight_kg"], comparison_method="numerical_comparison_with_tolerance",
                status="WARNING", severity="LOW",
                invoice_val=float(inv_nw), packing_list_val=float(pkl_nw),
                difference=f"{float(inv_nw - pkl_nw):+g} kg ({pct_diff:.2f}%)",
                tolerance_applied=f"{net_weight_tolerance_pct}% (configured policy)",
                message=f"Minor net weight rounding difference ({float(inv_nw):g} kg vs {float(pkl_nw):g} kg, {pct_diff:.2f}% <= {net_weight_tolerance_pct}%).",
                explanation="Deviation is within configured tolerance but preserved for transparency.",
                suggested_action="Confirm if minor scale rounding is acceptable.",
                source_reference=f"Configured Net Weight Tolerance ({net_weight_tolerance_pct}%)",
                blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="net_weight_kg",
            ))
        else:
            results.append(_make_finding(
                rule_id="R11", check="net_weight", rule_name="Net Weight (KG)",
                category="Weight", documents_compared=["commercial_invoice", "packing_list"],
                fields=["net_weight_kg"], comparison_method="numerical_comparison_with_tolerance",
                status="MISMATCH", severity="HIGH",
                invoice_val=float(inv_nw), packing_list_val=float(pkl_nw),
                shipment_twin_val=float(twin_nw) if twin_nw is not None else None,
                difference=f"{float(inv_nw - pkl_nw):+g} kg ({pct_diff:.2f}%)",
                tolerance_applied=f"{net_weight_tolerance_pct}% (configured policy)",
                message=f"Net weight mismatch: Invoice {float(inv_nw):g} kg vs Packing List {float(pkl_nw):g} kg ({pct_diff:.2f}% exceeds {net_weight_tolerance_pct}%).",
                explanation="Material net weight discrepancy between Invoice and Packing List.",
                suggested_action="Verify physical weighbridge certificate and update the discrepant document.",
                source_reference=f"Configured Net Weight Tolerance ({net_weight_tolerance_pct}%)",
                blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="net_weight_kg",
            ))

    # R12: Gross Weight Cross-Document Consistency
    inv_gw = _to_decimal(inv.gross_weight_kg)
    pkl_gw = _to_decimal(pkl.gross_weight_kg)
    twin_gw = _to_decimal(twin.gross_weight_kg) if twin and twin.gross_weight_kg > 0 else None
    if inv_gw is None and pkl_gw is None:
        results.append(_make_finding(
            rule_id="R12", check="gross_weight", rule_name="Gross Weight (KG)",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["gross_weight_kg"], comparison_method="numerical_comparison",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val="MISSING", packing_list_val="MISSING",
            message="Gross weight is missing from Packing List.",
            explanation="Gross weight is mandatory on export Packing List for shipping manifest.",
            suggested_action="Enter verified Gross Weight on Packing List.",
            source_reference=f"Configured Gross Weight Tolerance ({gross_weight_tolerance_pct}%)",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="gross_weight_kg",
        ))
    elif inv_gw is not None and pkl_gw is not None:
        gw_diff = abs(inv_gw - pkl_gw)
        gw_pct = (gw_diff / max(inv_gw, pkl_gw, Decimal("1"))) * Decimal("100")
        if gw_diff <= WEIGHT_ROUNDING_TOLERANCE_KG:
            results.append(_make_finding(
                rule_id="R12", check="gross_weight", rule_name="Gross Weight (KG)",
                category="Weight", documents_compared=["commercial_invoice", "packing_list"],
                fields=["gross_weight_kg"], comparison_method="numerical_comparison",
                status="MATCH", severity="INFORMATIONAL",
                invoice_val=float(inv_gw), packing_list_val=float(pkl_gw),
                shipment_twin_val=float(twin_gw) if twin_gw is not None else None,
                message=f"Gross weight matches ({float(inv_gw):g} kg).",
                explanation="Gross weight consistent across both documents.",
                suggested_action="None", source_reference="Cross-Document Gross Weight Check",
                blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="gross_weight_kg",
            ))
        else:
            results.append(_make_finding(
                rule_id="R12", check="gross_weight", rule_name="Gross Weight (KG)",
                category="Weight", documents_compared=["commercial_invoice", "packing_list"],
                fields=["gross_weight_kg"], comparison_method="numerical_comparison",
                status="MISMATCH", severity="HIGH",
                invoice_val=float(inv_gw), packing_list_val=float(pkl_gw),
                shipment_twin_val=float(twin_gw) if twin_gw is not None else None,
                difference=f"{float(inv_gw - pkl_gw):+g} kg ({gw_pct:.2f}%)",
                message=f"Gross weight mismatch: Invoice {float(inv_gw):g} kg vs Packing List {float(pkl_gw):g} kg.",
                explanation="Declared gross shipping weight differs between documents.",
                suggested_action="Align Gross Weight across Commercial Invoice and Packing List.",
                source_reference="Cross-Document Gross Weight Check",
                blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="gross_weight_kg",
            ))
    else:
        results.append(_make_finding(
            rule_id="R12", check="gross_weight", rule_name="Gross Weight (KG)",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["gross_weight_kg"], comparison_method="numerical_comparison",
            status="MISSING_REQUIRED" if pkl_gw is None else "MATCH",
            severity="MEDIUM" if pkl_gw is None else "INFORMATIONAL",
            invoice_val=float(inv_gw) if inv_gw is not None else "Not stated",
            packing_list_val=float(pkl_gw) if pkl_gw is not None else "MISSING",
            shipment_twin_val=float(twin_gw) if twin_gw is not None else None,
            message="Packing List omits Gross Weight." if pkl_gw is None else f"Packing List Gross Weight {float(pkl_gw):g} kg recorded.",
            explanation="Packing List requires Gross Weight.",
            suggested_action="Add Gross Weight on Packing List." if pkl_gw is None else "None",
            source_reference="Cross-Document Gross Weight Check",
            blocks_approval=(pkl_gw is None), inv_rec=inv, pkl_rec=pkl, evidence_field="gross_weight_kg",
        ))

    # R13: Gross >= Net Weight Sanity Check (Independent Document-Internal Check!)
    sanity_issues: List[str] = []
    if inv_gw is not None and inv_nw is not None and inv_gw < inv_nw:
        sanity_issues.append(f"Invoice Gross ({float(inv_gw):g} kg) < Net ({float(inv_nw):g} kg; tare {float(inv_gw - inv_nw):g} kg)")
    if pkl_gw is not None and pkl_nw is not None and pkl_gw < pkl_nw:
        sanity_issues.append(f"Packing List Gross ({float(pkl_gw):g} kg) < Net ({float(pkl_nw):g} kg; tare {float(pkl_gw - pkl_nw):g} kg)")
    if sanity_issues:
        results.append(_make_finding(
            rule_id="R13", check="gross_weight_sanity", rule_name="Gross vs Net Weight Sanity",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["gross_weight_kg", "net_weight_kg"], comparison_method="document_internal_validation",
            status="SANITY_FAIL", severity="CRITICAL",
            invoice_val=f"Gross {float(inv_gw):g} / Net {float(inv_nw):g}" if inv_gw is not None and inv_nw is not None else "N/A",
            packing_list_val=f"Gross {float(pkl_gw):g} / Net {float(pkl_nw):g}" if pkl_gw is not None and pkl_nw is not None else "N/A",
            difference="; ".join(sanity_issues),
            message=f"Weight sanity failure: {'; '.join(sanity_issues)}.",
            explanation="Packaging weight (Gross - Net) cannot be negative; Gross Weight must be >= Net Weight.",
            suggested_action="Correct the swapped or miscalculated Net and Gross weights before shipping.",
            source_reference="Physical Packaging Weight Constraint (Gross >= Net)",
            blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="gross_weight_kg",
        ))
    elif (inv_gw is not None and inv_nw is not None) or (pkl_gw is not None and pkl_nw is not None):
        tare_inv = float(inv_gw - inv_nw) if inv_gw is not None and inv_nw is not None else None
        tare_pkl = float(pkl_gw - pkl_nw) if pkl_gw is not None and pkl_nw is not None else None
        results.append(_make_finding(
            rule_id="R13", check="gross_weight_sanity", rule_name="Gross vs Net Weight Sanity",
            category="Weight", documents_compared=["commercial_invoice", "packing_list"],
            fields=["gross_weight_kg", "net_weight_kg"], comparison_method="document_internal_validation",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=f"Tare {tare_inv:g} kg" if tare_inv is not None else "N/A",
            packing_list_val=f"Tare {tare_pkl:g} kg" if tare_pkl is not None else "N/A",
            message="Gross weight >= Net weight validated (positive packaging tare weight).",
            explanation="Gross - Net packaging weight sanity check passed.",
            suggested_action="None", source_reference="Physical Packaging Weight Constraint",
            blocks_approval=False,
        ))

    # R14: Incoterm Consistency
    inv_inc = inv.incoterm
    pkl_inc = pkl.incoterm
    twin_inc = twin.incoterm.strip().upper() if twin and twin.incoterm else None
    if not inv_inc and not pkl_inc:
        results.append(_make_finding(
            rule_id="R14", check="incoterm", rule_name="Incoterm",
            category="Commercial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["incoterm"], comparison_method="normalized_comparison",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val="MISSING", packing_list_val="Not stated", shipment_twin_val=twin_inc,
            message="Incoterm is missing on Commercial Invoice.",
            explanation="Commercial Invoice must declare delivery Incoterms (e.g., FOB, CIF, EXW).",
            suggested_action="Add valid ICC Incoterm 2020 delivery term on Commercial Invoice.",
            source_reference="ICC Incoterms 2020", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="incoterm",
        ))
    elif inv_inc and pkl_inc and inv_inc != pkl_inc:
        results.append(_make_finding(
            rule_id="R14", check="incoterm", rule_name="Incoterm",
            category="Commercial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["incoterm"], comparison_method="normalized_comparison",
            status="MISMATCH", severity="HIGH",
            invoice_val=f"{inv_inc} {inv.incoterm_location or ''}".strip(),
            packing_list_val=f"{pkl_inc} {pkl.incoterm_location or ''}".strip(),
            shipment_twin_val=twin_inc,
            difference=f"{inv_inc} vs {pkl_inc}",
            message=f"Incoterm conflict: Commercial Invoice states '{inv_inc}' vs Packing List '{pkl_inc}'.",
            explanation="Conflicting delivery terms affect valuation basis (FOB vs CIF) and customs assessment.",
            suggested_action="Confirm agreed Incoterm with buyer and correct the conflicting document.",
            source_reference="ICC Incoterms 2020", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="incoterm",
        ))
    elif twin_inc and inv_inc and twin_inc != inv_inc:
        results.append(_make_finding(
            rule_id="R14", check="incoterm", rule_name="Incoterm",
            category="Commercial", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
            fields=["incoterm"], comparison_method="three_way_comparison",
            status="MISMATCH", severity="HIGH",
            invoice_val=inv_inc, packing_list_val=pkl_inc or "Not stated", shipment_twin_val=twin_inc,
            difference=f"Docs '{inv_inc}' vs Twin '{twin_inc}'",
            message=f"Document Incoterm '{inv_inc}' differs from Shipment Twin '{twin_inc}'.",
            explanation="Shipment Twin Incoterm disagrees with Commercial Invoice.",
            suggested_action="Review and correct the shipment fields.",
            source_reference="3-Way Twin Consistency", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="incoterm",
        ))
    else:
        results.append(_make_finding(
            rule_id="R14", check="incoterm", rule_name="Incoterm",
            category="Commercial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["incoterm"], comparison_method="normalized_comparison",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=f"{inv_inc} {inv.incoterm_location or ''}".strip() if inv_inc else "Not stated",
            packing_list_val=f"{pkl_inc} {pkl.incoterm_location or ''}".strip() if pkl_inc else "Not required on Packing List",
            shipment_twin_val=twin_inc,
            message=f"Incoterm consistent ({inv_inc or pkl_inc}).",
            explanation="No Incoterm conflict (Packing List omission treated cleanly as optional).",
            suggested_action="None", source_reference="ICC Incoterms 2020", blocks_approval=False,
        ))

    # R15: Freight Consistency
    freight_dec = _to_decimal(inv.freight_charges)
    if inv_inc in {"CIF", "CFR", "CPT", "CIP"} and freight_dec is None and inv.fob_value is not None:
        results.append(_make_finding(
            rule_id="R15", check="freight_charges", rule_name="Freight Consistency",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["incoterm", "freight_charges", "fob_value"], comparison_method="regulatory_applicability",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val=f"{inv_inc} (freight breakdown missing)", packing_list_val="N/A",
            message=f"Incoterm {inv_inc} states FOB value without itemized freight charges for Shipping Bill valuation.",
            explanation="Indian Shipping Bills require separate freight breakdown under CIF/CFR.",
            suggested_action="Itemize international freight charges cleanly on the Commercial Invoice.",
            source_reference="Customs Valuation (Export Goods) Rule", blocks_approval=False,
        ))
    elif inv_inc == "FOB" and freight_dec is not None and freight_dec > 0 and inv.total_invoice_value == inv.fob_value:
        results.append(_make_finding(
            rule_id="R15", check="freight_charges", rule_name="Freight Consistency",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["incoterm", "freight_charges"], comparison_method="document_internal_validation",
            status="WARNING", severity="MEDIUM",
            invoice_val=f"FOB + Freight {float(freight_dec):g}", packing_list_val="N/A",
            message="Freight charges appear alongside FOB valuation.",
            explanation="FOB value excludes main carriage freight.",
            suggested_action="Verify whether freight is billed separately or if Incoterm should be CFR/CIF.",
            source_reference="ICC Incoterms 2020 Valuation", blocks_approval=False,
        ))
    else:
        results.append(_make_finding(
            rule_id="R15", check="freight_charges", rule_name="Freight Consistency",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["freight_charges"], comparison_method="regulatory_applicability",
            status="MATCH" if freight_dec is not None else "NOT_APPLICABLE",
            severity="INFORMATIONAL",
            invoice_val=float(freight_dec) if freight_dec is not None else "N/A (FOB/not itemized)",
            packing_list_val="N/A",
            message="Freight charges consistent with declared Incoterm." if freight_dec is not None else "Separate freight breakdown not required for FOB.",
            explanation="Checked against Incoterm valuation rules.",
            suggested_action="None", source_reference="ICC Incoterms 2020 Valuation", blocks_approval=False,
        ))

    # R16: Insurance Consistency
    ins_dec = _to_decimal(inv.insurance_charges)
    has_ins = bool(inv.insurance_ref) or (ins_dec is not None and ins_dec > 0)
    if inv_inc in {"CIF", "CIP"} and not has_ins:
        results.append(_make_finding(
            rule_id="R16", check="insurance_charges", rule_name="Insurance Obligation (CIF/CIP)",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["incoterm", "insurance_charges", "insurance_ref"], comparison_method="regulatory_applicability",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val=f"{inv_inc} (no insurance ref or charge)", packing_list_val="N/A",
            message=f"{inv_inc} incoterm requires marine insurance reference or itemized insurance charges.",
            explanation="Seller bears marine insurance obligation under CIF/CIP.",
            suggested_action="Add insurance policy reference or itemized insurance amount.",
            source_reference="ICC Incoterms 2020 CIF/CIP Obligation", blocks_approval=True,
        ))
    else:
        results.append(_make_finding(
            rule_id="R16", check="insurance_charges", rule_name="Insurance Obligation (CIF/CIP)",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["insurance_charges", "insurance_ref"], comparison_method="regulatory_applicability",
            status="MATCH" if has_ins else "NOT_APPLICABLE",
            severity="INFORMATIONAL",
            invoice_val=inv.insurance_ref or (float(ins_dec) if ins_dec is not None else "N/A"),
            packing_list_val="N/A",
            message="Insurance obligation satisfied." if has_ins else "Insurance not required under declared Incoterm.",
            explanation="Checked against Incoterm insurance requirements.",
            suggested_action="None", source_reference="ICC Incoterms 2020", blocks_approval=False,
        ))

    # R17: Currency Consistency
    inv_curr, pkl_curr = inv.currency, pkl.currency
    twin_curr = twin.fob_currency if twin and twin.fob_currency else None
    if not inv_curr:
        results.append(_make_finding(
            rule_id="R17", check="currency", rule_name="Currency Validation",
            category="Financial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["currency"], comparison_method="exact_equality",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val="MISSING", packing_list_val=pkl_curr or "N/A", shipment_twin_val=twin_curr,
            message="Currency code could not be determined on Commercial Invoice.",
            explanation="Commercial Invoice monetary values require a valid 3-letter ISO currency code.",
            suggested_action="Verify invoice currency (e.g. INR, USD, EUR).",
            source_reference="ICEGATE Currency Code Validation", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="currency",
        ))
    elif pkl_curr and pkl_curr != inv_curr:
        results.append(_make_finding(
            rule_id="R17", check="currency", rule_name="Currency Validation",
            category="Financial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["currency"], comparison_method="exact_equality",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=inv_curr, packing_list_val=pkl_curr, shipment_twin_val=twin_curr,
            difference=f"{inv_curr} vs {pkl_curr}",
            message=f"Currency mismatch: Commercial Invoice uses '{inv_curr}' vs Packing List '{pkl_curr}'.",
            explanation="Conflicting currency codes invalidate valuation.",
            suggested_action="Confirm actual contract currency and align both documents.",
            source_reference="ICEGATE Currency Code Validation", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="currency",
        ))
    elif twin_curr and twin_curr != inv_curr:
        results.append(_make_finding(
            rule_id="R17", check="currency", rule_name="Currency Validation",
            category="Financial", documents_compared=["commercial_invoice", "shipment_twin"],
            fields=["currency"], comparison_method="three_way_comparison",
            status="MISMATCH", severity="MEDIUM",
            invoice_val=inv_curr, packing_list_val=pkl_curr or "N/A (non-monetary)", shipment_twin_val=twin_curr,
            message=f"Invoice currency '{inv_curr}' differs from Shipment Twin currency '{twin_curr}'.",
            explanation="Do not convert currencies without an explicit verified exchange rate.",
            suggested_action="Verify Shipment Twin currency matches Commercial Invoice.",
            source_reference="3-Way Twin Consistency", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="currency",
        ))
    else:
        results.append(_make_finding(
            rule_id="R17", check="currency", rule_name="Currency Validation",
            category="Financial", documents_compared=["commercial_invoice", "packing_list"],
            fields=["currency"], comparison_method="exact_equality",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv_curr, packing_list_val=pkl_curr or "N/A (no monetary amounts)", shipment_twin_val=twin_curr,
            message=f"Currency validated ({inv_curr}).",
            explanation="ISO currency validated; packing list contains no conflicting monetary currency.",
            suggested_action="None", source_reference="ICEGATE Currency Code Validation", blocks_approval=False,
        ))

    # R18: Deterministic Invoice Financial Mathematics (Decimal)
    math_errors: List[str] = []
    for idx, li in enumerate(inv.line_items, start=1):
        lq = _to_decimal(li.quantity)
        lup = _to_decimal(li.unit_price)
        ltot = _to_decimal(li.line_total)
        if lq is not None and lup is not None and ltot is not None:
            expected_lt = lq * lup
            if abs(expected_lt - ltot) > MONEY_ROUNDING_TOLERANCE:
                math_errors.append(
                    f"Line {idx}: {float(lq):g} x {float(lup):g} = {expected_lt:.2f}, differs from {ltot:.2f}"
                )
    sub_dec = _to_decimal(inv.subtotal)
    tot_dec = _to_decimal(inv.total_invoice_value)
    fob_dec = _to_decimal(inv.fob_value)
    cif_dec = _to_decimal(inv.cif_value)
    disc_dec = _to_decimal(inv.discount) or Decimal("0")
    fr_dec = _to_decimal(inv.freight_charges) or Decimal("0")
    in_dec = _to_decimal(inv.insurance_charges) or Decimal("0")
    tx_dec = _to_decimal(inv.tax_amount) or Decimal("0")
    ot_dec = _to_decimal(inv.other_charges) or Decimal("0")

    if len(inv.line_items) <= 1 and inv_q is not None and inv.unit_price is not None:
        top_up = _to_decimal(inv.unit_price)
        if top_up is not None and (sub_dec is not None or tot_dec is not None):
            expected_base = inv_q * top_up
            target_sub = sub_dec if sub_dec is not None else tot_dec
            if target_sub is not None and abs(expected_base - target_sub) > MONEY_ROUNDING_TOLERANCE:
                math_errors.append(
                    f"Qty ({float(inv_q):g}) x Unit Price ({float(top_up):g}) = {expected_base:.2f}, differs from subtotal/total ({target_sub:.2f})"
                )

    if len(inv.line_items) > 0 and all(li.line_total is not None for li in inv.line_items) and sub_dec is not None:
        items_sum = sum(Decimal(str(li.line_total)) for li in inv.line_items)
        if abs(items_sum - sub_dec) > MONEY_ROUNDING_TOLERANCE:
            math_errors.append(f"Sum of line totals ({items_sum:.2f}) != subtotal ({sub_dec:.2f})")

    if fob_dec is not None and cif_dec is not None and (fr_dec > 0 or in_dec > 0):
        expected_cif = fob_dec + fr_dec + in_dec
        if abs(expected_cif - cif_dec) > MONEY_ROUNDING_TOLERANCE:
            math_errors.append(f"FOB ({fob_dec:.2f}) + Freight ({fr_dec:.2f}) + Insurance ({in_dec:.2f}) = {expected_cif:.2f} != CIF ({cif_dec:.2f})")
    elif sub_dec is not None and tot_dec is not None:
        expected_tot = sub_dec - disc_dec + fr_dec + in_dec + tx_dec + ot_dec
        if abs(expected_tot - tot_dec) > MONEY_ROUNDING_TOLERANCE:
            math_errors.append(f"Subtotal - discount + charges ({expected_tot:.2f}) != Invoice total ({tot_dec:.2f})")

    has_val = (fob_dec is not None and fob_dec > 0) or (tot_dec is not None and tot_dec > 0)
    if not has_val:
        results.append(_make_finding(
            rule_id="R18", check="invoice_mathematics", rule_name="Invoice Value & Arithmetic",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["total_invoice_value", "fob_value"], comparison_method="mathematical_validation",
            status="MISSING_REQUIRED", severity="HIGH",
            invoice_val="MISSING", packing_list_val="N/A",
            message="Commercial Invoice value / FOB total is missing or non-positive.",
            explanation="Customs export valuation requires positive invoice value.",
            suggested_action="Verify commercial amounts on Commercial Invoice.",
            source_reference="Decimal Invoice Arithmetic Verification", blocks_approval=True,
        ))
    elif math_errors:
        results.append(_make_finding(
            rule_id="R18", check="invoice_mathematics", rule_name="Invoice Value & Arithmetic",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["quantity", "unit_price", "total_invoice_value"], comparison_method="mathematical_validation",
            status="MISMATCH", severity="CRITICAL",
            invoice_val=float(tot_dec or fob_dec or 0), packing_list_val="N/A",
            difference="; ".join(math_errors),
            message=f"Invoice arithmetic discrepancy: {'; '.join(math_errors)}.",
            explanation="Deterministic Decimal arithmetic check found conflicting line-item or total valuation calculations.",
            suggested_action="Recalculate line totals, freight/insurance breakdown, and invoice total.",
            source_reference="Decimal Invoice Arithmetic Verification", blocks_approval=True,
        ))
    else:
        results.append(_make_finding(
            rule_id="R18", check="invoice_mathematics", rule_name="Invoice Value & Arithmetic",
            category="Financial", documents_compared=["commercial_invoice"],
            fields=["total_invoice_value", "fob_value"], comparison_method="mathematical_validation",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=f"{inv_curr or ''} {float(tot_dec or fob_dec or 0):,.2f}".strip(),
            packing_list_val="N/A",
            shipment_twin_val=twin.fob_value if twin and twin.fob_value > 0 else None,
            message="Invoice financial arithmetic verified cleanly using Decimal precision.",
            explanation="Line items, charges, and invoice totals reconcile within rounding tolerance.",
            suggested_action="None", source_reference="Decimal Invoice Arithmetic Verification", blocks_approval=False,
        ))

    # R19: Country of Origin Consistency (never fabricate "IN"!)
    inv_orig = inv.country_of_origin
    pkl_orig = pkl.country_of_origin
    twin_orig = normalize_country(twin.origin_country) if twin and twin.origin_country else None
    if not inv_orig and not pkl_orig:
        results.append(_make_finding(
            rule_id="R19", check="country_of_origin", rule_name="Country of Origin",
            category="Origin & Geography", documents_compared=["commercial_invoice", "packing_list"],
            fields=["country_of_origin"], comparison_method="normalized_comparison",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val="MISSING", packing_list_val="MISSING", shipment_twin_val=twin_orig,
            message="Country of Origin is missing from both documents (not fabricated).",
            explanation="Export documents must declare Country of Origin explicitly rather than assuming it.",
            suggested_action="Add Country of Origin declaration on the Commercial Invoice and Packing List.",
            source_reference="Origin Declaration Rule", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="country_of_origin",
        ))
    elif inv_orig and pkl_orig and inv_orig != pkl_orig:
        results.append(_make_finding(
            rule_id="R19", check="country_of_origin", rule_name="Country of Origin",
            category="Origin & Geography", documents_compared=["commercial_invoice", "packing_list"],
            fields=["country_of_origin"], comparison_method="normalized_comparison",
            status="MISMATCH", severity="HIGH",
            invoice_val=inv_orig, packing_list_val=pkl_orig, shipment_twin_val=twin_orig,
            difference=f"{inv_orig} vs {pkl_orig}",
            message=f"Country of origin mismatch: Commercial Invoice '{inv_orig}' vs Packing List '{pkl_orig}'.",
            explanation="Conflicting origin countries violate rules of origin and customs declarations.",
            suggested_action="Confirm true origin of manufacture and update the conflicting document.",
            source_reference="Origin Declaration Rule", blocks_approval=True, inv_rec=inv, pkl_rec=pkl, evidence_field="country_of_origin",
        ))
    elif not inv_orig and pkl_orig:
        results.append(_make_finding(
            rule_id="R19", check="country_of_origin", rule_name="Country of Origin",
            category="Origin & Geography", documents_compared=["commercial_invoice", "packing_list"],
            fields=["country_of_origin"], comparison_method="normalized_comparison",
            status="MISSING_REQUIRED", severity="MEDIUM",
            invoice_val="MISSING", packing_list_val=pkl_orig, shipment_twin_val=twin_orig,
            message=f"Commercial Invoice omits Country of Origin (Packing List declares {pkl_orig}).",
            explanation="Commercial Invoice should state Country of Origin explicitly.",
            suggested_action="Add Country of Origin to Commercial Invoice.",
            source_reference="Origin Declaration Rule", blocks_approval=False, inv_rec=inv, pkl_rec=pkl, evidence_field="country_of_origin",
        ))
    else:
        results.append(_make_finding(
            rule_id="R19", check="country_of_origin", rule_name="Country of Origin",
            category="Origin & Geography", documents_compared=["commercial_invoice", "packing_list"],
            fields=["country_of_origin"], comparison_method="normalized_comparison",
            status="MATCH", severity="INFORMATIONAL",
            invoice_val=inv_orig, packing_list_val=pkl_orig or "Not stated on Packing List", shipment_twin_val=twin_orig,
            message=f"Country of origin consistent ({inv_orig}).",
            explanation="Origin declaration consistent.",
            suggested_action="None", source_reference="Origin Declaration Rule", blocks_approval=False,
        ))

    # Additional Shared Fields (Section 10): IEC, Importer Legal Name, Invoice Ref, Destination Country, Ports
    additional_specs: List[Tuple[str, str, str, Any, Any, Any, str, bool]] = [
        ("R20", "iec_code", "IEC Code", inv.iec_code, pkl.iec_code, twin.iec_code if twin else None, "exact", False),
        ("R21", "importer_legal_name", "Importer / Consignee Name", inv.importer_name, pkl.importer_name, twin.importer_name if twin else None, "entity", True),
        ("R22", "invoice_reference", "Invoice Reference", inv.invoice_number, pkl.related_invoice_number or pkl.invoice_number, twin.invoice_number if twin else None, "exact", True),
        ("R23", "destination_country", "Destination Country", inv.destination_country, pkl.destination_country, twin.destination_country if twin and twin.destination_country else None, "exact", True),
        ("R24", "port_of_loading", "Port of Loading", inv.port_of_loading, pkl.port_of_loading, twin.port_of_loading if twin else None, "text", False),
        ("R25", "port_of_discharge", "Port of Discharge", inv.port_of_discharge, pkl.port_of_discharge, twin.port_of_discharge if twin else None, "text", False),
    ]
    for rid, chk, rname, v_inv, v_pkl, v_twin, cmp_kind, blocks in additional_specs:
        if not v_inv and not v_pkl:
            results.append(_make_finding(
                rule_id=rid, check=chk, rule_name=rname,
                category="Supporting Reference", documents_compared=["commercial_invoice", "packing_list"],
                fields=[chk], comparison_method=cmp_kind,
                status="NOT_APPLICABLE", severity="INFORMATIONAL",
                invoice_val="Not stated", packing_list_val="Not stated", shipment_twin_val=v_twin,
                message=f"{rname} not stated on either document.",
                explanation="Optional or absent on provided payload.",
                suggested_action="None", source_reference="Supporting Document Cross-Check", blocks_approval=False,
            ))
            continue
        if v_inv and v_pkl:
            if cmp_kind == "entity":
                same = _normalize_legal_name(str(v_inv)) == _normalize_legal_name(str(v_pkl))
            elif cmp_kind == "text":
                same = re.sub(r"\W+", "", str(v_inv).lower()) == re.sub(r"\W+", "", str(v_pkl).lower())
            else:
                same = str(v_inv).strip().upper() == str(v_pkl).strip().upper()
            if not same:
                results.append(_make_finding(
                    rule_id=rid, check=chk, rule_name=rname,
                    category="Supporting Reference", documents_compared=["commercial_invoice", "packing_list"],
                    fields=[chk], comparison_method=cmp_kind,
                    status="MISMATCH", severity="HIGH" if blocks else "MEDIUM",
                    invoice_val=v_inv, packing_list_val=v_pkl, shipment_twin_val=v_twin,
                    difference=f"{v_inv} vs {v_pkl}",
                    message=f"{rname} mismatch: Invoice '{v_inv}' vs Packing List '{v_pkl}'.",
                    explanation=f"Supporting reference {rname} differs between Invoice and Packing List.",
                    suggested_action=f"Verify and align {rname} across both documents.",
                    source_reference="Supporting Document Cross-Check", blocks_approval=blocks,
                ))
            else:
                doc_val_ref = v_inv or v_pkl
                twin_mismatch = False
                if v_twin and doc_val_ref:
                    if cmp_kind == "entity":
                        twin_mismatch = _normalize_legal_name(str(v_twin)) != _normalize_legal_name(str(doc_val_ref))
                    elif cmp_kind == "text":
                        twin_mismatch = re.sub(r"\W+", "", str(v_twin).lower()) != re.sub(r"\W+", "", str(doc_val_ref).lower())
                    else:
                        twin_mismatch = str(v_twin).strip().upper() != str(doc_val_ref).strip().upper()
                if twin_mismatch and blocks:
                    results.append(_make_finding(
                        rule_id=rid, check=chk, rule_name=rname,
                        category="Supporting Reference", documents_compared=["commercial_invoice", "packing_list", "shipment_twin"],
                        fields=[chk], comparison_method="three_way_comparison",
                        status="MISMATCH", severity="HIGH",
                        invoice_val=v_inv, packing_list_val=v_pkl, shipment_twin_val=v_twin,
                        difference=f"Docs '{doc_val_ref}' vs Twin '{v_twin}'",
                        message=f"{rname} matches on documents ({doc_val_ref}) but differs from Shipment Twin ({v_twin}).",
                        explanation=f"Shipment Twin {rname} contradicts uploaded documents.",
                        suggested_action="Review and correct the shipment fields.",
                        source_reference="3-Way Twin Consistency", blocks_approval=True,
                    ))
                else:
                    results.append(_make_finding(
                        rule_id=rid, check=chk, rule_name=rname,
                        category="Supporting Reference", documents_compared=["commercial_invoice", "packing_list"],
                        fields=[chk], comparison_method=cmp_kind,
                        status="MATCH", severity="INFORMATIONAL",
                        invoice_val=v_inv, packing_list_val=v_pkl, shipment_twin_val=v_twin,
                        message=f"{rname} matches ({v_inv}).",
                        explanation="Aligned across both documents.",
                        suggested_action="None", source_reference="Supporting Document Cross-Check", blocks_approval=False,
                    ))
        else:
            results.append(_make_finding(
                rule_id=rid, check=chk, rule_name=rname,
                category="Supporting Reference", documents_compared=["commercial_invoice", "packing_list"],
                fields=[chk], comparison_method=cmp_kind,
                status="UNVERIFIED", severity="LOW",
                invoice_val=v_inv or "Not stated", packing_list_val=v_pkl or "Not stated", shipment_twin_val=v_twin,
                message=f"{rname} appears on only one document ({v_inv or v_pkl}).",
                explanation="Present on one document only; cannot cross-compare.",
                suggested_action="Confirm if reference is needed on the other document.",
                source_reference="Supporting Document Cross-Check", blocks_approval=False,
            ))

    # Classify discrepancy types (A-F) cleanly on every rule finding
    for r in results:
        dtype, affected = _classify_discrepancy(r, inv, pkl)
        r.discrepancy_type = dtype  # type: ignore[assignment]
        r.affected_document = affected

    # Actionable discrepancies list (keeps backward-compatible non-PASS findings in `findings` PLUS full list in `rules`)
    findings = [
        f.model_dump(mode="json")
        for f in results
        if f.status in {"MISMATCH", "SANITY_FAIL", "MISSING_REQUIRED", "WARNING", "REVIEW_REQUIRED", "UNVERIFIED"}
    ]
    # Add backward-compatible legacy `severity` key ("HIGH" / "MED") alongside rich `rule_severity`
    for fd in findings:
        fd["rule_severity"] = fd["severity"]
        fd["severity"] = fd["legacy_severity"] if fd["legacy_severity"] in {"HIGH", "MED"} else "MED"

    blocking_count = sum(1 for f in results if f.blocks_approval and f.status != "MATCH")
    critical_high_count = sum(
        1 for f in results if f.status in {"MISMATCH", "SANITY_FAIL", "MISSING_REQUIRED", "REVIEW_REQUIRED"} and f.severity in {"CRITICAL", "HIGH"}
    )
    med_count = sum(
        1 for f in results if f.status in {"MISMATCH", "MISSING_REQUIRED", "WARNING", "REVIEW_REQUIRED", "UNVERIFIED"} and f.severity == "MEDIUM"
    )
    extraction_issue = any(
        ev.extraction_status in {"UNREADABLE", "LOW_CONFIDENCE", "AMBIGUOUS"}
        for ev in [*inv.field_evidence.values(), *pkl.field_evidence.values()]
    )

    hs_classification_pending = not inv_hs and not pkl_hs and not (twin and twin.hs_confirmed)
    stage2_blocking_rules = []
    for f in results:
        if not f.blocks_approval or f.status == "MATCH":
            continue
        if f.check == "hs_shipment_twin" and f.status == "UNVERIFIED" and twin and not twin.hs_confirmed:
            continue
        if hs_classification_pending and f.check in {"hs_code_format", "hs_code"}:
            continue
        stage2_blocking_rules.append(f)
    document_stage_passed = (len(stage2_blocking_rules) == 0) and (not extraction_issue)

    documents_score = max(0.0, 100.0 - (critical_high_count * 18.0 + med_count * 8.0))
    consistency_score = max(0.0, 100.0 - (critical_high_count * 22.0 + med_count * 8.0))
    readiness_score = round(
        0.35 * compliance_score
        + 0.25 * documents_score
        + 0.25 * consistency_score
        + 0.15 * claims_score,
        2,
    )

    has_correction = any(
        f.status in {"MISMATCH", "SANITY_FAIL", "MISSING_REQUIRED"}
        and (f.blocks_approval or f.severity in {"CRITICAL", "HIGH"})
        for f in results
    )
    if extraction_issue:
        review_status = "EXTRACTION_REVIEW_REQUIRED"
    elif has_correction or critical_high_count > 0:
        review_status = "CORRECTION_REQUIRED"
    elif blocking_count > 0 or med_count > 0:
        review_status = "DOCUMENT_REVIEW_REQUIRED"
    else:
        review_status = "DOCUMENT_CONSISTENCY_PASSED"

    legacy_status = "ACTION REQUIRED" if (blocking_count > 0 or critical_high_count > 0 or readiness_score < 85.0) else "READY FOR APPROVAL"

    return {
        "shipment_id": twin.shipment_id if twin else None,
        "invoice_document_id": inv.document_id,
        "packing_list_document_id": pkl.document_id,
        "rule_engine_version": RULE_ENGINE_VERSION,
        "checks_run": len(results),
        "rules": [r.model_dump(mode="json") for r in results],
        "findings": findings,
        "line_matches": [m.model_dump(mode="json") for m in line_matches],
        "invoice_extracted": inv.model_dump(mode="json"),
        "packing_list_extracted": pkl.model_dump(mode="json"),
        "summary_counts": {
            "total_rules": len(results),
            "matched": sum(1 for r in results if r.status == "MATCH"),
            "mismatched": sum(1 for r in results if r.status == "MISMATCH"),
            "sanity_fail": sum(1 for r in results if r.status == "SANITY_FAIL"),
            "missing_required": sum(1 for r in results if r.status == "MISSING_REQUIRED"),
            "warnings": sum(1 for r in results if r.status in {"WARNING", "REVIEW_REQUIRED", "UNVERIFIED"}),
            "not_applicable": sum(1 for r in results if r.status in {"NOT_APPLICABLE", "NOT_CHECKED"}),
            "blocking_issues": blocking_count,
            "stage2_blocking_issues": len(stage2_blocking_rules),
        },
        "high_severity_count": critical_high_count,
        "med_severity_count": med_count,
        "readiness_score": readiness_score,
        "review_status": review_status,
        "status": legacy_status,
        "passed": blocking_count == 0 and critical_high_count == 0 and med_count == 0,
        "document_stage_passed": document_stage_passed,
        "hs_classification_pending": hs_classification_pending,
    }


def analyze_and_persist_shipment_documents(
    shipment_id: str,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Load persisted active Invoice & Packing List for shipment_id, enforce Step 01 gate, evaluate 3-way Document DNA, and persist gate state."""
    from app.services.workflow_gate import (
        build_workflow_status_report,
        compute_missing_mandatory_documents,
        require_workflow_stage,
    )

    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT twin_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row:
            raise KeyError(f"Shipment {shipment_id} not found.")
        twin = ShipmentTwin.model_validate_json(row["twin_json"])

        doc_rows = conn.execute(
            """
            SELECT id, doc_type, original_filename, mime_type, file_size, sha256_hash,
                   extraction_status, extracted_json, uploaded_at
            FROM shipment_documents
            WHERE shipment_id = ? AND COALESCE(is_active, 1) = 1
            ORDER BY uploaded_at ASC, id ASC
            """,
            (shipment_id,),
        ).fetchall()

        active_sources: List[ShipmentDocumentSource] = []
        inv_payload: Dict[str, Any] = {}
        pkl_payload: Dict[str, Any] = {}
        for dr in doc_rows:
            parsed_json: Dict[str, Any] = {}
            if dr["extracted_json"]:
                try:
                    parsed_json = json.loads(dr["extracted_json"])
                except ValueError:
                    parsed_json = {}
            rec = parsed_json.get("record") or parsed_json.get("fields") or {}
            fields_dict = parsed_json.get("fields") if isinstance(parsed_json.get("fields"), dict) else {}
            if dr["doc_type"] in {"commercial_invoice", "packing_list"} and isinstance(rec, dict):
                rec = {**rec, "document_id": dr["id"], "original_filename": dr["original_filename"]}
            else:
                rec = None
                fields_dict = {}
            if dr["doc_type"] == "commercial_invoice" and isinstance(rec, dict):
                inv_payload = rec
            elif dr["doc_type"] == "packing_list" and isinstance(rec, dict):
                pkl_payload = rec
            active_sources.append(
                ShipmentDocumentSource(
                    document_id=dr["id"],
                    doc_type=dr["doc_type"],
                    original_filename=dr["original_filename"],
                    mime_type=dr["mime_type"] or "application/pdf",
                    file_size=dr["file_size"],
                    sha256_hash=dr["sha256_hash"],
                    extraction_status=dr["extraction_status"] or "extracted",
                    uploaded_at=dr["uploaded_at"],
                    is_active=True,
                    extracted_fields=fields_dict,
                    extracted_record=rec if isinstance(rec, dict) else None,
                )
            )

        twin = twin.model_copy(update={"source_documents": active_sources})
        require_workflow_stage(
            twin,
            required_stage="document_dna",
            requested_operation="run Document DNA verification",
            db_path=db_path,
        )
        result = evaluate_document_dna(inv_payload, pkl_payload, shipment_twin=twin)

        from app.services.hold_risk import assess_document_risk

        result["hold_risk"] = assess_document_risk(result)
        missing_docs = compute_missing_mandatory_documents(twin)
        doc_stage_passed = bool(result.get("document_stage_passed")) and len(missing_docs) == 0
        result["document_stage_passed"] = doc_stage_passed
        result["missing_mandatory_documents"] = missing_docs

        now = datetime.now(timezone.utc).isoformat()
        twin.doc_dna_passed = doc_stage_passed
        twin.doc_dna_validated_rev = twin.shipment_revision
        twin.doc_dna_stale = False
        if result.get("passed") and twin.hs_confirmed:
            twin.hs_revalidation_required = False
        gate = build_workflow_status_report(twin, doc_dna_report=result)
        twin.workflow_state = gate.workflow_state
        conn.execute(
            """
            UPDATE shipments
            SET doc_dna_passed = ?, doc_dna_validated_rev = ?, doc_dna_report_json = ?,
                workflow_state = ?, twin_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                int(doc_stage_passed),
                twin.shipment_revision,
                json.dumps(result),
                twin.workflow_state,
                twin.model_dump_json(),
                now,
                shipment_id,
            ),
        )
        conn.commit()
        result["workflow_gate"] = gate.model_dump(mode="json")
        return result
    finally:
        conn.close()


def run_8_checks(
    invoice: Dict[str, Any],
    packing_list: Dict[str, Any],
    compliance_score: float = 100.0,
    claims_score: float = 100.0,
) -> Dict[str, Any]:
    """Run legacy 8 deterministic pairwise checks while remaining strictly backward compatible."""
    findings: List[Dict[str, Any]] = []

    inv_exp = str(invoice.get("exporter_name", "")).strip()
    pkl_exp = str(packing_list.get("exporter_name", "")).strip()
    if _normalize_legal_name(inv_exp) != _normalize_legal_name(pkl_exp) or not inv_exp:
        findings.append({
            "check": "exporter_legal_name",
            "severity": "HIGH",
            "invoice_val": inv_exp,
            "packing_list_val": pkl_exp,
            "message": "Exporter legal name mismatch or missing.",
        })

    inv_hs, _, _ = normalize_hs_code(str(invoice.get("hs_code", "")))
    pkl_hs, _, _ = normalize_hs_code(str(packing_list.get("hs_code", "")))
    if (inv_hs or "") != (pkl_hs or "") or not inv_hs:
        findings.append({
            "check": "hs_code",
            "severity": "HIGH",
            "invoice_val": inv_hs or "",
            "packing_list_val": pkl_hs or "",
            "message": "HS code mismatch between Invoice and Packing List.",
        })

    inv_qty = _to_decimal(invoice.get("quantity")) or Decimal("0")
    pkl_qty = _to_decimal(packing_list.get("quantity")) or Decimal("0")
    if inv_qty != pkl_qty:
        findings.append({
            "check": "quantity",
            "severity": "HIGH",
            "invoice_val": float(inv_qty),
            "packing_list_val": float(pkl_qty),
            "message": f"Quantity mismatch: Invoice {float(inv_qty)} vs Packing List {float(pkl_qty)}.",
        })

    inv_uqc = normalize_unit(str(invoice.get("uqc", "PCS"))) or "PCS"
    pkl_uqc = normalize_unit(str(packing_list.get("uqc", "PCS"))) or "PCS"
    if inv_uqc != pkl_uqc:
        findings.append({
            "check": "uqc",
            "severity": "MED",
            "invoice_val": inv_uqc,
            "packing_list_val": pkl_uqc,
            "message": f"UQC mismatch: {inv_uqc} vs {pkl_uqc}.",
        })

    inv_wt = _to_decimal(invoice.get("net_weight_kg")) or Decimal("0")
    pkl_wt = _to_decimal(packing_list.get("net_weight_kg")) or Decimal("0")
    if abs(inv_wt - pkl_wt) > WEIGHT_ROUNDING_TOLERANCE_KG:
        findings.append({
            "check": "net_weight",
            "severity": "HIGH",
            "invoice_val": float(inv_wt),
            "packing_list_val": float(pkl_wt),
            "message": f"Net weight mismatch: Invoice {float(inv_wt)} kg vs Packing List {float(pkl_wt)} kg.",
        })

    incoterm = str(invoice.get("incoterm", "FOB")).strip().upper()
    has_insurance = bool(invoice.get("insurance_ref")) or bool(_to_decimal(invoice.get("insurance_charges")))
    if incoterm == "CIF" and not has_insurance:
        findings.append({
            "check": "incoterm_insurance",
            "severity": "MED",
            "invoice_val": f"{incoterm} (no insurance_ref)",
            "packing_list_val": incoterm,
            "message": "CIF incoterm requires insurance reference.",
        })

    inv_curr = normalize_currency(invoice.get("currency") or "INR") or ""
    inv_val = float(_to_decimal(invoice.get("fob_value_inr") or invoice.get("fob_value") or invoice.get("total_invoice_value")) or Decimal("0"))
    if not inv_curr or inv_val <= 0:
        findings.append({
            "check": "currency_value",
            "severity": "HIGH",
            "invoice_val": f"{inv_curr} {inv_val}",
            "packing_list_val": "N/A",
            "message": "Currency or FOB value is missing or non-positive.",
        })

    inv_origin = normalize_country(str(invoice.get("origin_country", "IN"))) or ""
    has_origin_decl = bool(invoice.get("origin_declaration"))
    if not has_origin_decl or inv_origin != "IN":
        findings.append({
            "check": "origin_declaration",
            "severity": "MED",
            "invoice_val": f"{inv_origin} (decl={has_origin_decl})",
            "packing_list_val": inv_origin,
            "message": "Origin declaration missing or inconsistent.",
        })

    high_count = sum(1 for f in findings if f["severity"] == "HIGH")
    med_count = sum(1 for f in findings if f["severity"] == "MED")
    documents_score = max(0.0, 100.0 - (high_count * 20.0 + med_count * 10.0))
    consistency_score = max(0.0, 100.0 - (high_count * 25.0 + med_count * 10.0))
    readiness_score = round(
        0.35 * compliance_score + 0.25 * documents_score + 0.25 * consistency_score + 0.15 * claims_score,
        2,
    )
    status = "ACTION REQUIRED" if high_count > 0 or readiness_score < 85.0 else "READY FOR APPROVAL"
    return {
        "checks_run": 8,
        "findings": findings,
        "high_severity_count": high_count,
        "med_severity_count": med_count,
        "readiness_score": readiness_score,
        "status": status,
        "passed": len(findings) == 0,
    }


def _apply_draft_fixes(
    invoice: Dict[str, Any],
    packing_list: Dict[str, Any],
    fixes: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Produce non-destructive draft copies while keeping original uploaded data untouched."""
    draft_inv = dict(invoice)
    draft_pkl = dict(packing_list)

    for key in ("quantity", "net_weight_kg", "gross_weight_kg", "hs_code", "exporter_name", "uqc", "incoterm", "package_count"):
        if key in fixes and fixes[key] is not None:
            draft_inv[key] = fixes[key]
            draft_pkl[key] = fixes[key]
    if "insurance_ref" in fixes and fixes["insurance_ref"] is not None:
        draft_inv["insurance_ref"] = fixes["insurance_ref"]
    if fixes.get("generate_origin_declaration", True) and not draft_inv.get("origin_declaration"):
        origin_code = normalize_country(str(draft_inv.get("country_of_origin") or draft_inv.get("origin_country") or "IN")) or "IN"
        draft_inv["origin_declaration"] = (
            f"DRAFT - NOT AN OFFICIAL CERTIFICATE: Goods are of Indian Origin ({origin_code})."
        )
    return draft_inv, draft_pkl


def reconcile_documents(
    invoice: Dict[str, Any],
    packing_list: Dict[str, Any],
    fixes: Dict[str, Any],
    *,
    extended: bool = False,
    shipment_twin: Optional[ShipmentTwin] = None,
) -> Dict[str, Any]:
    """Apply fixes onto a new draft revision (never mutating originals) and re-run checks."""
    draft_invoice, draft_packing_list = _apply_draft_fixes(invoice, packing_list, fixes)
    if extended:
        before = evaluate_document_dna(invoice, packing_list, shipment_twin=shipment_twin)
        after = evaluate_document_dna(draft_invoice, draft_packing_list, shipment_twin=shipment_twin)
    else:
        before = run_8_checks(invoice, packing_list)
        after = run_8_checks(draft_invoice, draft_packing_list)

    return {
        "original_preserved": True,
        "draft_invoice": draft_invoice,
        "draft_packing_list": draft_packing_list,
        "before": before,
        "after": after,
    }
