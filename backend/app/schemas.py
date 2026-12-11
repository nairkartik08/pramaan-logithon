"""Typed Pydantic v2 contracts for PRAMAAN."""

from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class HSCandidate(BaseModel):
    hs_code: str
    description: str
    score: float
    confidence: float = 0.0
    matched_keywords: List[str] = Field(default_factory=list)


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


class HSConfirmationRequest(BaseModel):
    shipment_id: str
    hs_code: str
    confirmed_by: str = "exporter"
    override: bool = False


class ShipmentTwin(BaseModel):
    shipment_id: str
    exporter_name: str
    exporter_type: Optional[str] = None
    iec_code: Optional[str] = None
    gst_route: Optional[str] = None
    input_sourcing: Optional[str] = None
    product_description: str
    hs_code: Optional[str] = None
    confirmed_hs8: Optional[str] = None
    hs_confirmed: bool = False
    origin_country: str = "IN"
    destination_country: str
    incoterm: str = "FOB"
    fob_value_inr: float = 0.0
    quantity: float = 1.0
    unit: str = "PCS"
    gross_weight_kg: float = 0.0
    net_weight_kg: float = 0.0
    shipment_date: date
    status: str = "draft"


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
    extraction_source: str = "deterministic"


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
