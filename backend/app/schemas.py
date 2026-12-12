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


class ShipmentDocumentSource(BaseModel):
    document_id: Optional[str] = None
    doc_type: Literal[
        "commercial_invoice",
        "packing_list",
        "buyer_po",
        "certificate_of_origin",
        "supplier_invoice",
    ]
    original_filename: str
    mime_type: Optional[str] = None
    file_size: Optional[int] = None
    sha256_hash: Optional[str] = None
    extraction_status: str = "extracted"
    uploaded_at: str
    extracted_fields: Dict[str, Any] = Field(default_factory=dict)


class ShipmentTwin(BaseModel):
    shipment_id: str
    exporter_name: str
    exporter_type: Optional[str] = None
    iec_code: Optional[str] = None
    gstin: Optional[str] = None
    gst_route: Optional[str] = None
    input_sourcing: Optional[str] = None
    product_description: str
    classification_attributes: Dict[str, str] = Field(default_factory=dict)
    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    importer_name: Optional[str] = None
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
    gross_weight_kg: float = 0.0
    net_weight_kg: float = 0.0
    transport_mode: Optional[str] = None
    port_of_loading: Optional[str] = None
    port_of_discharge: Optional[str] = None
    shipment_date: Optional[date] = None
    status: str = "draft"
    input_language: Optional[str] = None
    original_input_text: Optional[str] = None
    field_sources: Dict[str, str] = Field(default_factory=dict)
    extraction_conflicts: List[ExtractionConflict] = Field(default_factory=list)
    extraction_warnings: List[str] = Field(default_factory=list)
    input_language: Optional[str] = None
    source_documents: List[ShipmentDocumentSource] = Field(default_factory=list)


class ShipmentUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    exporter_name: Optional[str] = Field(default=None, max_length=200)
    exporter_type: Optional[
        Literal["Manufacturer Exporter", "Merchant Exporter", "Status Holder"]
    ] = None
    iec_code: Optional[str] = None
    gst_route: Optional[Literal["LUT", "IGST"]] = None
    input_sourcing: Optional[Literal["Domestic", "Imported / AA", "Mixed"]] = None
    product_description: Optional[str] = Field(default=None, max_length=1000)
    classification_attributes: Optional[Dict[str, str]] = None
    invoice_number: Optional[str] = Field(default=None, max_length=80)
    invoice_date: Optional[date] = None
    importer_name: Optional[str] = Field(default=None, max_length=200)
    importer_country: Optional[str] = Field(default=None, max_length=100)
    origin_city: Optional[str] = Field(default=None, max_length=120)
    origin_country: Optional[str] = Field(default=None, max_length=100)
    destination_country: Optional[str] = Field(default=None, max_length=100)
    incoterm: Optional[str] = Field(default=None, max_length=12)
    payment_terms: Optional[str] = Field(default=None, max_length=100)
    trade_agreement: Optional[str] = Field(default=None, max_length=160)
    fob_value: Optional[float] = Field(default=None, ge=0)
    fob_currency: Optional[str] = Field(default=None, max_length=3)
    quantity: Optional[float] = Field(default=None, ge=0)
    unit: Optional[str] = Field(default=None, max_length=40)
    gross_weight_kg: Optional[float] = Field(default=None, ge=0)
    net_weight_kg: Optional[float] = Field(default=None, ge=0)
    shipment_date: Optional[date] = None

    @field_validator(
        "exporter_name",
        "product_description",
        "invoice_number",
        "importer_name",
        "importer_country",
        "origin_city",
        "origin_country",
        "destination_country",
        "incoterm",
        "payment_terms",
        "trade_agreement",
        "unit",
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
    kind: Literal["text", "select"]
    options: List[str] = Field(default_factory=list)
    placeholder: Optional[str] = None
    helper: str


class ShipmentRecordResponse(BaseModel):
    shipment: ShipmentTwin
    missing_fields: List[str] = Field(default_factory=list)
    slot_questions: List[str] = Field(default_factory=list)
    required_fields: List[RequiredFieldDefinition] = Field(default_factory=list)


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


class RuleCitation(BaseModel):
    rule_id: str
    scheme: str
    notification_no: str
    valid_from: date
    valid_to: Optional[date] = None
    source_url: Optional[str] = None
    verification_status: str = "verified"


class SchemeAllocation(BaseModel):
    scheme: str
    code: str
    eligible: bool
    amount_inr: float
    rate_pct: float
    cap_inr: Optional[float] = None
    reason: str
    citation: Optional[RuleCitation] = None


class BenefitIQResult(BaseModel):
    shipment_id: str
    total_benefit_inr: float
    optimal_bundle: List[SchemeAllocation] = Field(default_factory=list)
    excluded_schemes: List[SchemeAllocation] = Field(default_factory=list)
    solver_status: str = "OPTIMAL"
    rule_snapshot_id: str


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
