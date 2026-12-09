"""Document DNA 8-check pairwise verification and draft reconciliation service."""

from typing import Any, Dict, List, Optional, Tuple


def run_8_checks(
    invoice: Dict[str, Any],
    packing_list: Dict[str, Any],
    compliance_score: float = 100.0,
    claims_score: float = 100.0,
) -> Dict[str, Any]:
    """Run 8 deterministic pairwise checks between Commercial Invoice and Packing List."""
    findings: List[Dict[str, Any]] = []

    # 1. Exporter legal name
    inv_exp = str(invoice.get("exporter_name", "")).strip()
    pkl_exp = str(packing_list.get("exporter_name", "")).strip()
    if inv_exp.lower() != pkl_exp.lower() or not inv_exp:
        findings.append({
            "check": "exporter_legal_name",
            "severity": "HIGH",
            "invoice_val": inv_exp,
            "packing_list_val": pkl_exp,
            "message": "Exporter legal name mismatch or missing.",
        })

    # 2. HS code
    inv_hs = str(invoice.get("hs_code", "")).strip()
    pkl_hs = str(packing_list.get("hs_code", "")).strip()
    if inv_hs != pkl_hs or not inv_hs:
        findings.append({
            "check": "hs_code",
            "severity": "HIGH",
            "invoice_val": inv_hs,
            "packing_list_val": pkl_hs,
            "message": "HS code mismatch between Invoice and Packing List.",
        })

    # 3. Quantity (zero-tolerance)
    inv_qty = float(invoice.get("quantity", 0))
    pkl_qty = float(packing_list.get("quantity", 0))
    if inv_qty != pkl_qty:
        findings.append({
            "check": "quantity",
            "severity": "HIGH",
            "invoice_val": inv_qty,
            "packing_list_val": pkl_qty,
            "message": f"Quantity mismatch: Invoice {inv_qty} vs Packing List {pkl_qty}.",
        })

    # 4. UQC
    inv_uqc = str(invoice.get("uqc", "PCS")).strip().upper()
    pkl_uqc = str(packing_list.get("uqc", "PCS")).strip().upper()
    if inv_uqc != pkl_uqc:
        findings.append({
            "check": "uqc",
            "severity": "MED",
            "invoice_val": inv_uqc,
            "packing_list_val": pkl_uqc,
            "message": f"UQC mismatch: {inv_uqc} vs {pkl_uqc}.",
        })

    # 5. Net weight
    inv_wt = float(invoice.get("net_weight_kg", 0))
    pkl_wt = float(packing_list.get("net_weight_kg", 0))
    if inv_wt != pkl_wt:
        findings.append({
            "check": "net_weight",
            "severity": "HIGH",
            "invoice_val": inv_wt,
            "packing_list_val": pkl_wt,
            "message": f"Net weight mismatch: Invoice {inv_wt} kg vs Packing List {pkl_wt} kg.",
        })

    # 6. Incoterm vs freight/insurance presence
    incoterm = str(invoice.get("incoterm", "FOB")).strip().upper()
    has_insurance = bool(invoice.get("insurance_ref"))
    if incoterm == "CIF" and not has_insurance:
        findings.append({
            "check": "incoterm_insurance",
            "severity": "MED",
            "invoice_val": f"{incoterm} (no insurance_ref)",
            "packing_list_val": incoterm,
            "message": "CIF incoterm requires insurance reference.",
        })

    # 7. Currency / value
    inv_curr = str(invoice.get("currency", "INR")).strip().upper()
    inv_val = float(invoice.get("fob_value_inr", 0))
    if not inv_curr or inv_val <= 0:
        findings.append({
            "check": "currency_value",
            "severity": "HIGH",
            "invoice_val": f"{inv_curr} {inv_val}",
            "packing_list_val": "N/A",
            "message": "Currency or FOB value is missing or non-positive.",
        })

    # 8. Origin declaration presence/consistency
    inv_origin = str(invoice.get("origin_country", "IN")).strip().upper()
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
        0.35 * compliance_score
        + 0.25 * documents_score
        + 0.25 * consistency_score
        + 0.15 * claims_score,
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


def reconcile_documents(
    invoice: Dict[str, Any],
    packing_list: Dict[str, Any],
    fixes: Dict[str, Any],
) -> Dict[str, Any]:
    """Apply fixes onto a new draft revision (never mutating originals) and re-run 8 checks."""
    before = run_8_checks(invoice, packing_list)

    draft_invoice = dict(invoice)
    draft_packing_list = dict(packing_list)

    if "quantity" in fixes:
        draft_packing_list["quantity"] = fixes["quantity"]
        draft_invoice["quantity"] = fixes["quantity"]
    if "net_weight_kg" in fixes:
        draft_packing_list["net_weight_kg"] = fixes["net_weight_kg"]
        draft_invoice["net_weight_kg"] = fixes["net_weight_kg"]
    if "insurance_ref" in fixes:
        draft_invoice["insurance_ref"] = fixes["insurance_ref"]
    if fixes.get("generate_origin_declaration", True) and not draft_invoice.get("origin_declaration"):
        draft_invoice["origin_declaration"] = (
            "DRAFT - NOT AN OFFICIAL CERTIFICATE: Goods are of Indian Origin (IN)."
        )

    after = run_8_checks(draft_invoice, draft_packing_list)

    return {
        "original_preserved": True,
        "draft_invoice": draft_invoice,
        "draft_packing_list": draft_packing_list,
        "before": before,
        "after": after,
    }
