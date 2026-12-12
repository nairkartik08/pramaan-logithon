"""Typed Pydantic v2 contracts for PRAMAAN."""

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator


class HSAttributeEvaluation(BaseModel):
    field: str
    label: str
    status: Literal["MATCH", "CONTRADICTION", "UNKNOWN", "NOT_APPLICABLE"]
    product_value: Optional[str] = None
    rule_requirement: Optional[str] = None
    reason: Optional[str] = None


class HSRejectedAlternative(BaseModel):
    hs_code: str
    description: str
    reason: str
    violated_rule: Optional[str] = None


class HSCandidate(BaseModel):
    hs_code: str
    description: str
    score: float
    confidence: float = 0.0
    matched_keywords: List[str] = Field(default_factory=list)
    chapter: Optional[str] = None
    heading: Optional[str] = None
    subheading: Optional[str] = None
    hierarchical_description: Optional[str] = None
    classification_state: Optional[str] = None
    matched_attributes: List[str] = Field(default_factory=list)
    missing_attributes: List[str] = Field(default_factory=list)
    applied_gri_rules: List[str] = Field(default_factory=list)
    verification_status: Optional[str] = None
    source_reference: Optional[str] = None


class HSAttributeQuestion(BaseModel):
    field: str
    label: str
    question: str
    options: List[str] = Field(default_factory=list)


class HSClassifyRequest(BaseModel):
    shipment_id: str
    product_description: Optional[str] = None
    force_regenerate: bool = False


class DeclaredHSVerification(BaseModel):
    hs_code: str
    official_description: Optional[str] = None
    chapter: Optional[str] = None
    heading: Optional[str] = None
    subheading: Optional[str] = None
    invoice_hs_code: Optional[str] = None
    packing_list_hs_code: Optional[str] = None
    invoice_page: Optional[int] = None
    packing_list_page: Optional[int] = None
    source_document_names: List[str] = Field(default_factory=list)
    catalogue_valid: bool = False
    product_compatible: bool = False
    verification_status: Literal[
        "VERIFIED",
        "REVIEW_REQUIRED",
        "INVALID_OR_INCOMPATIBLE",
        "CONFLICT",
    ] = "REVIEW_REQUIRED"
    compatibility_reasons: List[str] = Field(default_factory=list)
    banner_label: str = "HS Code Already Present in Documents"
    human_confirmation_required: bool = True


class LineItemHSClassification(BaseModel):
    item_no: Optional[str] = None
    description: str
    mode: Literal["declared_verification", "ai_generation"]
    declared_hs: Optional[DeclaredHSVerification] = None
    candidates: List[HSCandidate] = Field(default_factory=list)
    status: str = "pending"
    confirmed_hs8: Optional[str] = None


class HSClassifyResponse(BaseModel):
    shipment_id: str
    candidates: List[HSCandidate] = Field(default_factory=list)
    explanation: str
    disambiguation_prompt: Optional[str] = None
    escalate_to_expert: bool = False
    escalation_reason: Optional[str] = None
    attribute_questions: List[HSAttributeQuestion] = Field(default_factory=list)
    original_product_description: Optional[str] = None
    extracted_attributes: Dict[str, Any] = Field(default_factory=dict)
    classification_status: Optional[str] = None
    recommended_hs_code: Optional[str] = None
    official_description: Optional[str] = None
    chapter: Optional[str] = None
    heading: Optional[str] = None
    subheading: Optional[str] = None
    why_this_hs_code: Optional[str] = None
    why_not_alternatives: List[HSRejectedAlternative] = Field(default_factory=list)
    matched_attributes: List[str] = Field(default_factory=list)
    conflicting_attributes: List[str] = Field(default_factory=list)
    missing_attributes: List[str] = Field(default_factory=list)
    relevant_classification_rules: List[str] = Field(default_factory=list)
    official_source_references: List[str] = Field(default_factory=list)
    catalogue_version: Optional[str] = None
    verification_result: Optional[str] = None
    human_confirmation_required: bool = True
    retrieval_mode: Optional[str] = None
    hs_mode: Literal["declared_verification", "ai_generation", "multi_item"] = "ai_generation"
    banner_label: Optional[str] = None
    declared_hs_info: Optional[DeclaredHSVerification] = None
    line_item_classifications: List[LineItemHSClassification] = Field(default_factory=list)
    reassessment_warning: Optional[str] = None


class HSConfirmationRequest(BaseModel):
    shipment_id: str
    hs_code: str
    confirmed_by: str = "exporter"
    override: bool = False


class ExtractionConflict(BaseModel):
    field: str
    source_a: str
    value_a: str
    source_b: str
    value_b: str
    message: str


class DocumentFieldEvidence(BaseModel):
    document_id: Optional[str] = None
    field_name: str
    raw_value: Optional[str] = None
    normalized_value: Optional[Any] = None
    page_number: Optional[int] = None
    source_text: Optional[str] = None
    bbox: Optional[List[float]] = None
    extraction_method: str = "deterministic"
    ocr_confidence: Optional[float] = None
    extraction_status: Literal[
        "EXTRACTED",
        "LOW_CONFIDENCE",
        "UNREADABLE",
        "MISSING",
        "AMBIGUOUS",
        "USER_CONFIRMED",
    ] = "EXTRACTED"


class DocumentLineItem(BaseModel):
    item_no: Optional[str] = None
    sku: Optional[str] = None
    po_line_ref: Optional[str] = None
    description: str = ""
    hs_code: Optional[str] = None
    hs_code_raw: Optional[str] = None
    quantity: Optional[float] = None
    uqc: Optional[str] = None
    uqc_raw: Optional[str] = None
    unit_price: Optional[float] = None
    line_total: Optional[float] = None
    currency: Optional[str] = None
    net_weight_kg: Optional[float] = None
    gross_weight_kg: Optional[float] = None
    package_count: Optional[int] = None
    package_type: Optional[str] = None
    country_of_origin: Optional[str] = None
    attributes: Dict[str, str] = Field(default_factory=dict)
    source_evidence: Optional[DocumentFieldEvidence] = None


DOCUMENT_TYPE_ALIASES: Dict[str, str] = {
    "commercial_invoice": "commercial_invoice",
    "COMMERCIAL_INVOICE": "commercial_invoice",
    "packing_list": "packing_list",
    "PACKING_LIST": "packing_list",
    "buyer_po": "buyer_po",
    "buyer_purchase_order": "buyer_po",
    "BUYER_PURCHASE_ORDER": "buyer_po",
    "BUYER_PO": "buyer_po",
    "supplier_invoice": "supplier_invoice",
    "SUPPLIER_INVOICE": "supplier_invoice",
    "production_technical_specification": "production_technical_specification",
    "PRODUCTION_TECHNICAL_SPECIFICATION": "production_technical_specification",
    "manufacturer_declaration": "manufacturer_declaration",
    "MANUFACTURER_DECLARATION": "manufacturer_declaration",
    "bill_of_lading": "bill_of_lading",
    "BILL_OF_LADING": "bill_of_lading",
    "country_of_origin_marking_evidence": "country_of_origin_marking_evidence",
    "COUNTRY_OF_ORIGIN_MARKING_EVIDENCE": "country_of_origin_marking_evidence",
    "certificate_of_origin": "certificate_of_origin",
    "CERTIFICATE_OF_ORIGIN": "certificate_of_origin",
}

DocumentType = Literal[
    "commercial_invoice",
    "packing_list",
    "buyer_po",
    "supplier_invoice",
    "production_technical_specification",
    "manufacturer_declaration",
    "bill_of_lading",
    "country_of_origin_marking_evidence",
    "certificate_of_origin",
]


def normalize_document_type(raw: str) -> str:
    cleaned = (raw or "").strip()
    if cleaned in DOCUMENT_TYPE_ALIASES:
        return DOCUMENT_TYPE_ALIASES[cleaned]
    lowered = cleaned.lower()
    if lowered in DOCUMENT_TYPE_ALIASES:
        return DOCUMENT_TYPE_ALIASES[lowered]
    return cleaned


class ExtractedDocumentRecord(BaseModel):
    document_id: Optional[str] = None
    doc_type: DocumentType
    original_filename: Optional[str] = None
    document_kind: Optional[str] = None
    page_count: int = 1
    extraction_methods: List[str] = Field(default_factory=list)
    overall_ocr_confidence: Optional[float] = None
    quality_warnings: List[str] = Field(default_factory=list)

    # A. Exporter & Importer Identity
    exporter_name: Optional[str] = None
    exporter_address: Optional[str] = None
    iec_code: Optional[str] = None
    gstin: Optional[str] = None
    pan: Optional[str] = None
    exporter_type: Optional[str] = None
    importer_name: Optional[str] = None
    importer_address: Optional[str] = None
    importer_country: Optional[str] = None
    consignee_name: Optional[str] = None
    consignee_address: Optional[str] = None
    notify_party: Optional[str] = None

    # B. Document References
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    related_invoice_number: Optional[str] = None
    related_invoice_date: Optional[str] = None
    packing_list_number: Optional[str] = None
    packing_list_date: Optional[str] = None
    po_number: Optional[str] = None
    po_date: Optional[str] = None
    lc_reference: Optional[str] = None
    shipment_ref: Optional[str] = None

    # C. Product Information
    product_description: Optional[str] = None
    product_name: Optional[str] = None
    sku: Optional[str] = None
    hs_code: Optional[str] = None
    hs_code_raw: Optional[str] = None
    product_material: Optional[str] = None
    product_composition: Optional[str] = None
    product_specifications: Optional[str] = None
    product_variant: Optional[str] = None
    country_of_origin: Optional[str] = None
    origin_declaration: Optional[str] = None

    # D. Quantity & Packaging
    quantity: Optional[float] = None
    uqc: Optional[str] = None
    uqc_raw: Optional[str] = None
    package_count: Optional[int] = None
    carton_count: Optional[int] = None
    bag_count: Optional[int] = None
    pallet_count: Optional[int] = None
    package_type: Optional[str] = None
    qty_per_package: Optional[float] = None
    package_markings: Optional[str] = None
    package_numbers: Optional[str] = None

    # E. Weight & Dimensions
    net_weight_kg: Optional[float] = None
    gross_weight_kg: Optional[float] = None
    weight_unit: Optional[str] = None
    package_dimensions: Optional[str] = None
    cbm: Optional[float] = None

    # F. Commercial & Financial
    currency: Optional[str] = None
    unit_price: Optional[float] = None
    subtotal: Optional[float] = None
    discount: Optional[float] = None
    freight_charges: Optional[float] = None
    insurance_charges: Optional[float] = None
    insurance_ref: Optional[str] = None
    other_charges: Optional[float] = None
    tax_amount: Optional[float] = None
    total_invoice_value: Optional[float] = None
    fob_value: Optional[float] = None
    fob_value_inr: Optional[float] = None
    cif_value: Optional[float] = None
    cfr_value: Optional[float] = None
    incoterm: Optional[str] = None
    incoterm_location: Optional[str] = None
    payment_terms: Optional[str] = None

    # G. Shipment Info
    origin_country: Optional[str] = None
    country_of_dispatch: Optional[str] = None
    destination_country: Optional[str] = None
    port_of_loading: Optional[str] = None
    port_of_discharge: Optional[str] = None
    final_destination: Optional[str] = None
    shipment_date: Optional[str] = None
    transport_mode: Optional[str] = None
    vessel_flight_ref: Optional[str] = None
    container_number: Optional[str] = None

    # H. Additional Export Info
    gst_route: Optional[str] = None
    input_sourcing: Optional[str] = None
    exporter_regime: Optional[str] = None
    trade_agreement: Optional[str] = None
    license_ref: Optional[str] = None
    coo_ref: Optional[str] = None

    line_items: List[DocumentLineItem] = Field(default_factory=list)
    field_evidence: Dict[str, DocumentFieldEvidence] = Field(default_factory=dict)


class FieldSourceValue(BaseModel):
    source_type: str
    source_label: str
    document_id: Optional[str] = None
    page_number: Optional[int] = None
    raw_value: Optional[str] = None
    normalized_value: Optional[Any] = None
    extraction_status: str = "EXTRACTED"


class FieldResolutionEntry(BaseModel):
    field: str
    resolution_status: Literal[
        "CONSISTENT",
        "SINGLE_SOURCE",
        "CONFLICT",
        "MISSING",
        "EXTRACTION_REVIEW_REQUIRED",
        "USER_EDITED",
        "NOT_APPLICABLE",
    ]
    resolved_value: Optional[Any] = None
    user_confirmed: bool = False
    conflict_status: bool = False
    sources: List[FieldSourceValue] = Field(default_factory=list)


class WorkflowStageInfo(BaseModel):
    stage: str
    step: str
    label: str
    status: Literal[
        "not_started",
        "in_progress",
        "completed",
        "locked",
        "correction_required",
        "review_required",
        "stale",
    ]
    unlocked: bool
    blocking_reasons: List[str] = Field(default_factory=list)


class WorkflowStatusReport(BaseModel):
    workflow_state: str
    shipment_revision: int = 1
    doc_dna_validated_rev: Optional[int] = None
    doc_dna_passed: bool = False
    doc_dna_stale: bool = False
    hs_revalidation_required: bool = False
    hs_mode: Optional[
        Literal["declared_verification", "ai_generation", "multi_item", "pending"]
    ] = None
    missing_intake_fields: List[str] = Field(default_factory=list)
    missing_mandatory_documents: List[str] = Field(default_factory=list)
    mandatory_documents_total: int = 8
    mandatory_documents_uploaded: int = 0
    uploaded_document_categories: List[str] = Field(default_factory=list)
    blocking_discrepancies: List[str] = Field(default_factory=list)
    stages: Dict[str, WorkflowStageInfo] = Field(default_factory=dict)


class ShipmentDocumentSource(BaseModel):
    document_id: Optional[str] = None
    doc_type: DocumentType

    @field_validator("doc_type", mode="before")
    @classmethod
    def _normalize_legacy_doc_type(cls, v: Any) -> Any:
        if isinstance(v, str):
            aliases = {
                "product_technical_specification": "production_technical_specification",
                "buyer_purchase_order": "buyer_po",
            }
            return aliases.get(v.strip().lower(), v)
        return v
    original_filename: str
    mime_type: Optional[str] = None
    file_size: Optional[int] = None
    sha256_hash: Optional[str] = None
    extraction_status: str = "extracted"
    uploaded_at: str
    is_active: bool = True
    superseded_by: Optional[str] = None
    extracted_fields: Dict[str, Any] = Field(default_factory=dict)
    extracted_record: Optional[Dict[str, Any]] = None

    @field_validator("doc_type", mode="before")
    @classmethod
    def _normalize_doc_type(cls, value: Any) -> Any:
        return normalize_document_type(value) if isinstance(value, str) else value


class ShipmentTwin(BaseModel):
    shipment_id: str
    exporter_name: str = ""
    exporter_type: Optional[str] = None
    exporter_regime: Optional[str] = None
    iec_code: Optional[str] = None
    gstin: Optional[str] = None
    gst_route: Optional[str] = None
    input_sourcing: Optional[str] = None
    product_description: str = ""
    classification_attributes: Dict[str, str] = Field(default_factory=dict)
    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    importer_name: Optional[str] = None
    importer_address: Optional[str] = None
    importer_country: Optional[str] = None
    hs_code: Optional[str] = None
    confirmed_hs8: Optional[str] = None
    hs_confirmed: bool = False
    hs_override: bool = False
    origin_city: Optional[str] = None
    origin_country: str = "IN"
    origin_country_inferred: bool = False
    origin_country_verified: bool = False
    destination_city: Optional[str] = None
    destination_country: str = ""
    incoterm: str = ""
    payment_terms: Optional[str] = None
    trade_agreement: Optional[str] = None
    fob_value: float = 0.0
    fob_currency: Optional[str] = None
    fob_value_inr: float = 0.0
    invoice_value: Optional[float] = None
    unit_price: Optional[float] = None
    quantity: float = 0.0
    unit: str = ""
    package_count: Optional[int] = None
    package_type: Optional[str] = None
    gross_weight_kg: float = 0.0
    net_weight_kg: float = 0.0
    transport_mode: Optional[str] = None
    port_of_loading: Optional[str] = None
    port_of_discharge: Optional[str] = None
    shipment_date: Optional[date] = None
    status: str = "draft"
    workflow_state: str = "DRAFT"
    shipment_revision: int = 1
    doc_dna_passed: bool = False
    doc_dna_validated_rev: Optional[int] = None
    doc_dna_stale: bool = False
    hs_revalidation_required: bool = False
    line_item_hs_confirmations: Dict[str, str] = Field(default_factory=dict)
    multi_source_fields: Dict[str, FieldResolutionEntry] = Field(default_factory=dict)
    input_language: Optional[str] = None
    original_input_text: Optional[str] = None
    field_sources: Dict[str, str] = Field(default_factory=dict)
    extraction_conflicts: List[ExtractionConflict] = Field(default_factory=list)
    extraction_warnings: List[str] = Field(default_factory=list)
    source_documents: List[ShipmentDocumentSource] = Field(default_factory=list)


class ShipmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    exporter_name: Optional[str] = Field(default=None, max_length=200)
    exporter_type: Optional[
        Literal["Manufacturer Exporter", "Merchant Exporter", "Status Holder"]
    ] = None
    exporter_regime: Optional[str] = Field(default=None, max_length=80)
    iec_code: Optional[str] = None
    gstin: Optional[str] = Field(default=None, max_length=20)
    gst_route: Optional[Literal["LUT", "IGST"]] = None
    input_sourcing: Optional[Literal["Domestic", "Imported / AA", "Mixed"]] = None
    product_description: Optional[str] = Field(default=None, max_length=2000)
    classification_attributes: Optional[Dict[str, str]] = None
    invoice_number: Optional[str] = Field(default=None, max_length=80)
    invoice_date: Optional[date] = None
    importer_name: Optional[str] = Field(default=None, max_length=200)
    importer_address: Optional[str] = Field(default=None, max_length=300)
    importer_country: Optional[str] = Field(default=None, max_length=100)
    origin_city: Optional[str] = Field(default=None, max_length=120)
    origin_country: Optional[str] = Field(default=None, max_length=100)
    destination_city: Optional[str] = Field(default=None, max_length=120)
    destination_country: Optional[str] = Field(default=None, max_length=100)
    incoterm: Optional[str] = Field(default=None, max_length=12)
    payment_terms: Optional[str] = Field(default=None, max_length=100)
    trade_agreement: Optional[str] = Field(default=None, max_length=160)
    fob_value: Optional[float] = Field(default=None, ge=0)
    fob_currency: Optional[str] = Field(default=None, max_length=3)
    invoice_value: Optional[float] = Field(default=None, ge=0)
    unit_price: Optional[float] = Field(default=None, ge=0)
    quantity: Optional[float] = Field(default=None, ge=0)
    unit: Optional[str] = Field(default=None, max_length=40)
    package_count: Optional[int] = Field(default=None, ge=0)
    package_type: Optional[str] = Field(default=None, max_length=60)
    gross_weight_kg: Optional[float] = Field(default=None, ge=0)
    net_weight_kg: Optional[float] = Field(default=None, ge=0)
    port_of_loading: Optional[str] = Field(default=None, max_length=120)
    port_of_discharge: Optional[str] = Field(default=None, max_length=120)
    transport_mode: Optional[str] = Field(default=None, max_length=40)
    shipment_date: Optional[date] = None

    @field_validator(
        "exporter_name",
        "exporter_regime",
        "gstin",
        "product_description",
        "invoice_number",
        "importer_name",
        "importer_address",
        "importer_country",
        "origin_city",
        "origin_country",
        "destination_city",
        "destination_country",
        "incoterm",
        "payment_terms",
        "trade_agreement",
        "unit",
        "package_type",
        "port_of_loading",
        "port_of_discharge",
        "transport_mode",
        mode="before",
    )
    @classmethod
    def trim_text_fields(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("classification_attributes")
    @classmethod
    def validate_classification_attributes(
        cls, value: Optional[Dict[str, str]]
    ) -> Optional[Dict[str, str]]:
        if value is None:
            raise ValueError("Classification attributes must be an object.")
        allowed = {"construction", "material", "end_use", "fuel_type", "condition"}
        if set(value) - allowed:
            raise ValueError("Unsupported product classification attribute.")
        cleaned: Dict[str, str] = {}
        for key, item in value.items():
            if not isinstance(item, str) or len(item.strip()) > 120:
                raise ValueError("Classification attribute values must be 120 characters or fewer.")
            if item.strip():
                cleaned[key] = item.strip()
        return cleaned

    @field_validator("iec_code", mode="before")
    @classmethod
    def validate_iec_code(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        normalized = value.strip().upper()
        if normalized and not re.fullmatch(r"[A-Z0-9]{10}", normalized):
            raise ValueError("IEC must be a 10-character alphanumeric code.")
        return normalized or None

    @field_validator("fob_currency", mode="before")
    @classmethod
    def normalize_fob_currency(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        normalized = value.strip().upper()
        if normalized and not re.fullmatch(r"[A-Z]{3}", normalized):
            raise ValueError("Currency must be a three-letter ISO code.")
        return normalized or None

    @field_validator("unit", mode="after")
    @classmethod
    def normalize_unit_label(cls, value: Optional[str]) -> Optional[str]:
        return value.upper() if value else value


class RequiredFieldDefinition(BaseModel):
    field: str
    label: str
    question: str
    kind: Literal["text", "select", "number", "date"]
    options: List[str] = Field(default_factory=list)
    placeholder: Optional[str] = None
    helper: str
    required: bool = True
    conditional_note: Optional[str] = None


class ShipmentRecordResponse(BaseModel):
    shipment: ShipmentTwin
    missing_fields: List[str] = Field(default_factory=list)
    slot_questions: List[str] = Field(default_factory=list)
    required_fields: List[RequiredFieldDefinition] = Field(default_factory=list)
    workflow_gate: Optional[WorkflowStatusReport] = None
    multi_source_fields: Dict[str, FieldResolutionEntry] = Field(default_factory=dict)


class IntakeRequest(BaseModel):
    exporter_name: str
    exporter_type: Optional[str] = None
    iec_code: Optional[str] = None
    gst_route: Optional[str] = None
    input_sourcing: Optional[str] = None
    product_description: str
    destination_country: str
    incoterm: str = "FOB"
    fob_value_inr: float
    quantity: float = 1.0
    unit: str = "PCS"
    gross_weight_kg: float = 0.0
    net_weight_kg: float = 0.0
    shipment_date: date


class IntakeResponse(BaseModel):
    shipment: ShipmentTwin
    hs_candidates: List[HSCandidate] = Field(default_factory=list)
    missing_fields: List[str] = Field(default_factory=list)
    slot_questions: List[str] = Field(default_factory=list)
    required_fields: List[RequiredFieldDefinition] = Field(default_factory=list)
    extraction_source: str = "deterministic"
    extraction_conflicts: List[ExtractionConflict] = Field(default_factory=list)
    extraction_warnings: List[str] = Field(default_factory=list)
    input_language: Optional[str] = None
    workflow_gate: Optional[WorkflowStatusReport] = None
    multi_source_fields: Dict[str, FieldResolutionEntry] = Field(default_factory=dict)


class RuleCitation(BaseModel):
    rule_id: str
    scheme: str
    notification_no: str
    schedule: Optional[str] = None
    rate_pct: Optional[float] = None
    cap_inr_per_unit: Optional[float] = None
    valid_from: date
    valid_to: Optional[date] = None
    source_url: Optional[str] = None
    verification_status: str = "unverified"


class SchemeAllocation(BaseModel):
    scheme: str
    code: str
    schedule: Optional[str] = None
    eligible: bool
    amount_inr: float
    rate_pct: float
    cap_inr: Optional[float] = None
    uqc: Optional[str] = None
    verification_status: str = "unverified"
    reason: str
    citation: Optional[RuleCitation] = None


class BenefitIQResult(BaseModel):
    shipment_id: str
    total_benefit_inr: float
    optimal_bundle: List[SchemeAllocation] = Field(default_factory=list)
    excluded_schemes: List[SchemeAllocation] = Field(default_factory=list)
    solver_status: str = "OPTIMAL"
    rule_snapshot_id: str
    exporter_category: Optional[str] = None
    calculation_verification_status: Literal["verified", "partial_unverified", "demo_estimate"] = "demo_estimate"
    verification_warnings: List[str] = Field(default_factory=list)


class DocumentMismatch(BaseModel):
    field: str
    severity: Literal["critical", "warning", "info"]
    source_a: str
    value_a: str
    source_b: str
    value_b: str
    message: str


class DocumentDNAResult(BaseModel):
    shipment_id: str
    documents_checked: int
    mismatches: List[DocumentMismatch] = Field(default_factory=list)
    passed: bool = True


class ReadinessScore(BaseModel):
    score: float = Field(ge=0.0, le=100.0)
    band: Literal["READY", "REVIEW", "HOLD"]
    hold_probability: float = Field(ge=0.0, le=1.0)
    top_drivers: List[str] = Field(default_factory=list)


class RulePulseAlert(BaseModel):
    id: str
    rule_id: str
    severity: Literal["critical", "warning", "info"]
    title: str
    summary: str
    effective_date: date
    affected_hs_codes: List[str] = Field(default_factory=list)
    status: str = "active"


class ApprovalRequest(BaseModel):
    shipment_id: str
    approved_by: str
    decision: Literal["approved", "rejected"]
    notes: Optional[str] = None


class LiveImpexPayload(BaseModel):
    shipment_id: str
    exporter_name: str
    hs_code: str
    destination_country: str
    fob_value_inr: float
    total_benefit_inr: float
    readiness_score: float
    generated_at: datetime
    payload: Dict[str, Any] = Field(default_factory=dict)


class ExportReadinessPassport(BaseModel):
    assessment_id: str
    shipment: ShipmentTwin
    benefit_iq: BenefitIQResult
    document_dna: DocumentDNAResult
    readiness: ReadinessScore
    citations: List[RuleCitation] = Field(default_factory=list)
    rule_snapshot_id: str
    approval_status: str = "pending"
    created_at: datetime


class RoDTEPCheckRequest(BaseModel):
    shipment_id: Optional[str] = None
    hs_code: Optional[str] = None
    exporter_category: Optional[str] = None
    shipment_date: Optional[date] = None
    product_description: Optional[str] = None


class RoDTEPReferenceAskRequest(BaseModel):
    question: str
    hs_code: Optional[str] = None
    exporter_category: Optional[str] = None
    topic: Optional[str] = "all"


class PendingOfficialDocument(BaseModel):
    title: str
    url: str


class RoDTEPClause(BaseModel):
    document_name: str
    notification_no: str
    source_url: Optional[str] = None
    page_number: int
    clause_or_section: str
    publication_date: Optional[str] = None
    effective_date: Optional[str] = None
    appendix: str = "General"
    source_type: str = "reference_summary"
    verification_status: str = "unverified"
    excerpt: str
    score: float = 0.0


class RoDTEPCheckResponse(BaseModel):
    product_description: str
    hs_code: str
    exporter_category: str
    shipment_date: date
    applicable_schedule: Literal["Appendix 4R", "Appendix 4RE"]
    eligibility_status: Literal[
        "ELIGIBLE",
        "NOT_ELIGIBLE",
        "NEEDS_REVIEW",
        "INSUFFICIENT_EVIDENCE",
        "EXPIRED",
    ]
    rate_pct: Optional[float] = None
    cap_inr_per_unit: Optional[float] = None
    uqc: Optional[str] = None
    is_future_shipment: bool = False
    unverified_starter_rate_pct: Optional[float] = None
    explanation: str
    conditions_and_exclusions: List[str] = Field(default_factory=list)
    notification_references: List[str] = Field(default_factory=list)
    source_document: Optional[str] = None
    page_number: Optional[int] = None
    citation_url: Optional[str] = None
    verification_status: str = "unverified"
    verification_note: str = ""
    clauses: List[RoDTEPClause] = Field(default_factory=list)
    missing_documents: List[str] = Field(default_factory=list)
    pending_official_documents: List[PendingOfficialDocument] = Field(default_factory=list)
    document_status: Dict[str, Any] = Field(default_factory=dict)
    reference_mode: bool = False
    reference_label: Optional[str] = None
    explanation_source: str = "deterministic"


class DocDnaRuleFinding(BaseModel):
    rule_id: str
    check: str
    rule_name: str
    category: str
    documents_compared: List[str] = Field(default_factory=list)
    fields: List[str] = Field(default_factory=list)
    comparison_method: str = "deterministic"
    status: Literal[
        "MATCH",
        "MISMATCH",
        "SANITY_FAIL",
        "WARNING",
        "MISSING_REQUIRED",
        "NOT_APPLICABLE",
        "UNVERIFIED",
        "REVIEW_REQUIRED",
        "NOT_CHECKED",
    ]
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"] = "HIGH"
    legacy_severity: Literal["HIGH", "MED", "INFO"] = "HIGH"
    invoice_val: Any = None
    packing_list_val: Any = None
    shipment_twin_val: Any = None
    difference: Optional[str] = None
    tolerance_applied: Optional[str] = None
    message: str
    explanation: str = ""
    suggested_action: str = ""
    source_reference: str = ""
    blocks_approval: bool = True
    invoice_evidence: Optional[DocumentFieldEvidence] = None
    packing_list_evidence: Optional[DocumentFieldEvidence] = None
    discrepancy_type: Literal[
        "NONE",
        "TYPE_A_SHIPMENT_DISCREPANCY",
        "TYPE_B_DOCUMENT_DISCREPANCY",
        "TYPE_C_INTERNAL_INCONSISTENCY",
        "TYPE_D_MISSING_REQUIRED_DOC_INFO",
        "TYPE_E_EXTRACTION_UNCERTAINTY",
        "TYPE_F_OPTIONAL_OMISSION",
    ] = "NONE"
    affected_document: Optional[str] = None


class DocDnaLineMatch(BaseModel):
    match_status: Literal[
        "MATCHED",
        "MISMATCHED",
        "UNMATCHED_INVOICE",
        "UNMATCHED_PACKING_LIST",
        "AMBIGUOUS",
    ]
    match_method: str = "product_description"
    invoice_item: Optional[DocumentLineItem] = None
    packing_list_item: Optional[DocumentLineItem] = None
    discrepancies: List[str] = Field(default_factory=list)


class RoDTEPReferenceAskResponse(BaseModel):
    question: str
    topic: str = "all"
    answer: str
    reference_mode: bool = True
    reference_label: str = "Based on reference documents – not legally verified"
    eligibility_status: Literal["NEEDS_REVIEW"] = "NEEDS_REVIEW"
    rate_pct: Optional[float] = None
    cap_inr_per_unit: Optional[float] = None
    clauses: List[RoDTEPClause] = Field(default_factory=list)
    pending_official_documents: List[PendingOfficialDocument] = Field(default_factory=list)
    document_status: Dict[str, Any] = Field(default_factory=dict)
    explanation_source: str = "deterministic"
