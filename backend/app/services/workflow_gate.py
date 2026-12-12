"""Centralized PRAMAAN workflow state machine, required-field validator & progression gates."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.database import get_connection
from app.schemas import (
    RequiredFieldDefinition,
    ShipmentTwin,
    WorkflowStageInfo,
    WorkflowStatusReport,
)

INVALID_PLACEHOLDERS = {
    "unknown",
    "n/a",
    "na",
    "none",
    "null",
    "tbd",
    "pending",
    "missing",
    "-",
    "--",
    "not provided",
    "not stated",
}

INTAKE_REQUIRED_FIELD_DEFINITIONS: List[RequiredFieldDefinition] = [
    RequiredFieldDefinition(
        field="exporter_name",
        label="Exporter Legal Name",
        question="What is the exporter's legal name?",
        kind="text",
        placeholder="e.g. Acme Exports Pvt Ltd",
        helper="Legal entity name matching Commercial Invoice, Packing List, and IEC.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="iec_code",
        label="Importer-Exporter Code (IEC)",
        question="Provide your 10-character Importer-Exporter Code (IEC).",
        kind="text",
        placeholder="e.g. AAACK1234F",
        helper="10-character alphanumeric DGFT IEC required for Shipping Bill filing.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="exporter_type",
        label="Exporter Category",
        question="What is your exporter category?",
        kind="select",
        options=["Manufacturer Exporter", "Merchant Exporter", "Status Holder"],
        helper="Determines eligibility under RoSCTL, Drawback, and Status Holder norms.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="gst_route",
        label="GST Export Route",
        question="Which GST export route applies?",
        kind="select",
        options=["LUT", "IGST"],
        helper="LUT exports zero-rate IGST upfront; IGST-paid claims refund post-EGM.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="input_sourcing",
        label="Input Sourcing Mode",
        question="How are manufacturing inputs sourced?",
        kind="select",
        options=["Domestic", "Imported / AA", "Mixed"],
        helper="Advance Authorisation (AA) triggers mutual exclusion with standard RoSCTL/DBK rules.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="product_description",
        label="Product Description",
        question="What product is being exported?",
        kind="text",
        placeholder="e.g. 100% Cotton Knitted Men's T-Shirts",
        helper="Clear commercial goods description matching your invoice.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="quantity",
        label="Quantity",
        question="What is the shipment quantity?",
        kind="number",
        placeholder="e.g. 1200",
        helper="Positive commercial quantity matching Invoice and Packing List.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="unit",
        label="Quantity Unit (UQC)",
        question="What is the unit of quantity?",
        kind="text",
        placeholder="e.g. PCS, KG, NOS",
        helper="Standard Customs UQC (e.g. PCS, KG, NOS, MTR, SET).",
        required=True,
    ),
    RequiredFieldDefinition(
        field="fob_currency",
        label="Currency",
        question="What is the 3-letter invoice currency code?",
        kind="text",
        placeholder="e.g. INR, USD, EUR",
        helper="3-letter ISO currency code used on Commercial Invoice.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="fob_value",
        label="FOB / Commercial Value",
        question="What is the FOB or commercial valuation?",
        kind="number",
        placeholder="e.g. 4200000",
        helper="Positive shipment valuation in the invoice currency.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="net_weight_kg",
        label="Net Weight (kg)",
        question="What is the total net weight in kg?",
        kind="number",
        placeholder="e.g. 1250",
        helper="Net cargo weight in kg matching the Packing List.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="gross_weight_kg",
        label="Gross Weight (kg)",
        question="What is the total gross weight in kg?",
        kind="number",
        placeholder="e.g. 1320",
        helper="Gross cargo weight in kg; must be greater than or equal to net weight.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="origin_country",
        label="Origin Country",
        question="What is the 2-letter origin country code?",
        kind="text",
        placeholder="e.g. IN",
        helper="2-letter ISO code for origin country (verified explicitly).",
        required=True,
    ),
    RequiredFieldDefinition(
        field="destination_country",
        label="Destination Country",
        question="What is the 2-letter destination country code?",
        kind="text",
        placeholder="e.g. DE, AE, US",
        helper="2-letter ISO code of the export destination country.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="incoterm",
        label="Incoterm",
        question="Which Incoterm governs this shipment?",
        kind="text",
        placeholder="e.g. FOB, CIF, EXW",
        helper="Commercial delivery term (FOB, CIF, CFR, EXW, DDP, etc.).",
        required=True,
    ),
    RequiredFieldDefinition(
        field="payment_terms",
        label="Payment Terms",
        question="What are the contract payment terms?",
        kind="text",
        placeholder="e.g. LC, Advance, DA 30 Days",
        helper="Payment settlement terms agreed with the buyer.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="shipment_date",
        label="Shipment / Export Date",
        question="What is the expected or actual shipment date?",
        kind="date",
        placeholder="YYYY-MM-DD",
        helper="Determines policy effective-date window in TradeGraph and BenefitIQ.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="invoice_number",
        label="Invoice Number",
        question="What is the Commercial Invoice number?",
        kind="text",
        placeholder="e.g. AEE-2026-089",
        helper="Commercial Invoice reference shared with Customs.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="invoice_date",
        label="Invoice Date",
        question="What is the Commercial Invoice date?",
        kind="date",
        placeholder="YYYY-MM-DD",
        helper="Issue date printed on the Commercial Invoice.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="importer_name",
        label="Importer / Buyer Name",
        question="Who is the foreign buyer / importer?",
        kind="text",
        placeholder="e.g. Emirates Kitchen Solutions LLC",
        helper="Buyer legal name declared on Commercial Invoice.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="importer_country",
        label="Importer Country",
        question="What is the importer country?",
        kind="text",
        placeholder="e.g. AE, DE, US",
        helper="Country where the buyer / consignee is located.",
        required=True,
    ),
    RequiredFieldDefinition(
        field="package_count",
        label="Package Count",
        question="How many total packages / cartons / bags are in this shipment?",
        kind="number",
        placeholder="e.g. 120",
        helper="Required when goods are packed in packages/cartons/bags/pallets.",
        required=False,
        conditional_note="Required if packaging units or package types are declared.",
    ),
]

INTAKE_FIELD_BY_NAME: Dict[str, RequiredFieldDefinition] = {
    d.field: d for d in INTAKE_REQUIRED_FIELD_DEFINITIONS
}


class WorkflowBlockedError(Exception):
    """Structured workflow prerequisite failure for API 409 Conflict responses."""

    def __init__(
        self,
        *,
        shipment_id: str,
        current_stage: str,
        requested_operation: str,
        missing_prerequisites: List[str],
        blocking_discrepancies: Optional[List[str]] = None,
        recommended_next_action: str,
        status_code: int = 409,
    ) -> None:
        self.shipment_id = shipment_id
        self.current_stage = current_stage
        self.requested_operation = requested_operation
        self.missing_prerequisites = missing_prerequisites
        self.blocking_discrepancies = blocking_discrepancies or []
        self.recommended_next_action = recommended_next_action
        self.status_code = status_code
        super().__init__(recommended_next_action)

    def to_detail(self) -> Dict[str, Any]:
        return {
            "code": "WORKFLOW_PREREQUISITE_NOT_MET",
            "shipment_id": self.shipment_id,
            "current_stage": self.current_stage,
            "requested_operation": self.requested_operation,
            "missing_prerequisites": self.missing_prerequisites,
            "blocking_discrepancies": self.blocking_discrepancies,
            "recommended_next_action": self.recommended_next_action,
            "message": self.recommended_next_action,
        }


def is_placeholder_or_empty(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        cleaned = value.strip().lower()
        return not cleaned or cleaned in INVALID_PLACEHOLDERS
    return False


def detect_missing_intake_fields(twin: ShipmentTwin) -> Tuple[List[str], List[str]]:
    """Evaluate all required and applicable Shipment Twin fields strictly."""
    missing: List[str] = []
    questions: List[str] = []

    def _add(field_name: str, custom_msg: Optional[str] = None) -> None:
        if field_name not in missing:
            missing.append(field_name)
            defn = INTAKE_FIELD_BY_NAME.get(field_name)
            questions.append(custom_msg or (defn.question if defn else f"Provide valid {field_name}."))

    # Core exporter & compliance fields
    if is_placeholder_or_empty(twin.exporter_name):
        _add("exporter_name")
    if not twin.iec_code or not re.fullmatch(r"[A-Z0-9]{10}", twin.iec_code.strip().upper()):
        _add("iec_code")
    if twin.exporter_type not in {"Manufacturer Exporter", "Merchant Exporter", "Status Holder"}:
        _add("exporter_type")
    if twin.gst_route not in {"LUT", "IGST"}:
        _add("gst_route")
    if twin.input_sourcing not in {"Domestic", "Imported / AA", "Mixed"}:
        _add("input_sourcing")

    # Product & physical quantities
    if is_placeholder_or_empty(twin.product_description):
        _add("product_description")
    if not twin.quantity or float(twin.quantity) <= 0:
        _add("quantity")
    if is_placeholder_or_empty(twin.unit):
        _add("unit")
    if not twin.net_weight_kg or float(twin.net_weight_kg) <= 0:
        _add("net_weight_kg")
    if not twin.gross_weight_kg or float(twin.gross_weight_kg) <= 0:
        _add("gross_weight_kg")
    elif float(twin.net_weight_kg or 0) > 0 and float(twin.gross_weight_kg) < float(twin.net_weight_kg):
        _add("gross_weight_kg", "Gross weight cannot be less than net weight.")

    if (twin.package_type and not is_placeholder_or_empty(twin.package_type)) and not (
        twin.package_count and int(twin.package_count) > 0
    ):
        _add("package_count")

    # Valuation & trade terms
    if not twin.fob_currency or not re.fullmatch(r"[A-Z]{3}", twin.fob_currency.strip().upper()):
        _add("fob_currency")
    has_val = float(twin.fob_value or 0) > 0 or float(twin.invoice_value or 0) > 0 or float(twin.fob_value_inr or 0) > 0
    if not has_val:
        _add("fob_value")
    if is_placeholder_or_empty(twin.origin_country) or (
        twin.origin_country_inferred and not twin.origin_country_verified
    ):
        _add("origin_country")
    if is_placeholder_or_empty(twin.destination_country):
        _add("destination_country")
    if is_placeholder_or_empty(twin.incoterm):
        _add("incoterm")
    if is_placeholder_or_empty(twin.payment_terms):
        _add("payment_terms")
    if not twin.shipment_date:
        _add("shipment_date")
    if is_placeholder_or_empty(twin.invoice_number):
        _add("invoice_number")
    if not twin.invoice_date:
        _add("invoice_date")
    if is_placeholder_or_empty(twin.importer_name):
        _add("importer_name")
    if is_placeholder_or_empty(twin.importer_country):
        _add("importer_country")

    return missing, questions


MANDATORY_DOCUMENT_SPECS: List[Tuple[str, str]] = [
    ("commercial_invoice", "Commercial Invoice"),
    ("packing_list", "Packing List"),
    ("buyer_po", "Buyer Purchase Order"),
    ("supplier_invoice", "Supplier Invoice"),
    ("production_technical_specification", "Production Technical Specification"),
    ("manufacturer_declaration", "Manufacturer Declaration"),
    ("bill_of_lading", "Bill of Lading"),
    ("country_of_origin_marking_evidence", "Country of Origin Marking Evidence"),
]


def compute_missing_mandatory_documents(twin: ShipmentTwin) -> List[str]:
    active_docs = [d for d in (twin.source_documents or []) if getattr(d, "is_active", True)]
    doc_types = {d.doc_type for d in active_docs}
    return [
        label
        for doc_type, label in MANDATORY_DOCUMENT_SPECS
        if doc_type not in doc_types
    ]


def compute_uploaded_mandatory_categories(twin: ShipmentTwin) -> List[str]:
    active_docs = [d for d in (twin.source_documents or []) if getattr(d, "is_active", True)]
    doc_types = {d.doc_type for d in active_docs}
    return [
        label
        for doc_type, label in MANDATORY_DOCUMENT_SPECS
        if doc_type in doc_types
    ]


def detect_declared_hs_mode(twin: ShipmentTwin) -> str:
    active_docs = [d for d in (twin.source_documents or []) if getattr(d, "is_active", True)]
    inv_doc = next((d for d in reversed(active_docs) if d.doc_type == "commercial_invoice"), None)
    pkl_doc = next((d for d in reversed(active_docs) if d.doc_type == "packing_list"), None)

    inv_rec = (inv_doc.extracted_record or inv_doc.extracted_fields) if inv_doc else {}
    pkl_rec = (pkl_doc.extracted_record or pkl_doc.extracted_fields) if pkl_doc else {}

    line_items = list(inv_rec.get("line_items") or []) if isinstance(inv_rec, dict) else []
    distinct_descs = {
        str(li.get("description") or "").strip().lower()
        for li in line_items
        if isinstance(li, dict) and str(li.get("description") or "").strip()
    }
    if len(distinct_descs) > 1:
        return "multi_item"

    inv_hs = str(inv_rec.get("hs_code") or "").strip() if isinstance(inv_rec, dict) else ""
    pkl_hs = str(pkl_rec.get("hs_code") or "").strip() if isinstance(pkl_rec, dict) else ""
    if inv_hs or pkl_hs:
        return "declared_verification"
    return "ai_generation"


def build_workflow_status_report(
    twin: ShipmentTwin,
    doc_dna_report: Optional[Dict[str, Any]] = None,
) -> WorkflowStatusReport:
    """Compute unified workflow stage machine and exact progression gates."""
    missing_fields, _ = detect_missing_intake_fields(twin)
    missing_docs = compute_missing_mandatory_documents(twin)
    uploaded_doc_categories = compute_uploaded_mandatory_categories(twin)
    active_docs = [d for d in (twin.source_documents or []) if getattr(d, "is_active", True)]
    pending_extraction = any(
        d.doc_type in {"commercial_invoice", "packing_list"}
        and d.extraction_status not in {"extracted", "needs_review"}
        for d in active_docs
    )

    intake_ready = (
        len(missing_fields) == 0
        and len(missing_docs) == 0
        and not pending_extraction
    )

    intake_reasons: List[str] = []
    if missing_docs:
        intake_reasons.append(
            f"Upload the following mandatory documents before continuing: {', '.join(missing_docs)}."
        )
    if pending_extraction:
        intake_reasons.append("Wait for document extraction to finish or replace failed documents.")
    if missing_fields:
        labels = [
            INTAKE_FIELD_BY_NAME[f].label if f in INTAKE_FIELD_BY_NAME else f
            for f in missing_fields
        ]
        intake_reasons.append(
            f"Complete required shipment fields before proceeding: {', '.join(labels)}."
        )

    intake_status: str
    if intake_ready:
        intake_status = "completed"
    elif twin.product_description or active_docs or twin.exporter_name:
        intake_status = "in_progress"
    else:
        intake_status = "not_started"

    # Document DNA stage evaluation
    doc_stale = bool(
        twin.doc_dna_stale
        or (
            twin.doc_dna_validated_rev is not None
            and twin.doc_dna_validated_rev != twin.shipment_revision
        )
    )
    doc_passed_current = bool(
        twin.doc_dna_passed
        and not doc_stale
        and twin.doc_dna_validated_rev == twin.shipment_revision
        and len(missing_docs) == 0
    )

    blocking_discrepancies: List[str] = []
    review_status = None
    if doc_dna_report and isinstance(doc_dna_report, dict):
        review_status = doc_dna_report.get("review_status")
        for rule in doc_dna_report.get("rules") or []:
            if not isinstance(rule, dict):
                continue
            r_status = rule.get("status")
            chk = rule.get("check")
            # Pending human HS confirmation in Step 03 does NOT block Step 02 -> Step 03
            if chk == "hs_shipment_twin" and r_status == "UNVERIFIED" and not twin.hs_confirmed:
                continue
            if chk in {"hs_code_format", "hs_code", "hs_catalogue_validity", "hs_product_compatibility"}:
                # If neither doc has an HS code and doc_dna_report marks doc stage pending HS, allow Step 03 AI generation
                if doc_dna_report.get("hs_classification_pending") and chk in {"hs_code_format", "hs_code"}:
                    continue
            if rule.get("blocks_approval") and r_status not in {"MATCH", "NOT_APPLICABLE"}:
                blocking_discrepancies.append(str(rule.get("message") or chk))

    doc_dna_reasons: List[str] = []
    if not intake_ready:
        doc_dna_reasons.extend(intake_reasons)
    elif doc_stale:
        doc_dna_reasons.append(
            "Shipment fields or documents changed since the last Document DNA check. Re-run validation."
        )
    elif not doc_passed_current:
        if blocking_discrepancies:
            doc_dna_reasons.extend(blocking_discrepancies[:5])
        else:
            doc_dna_reasons.append(
                "Run and pass Document Check cross-validation between Commercial Invoice, Packing List, and Shipment Twin."
            )

    if not intake_ready:
        doc_dna_stage_status = "locked"
    elif doc_stale:
        doc_dna_stage_status = "stale"
    elif doc_passed_current:
        doc_dna_stage_status = "completed"
    elif review_status == "EXTRACTION_REVIEW_REQUIRED":
        doc_dna_stage_status = "review_required"
    elif blocking_discrepancies or review_status == "CORRECTION_REQUIRED":
        doc_dna_stage_status = "correction_required"
    else:
        doc_dna_stage_status = "in_progress"

    # HS Intelligence stage
    hs_unlocked = intake_ready and doc_passed_current
    hs_mode = detect_declared_hs_mode(twin) if hs_unlocked else "pending"
    hs_confirmed = bool(twin.hs_confirmed and twin.confirmed_hs8)
    hs_reasons: List[str] = []
    if not hs_unlocked:
        hs_reasons = doc_dna_reasons or [
            "Resolve Document Check discrepancies to unlock HS Verification & Classification."
        ]
    elif not hs_confirmed:
        hs_reasons.append("Confirm the 8-digit ITC-HS code in HS Intelligence.")

    if not hs_unlocked:
        hs_stage_status = "locked"
    elif hs_confirmed:
        hs_stage_status = "completed"
    elif twin.hs_code:
        hs_stage_status = "review_required"
    else:
        hs_stage_status = "in_progress"

    # Revalidation warning if HS confirmed differed from docs or docs had no HS
    hs_reval_req = bool(twin.hs_revalidation_required)
    downstream_unlocked = hs_unlocked and hs_confirmed
    downstream_reasons = (
        hs_reasons
        if not downstream_unlocked
        else (
            ["Revalidate updated documents containing the confirmed HS code before final approval."]
            if hs_reval_req
            else []
        )
    )

    passport_unlocked = downstream_unlocked and not hs_reval_req
    passport_reasons = list(downstream_reasons)

    # Top-level workflow_state matching Section 20 state names
    if twin.status == "approved":
        wf_state = "APPROVED"
    elif not intake_ready:
        wf_state = "INTAKE_INCOMPLETE" if (twin.product_description or active_docs) else "DRAFT"
    elif pending_extraction:
        wf_state = "DOCUMENT_EXTRACTION_PENDING"
    elif not doc_passed_current:
        if review_status == "EXTRACTION_REVIEW_REQUIRED":
            wf_state = "DOCUMENT_REVIEW_REQUIRED"
        elif blocking_discrepancies or review_status == "CORRECTION_REQUIRED":
            wf_state = "DOCUMENT_CORRECTION_REQUIRED"
        else:
            wf_state = "INTAKE_COMPLETE"
    elif not hs_confirmed:
        wf_state = (
            "HS_VERIFICATION_PENDING"
            if hs_mode == "declared_verification"
            else "HS_CLASSIFICATION_REQUIRED"
        )
    elif hs_reval_req:
        wf_state = "HS_REVIEW_REQUIRED"
    elif twin.status == "escalated":
        wf_state = "APPROVAL_PENDING"
    else:
        wf_state = "HS_CONFIRMED"

    stages = {
        "intake": WorkflowStageInfo(
            stage="intake",
            step="01",
            label="Shipment Intake",
            status=intake_status,  # type: ignore[arg-type]
            unlocked=True,
            blocking_reasons=intake_reasons,
        ),
        "document_dna": WorkflowStageInfo(
            stage="document_dna",
            step="02",
            label="Document Check",
            status=doc_dna_stage_status,  # type: ignore[arg-type]
            unlocked=intake_ready,
            blocking_reasons=doc_dna_reasons,
        ),
        "hs_intelligence": WorkflowStageInfo(
            stage="hs_intelligence",
            step="03",
            label="HS Code Gate",
            status=hs_stage_status,  # type: ignore[arg-type]
            unlocked=hs_unlocked,
            blocking_reasons=hs_reasons,
        ),
        "tradegraph": WorkflowStageInfo(
            stage="tradegraph",
            step="04",
            label="Rules & Markets",
            status="completed" if downstream_unlocked else "locked",
            unlocked=downstream_unlocked,
            blocking_reasons=downstream_reasons if not downstream_unlocked else [],
        ),
        "benefitiq": WorkflowStageInfo(
            stage="benefitiq",
            step="05",
            label="Incentive Calculator",
            status="completed" if downstream_unlocked else "locked",
            unlocked=downstream_unlocked,
            blocking_reasons=downstream_reasons if not downstream_unlocked else [],
        ),
        "rulepulse": WorkflowStageInfo(
            stage="rulepulse",
            step="06",
            label="Policy Updates",
            status="in_progress" if downstream_unlocked else "not_started",
            unlocked=True,
            blocking_reasons=[],
        ),
        "passport": WorkflowStageInfo(
            stage="passport",
            step="07",
            label="Approval & Export",
            status=(
                "completed"
                if twin.status == "approved"
                else ("stale" if hs_reval_req else ("in_progress" if passport_unlocked else "locked"))
            ),
            unlocked=passport_unlocked,
            blocking_reasons=passport_reasons,
        ),
    }

    return WorkflowStatusReport(
        workflow_state=wf_state,
        shipment_revision=twin.shipment_revision,
        doc_dna_validated_rev=twin.doc_dna_validated_rev,
        doc_dna_passed=doc_passed_current,
        doc_dna_stale=doc_stale,
        hs_revalidation_required=hs_reval_req,
        hs_mode=hs_mode,  # type: ignore[arg-type]
        missing_intake_fields=missing_fields,
        missing_mandatory_documents=missing_docs,
        mandatory_documents_total=len(MANDATORY_DOCUMENT_SPECS),
        mandatory_documents_uploaded=len(uploaded_doc_categories),
        uploaded_document_categories=uploaded_doc_categories,
        blocking_discrepancies=blocking_discrepancies,
        stages=stages,
    )


def load_doc_dna_report(shipment_id: str, db_path: Optional[Path] = None) -> Optional[Dict[str, Any]]:
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            "SELECT doc_dna_report_json FROM shipments WHERE id = ?",
            (shipment_id,),
        ).fetchone()
        if not row or not row["doc_dna_report_json"]:
            return None
        return json.loads(row["doc_dna_report_json"])
    except (ValueError, KeyError):
        return None
    finally:
        conn.close()


def require_workflow_stage(
    twin: ShipmentTwin,
    *,
    required_stage: str,
    requested_operation: str,
    doc_dna_report: Optional[Dict[str, Any]] = None,
    db_path: Optional[Path] = None,
) -> WorkflowStatusReport:
    """Backend authoritative enforcement gate for shipment-dependent API calls."""
    if doc_dna_report is None:
        doc_dna_report = load_doc_dna_report(twin.shipment_id, db_path=db_path)
    report = build_workflow_status_report(twin, doc_dna_report=doc_dna_report)

    stage_info = report.stages.get(required_stage)
    if stage_info and not stage_info.unlocked:
        raise WorkflowBlockedError(
            shipment_id=twin.shipment_id,
            current_stage=report.workflow_state,
            requested_operation=requested_operation,
            missing_prerequisites=stage_info.blocking_reasons,
            blocking_discrepancies=report.blocking_discrepancies,
            recommended_next_action=(
                stage_info.blocking_reasons[0]
                if stage_info.blocking_reasons
                else f"Complete preceding workflow stage before {requested_operation}."
            ),
            status_code=409,
        )

    if required_stage in {"tradegraph", "benefitiq", "passport"} and not (
        twin.hs_confirmed and twin.confirmed_hs8
    ):
        raise WorkflowBlockedError(
            shipment_id=twin.shipment_id,
            current_stage=report.workflow_state,
            requested_operation=requested_operation,
            missing_prerequisites=["Confirm the 8-digit ITC-HS code in HS Intelligence."],
            blocking_discrepancies=report.blocking_discrepancies,
            recommended_next_action="Confirm the 8-digit HS code in HS Intelligence first.",
            status_code=409,
        )

    return report
