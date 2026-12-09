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
