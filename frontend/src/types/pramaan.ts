/**
 * PRAMAAN Frontend TypeScript Contracts
 * Strictly aligned with backend/app/schemas.py and FastAPI router implementations.
 */

export type UserRole =
  | "MSME Exporter"
  | "CHA / Freight Forwarder"
  | "Compliance Reviewer"
  | "Policy Admin";
export type AuthRole = "Exporter" | "Compliance Reviewer";

export interface AuthUser {
  id: string;
  username: string;
  role: AuthRole;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface RegistrationRequest {
  full_name: string;
  company_name: string;
  email: string;
  username: string;
  password: string;
  confirm_password: string;
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface HSRejectedAlternative {
  hs_code: string;
  description: string;
  reason: string;
  violated_rule?: string | null;
}

export interface HSCandidate {
  hs_code: string;
  description: string;
  score: number;
  confidence: number;
  matched_keywords: string[];
  chapter?: string | null;
  heading?: string | null;
  subheading?: string | null;
  hierarchical_description?: string | null;
  classification_state?: string | null;
  matched_attributes?: string[];
  missing_attributes?: string[];
  applied_gri_rules?: string[];
  verification_status?: string | null;
  source_reference?: string | null;
}

export interface HSAttributeQuestion {
  field: string;
  label: string;
  question: string;
  options: string[];
}

export interface HSClassifyRequest {
  shipment_id: string;
  product_description?: string | null;
}

export interface HSClassifyResponse {
  shipment_id: string;
  candidates: HSCandidate[];
  explanation: string;
  disambiguation_prompt: string | null;
  escalate_to_expert: boolean;
  escalation_reason: string | null;
  attribute_questions: HSAttributeQuestion[];
  original_product_description?: string | null;
  extracted_attributes?: Record<string, unknown>;
  classification_status?: string | null;
  recommended_hs_code?: string | null;
  official_description?: string | null;
  chapter?: string | null;
  heading?: string | null;
  subheading?: string | null;
  why_this_hs_code?: string | null;
  why_not_alternatives?: HSRejectedAlternative[];
  matched_attributes?: string[];
  conflicting_attributes?: string[];
  missing_attributes?: string[];
  relevant_classification_rules?: string[];
  official_source_references?: string[];
  catalogue_version?: string | null;
  verification_result?: string | null;
  human_confirmation_required?: boolean;
  retrieval_mode?: string | null;
}

export interface HSConfirmationRequest {
  shipment_id: string;
  hs_code: string;
  confirmed_by?: string;
  override?: boolean;
}

export type AttributeAnswers = Partial<Record<HSAttributeQuestion["field"], string>>;

export interface ShipmentTwin {
  shipment_id: string;
  exporter_name: string;
  exporter_type: string | null;
  iec_code: string | null;
  gst_route: string | null;
  input_sourcing: string | null;
  product_description: string;
  classification_attributes?: Record<string, string>;
  invoice_number?: string | null;
  invoice_date?: string | null;
  importer_name?: string | null;
  importer_country?: string | null;
  hs_code: string | null;
  confirmed_hs8: string | null;
  hs_confirmed: boolean;
  hs_override?: boolean;
  origin_city?: string | null;
  origin_country: string;
  origin_country_inferred?: boolean;
  origin_country_verified?: boolean;
  destination_country: string;
  incoterm: string;
  payment_terms?: string | null;
  trade_agreement?: string | null;
  fob_value?: number;
  fob_currency?: string | null;
  fob_value_inr: number;
  quantity: number;
  unit: string;
  gross_weight_kg: number;
  net_weight_kg: number;
  shipment_date: string | null;
  status: string;
  package_count?: number | null;
  transport_mode?: string | null;
  input_language?: string | null;
  original_input_text?: string | null;
  field_sources?: Record<string, string>;
  extraction_conflicts?: ExtractionConflict[];
  extraction_warnings?: string[];
  source_documents?: ShipmentDocumentSource[];
}

export interface ShipmentDocumentSource {
  document_id?: string | null;
  doc_type:
    | "commercial_invoice"
    | "packing_list"
    | "buyer_po"
    | "certificate_of_origin"
    | "supplier_invoice";
  original_filename: string;
  mime_type?: string | null;
  file_size?: number | null;
  sha256_hash?: string | null;
  extraction_status?: string;
  uploaded_at: string;
  extracted_fields: Record<string, unknown>;
}

export interface RequiredFieldDefinition {
  field: string;
  label: string;
  question: string;
  kind: "text" | "select";
  options: string[];
  placeholder?: string | null;
  helper: string;
}

export type ShipmentUpdate = Partial<
  Pick<
    ShipmentTwin,
    | "exporter_name"
    | "exporter_type"
    | "iec_code"
    | "gst_route"
    | "input_sourcing"
    | "product_description"
    | "classification_attributes"
    | "invoice_number"
    | "invoice_date"
    | "importer_name"
    | "importer_country"
    | "origin_city"
    | "origin_country"
    | "destination_country"
    | "incoterm"
    | "payment_terms"
    | "trade_agreement"
    | "fob_value"
    | "fob_currency"
    | "quantity"
    | "unit"
    | "gross_weight_kg"
    | "net_weight_kg"
    | "shipment_date"
  >
>;

export interface ShipmentRecordResponse {
  shipment: ShipmentTwin;
  missing_fields: string[];
  slot_questions: string[];
  required_fields: RequiredFieldDefinition[];
}

export interface IntakeResponse {
  shipment: ShipmentTwin;
  hs_candidates: HSCandidate[];
  missing_fields: string[];
  slot_questions: string[];
  required_fields: RequiredFieldDefinition[];
  extraction_source: string;
  extraction_conflicts?: ExtractionConflict[];
  extraction_warnings?: string[];
  input_language?: string | null;
}

export interface ExtractionConflict {
  field: string;
  source_a: string;
  value_a: string;
  source_b: string;
  value_b: string;
  message: string;
}

export interface RuleCitation {
  rule_id: string;
  scheme: string;
  notification_no: string;
  valid_from: string;
  valid_to: string | null;
  source_url: string | null;
  verification_status: string;
}

export interface SchemeAllocation {
  scheme: string;
  code: string;
  eligible: boolean;
  amount_inr: number;
  rate_pct: number;
  cap_inr: number | null;
  reason: string;
  citation: RuleCitation | null;
}

export interface BenefitIQResult {
  shipment_id: string;
  total_benefit_inr: number;
  optimal_bundle: SchemeAllocation[];
  excluded_schemes: SchemeAllocation[];
  solver_status: string;
  rule_snapshot_id: string;
}

export interface WhatIfRequest {
  shipment_id?: string;
  hs_code: string;
  dest_country?: string;
  fob_value_inr: number;
  quantity?: number;
  shipment_date?: string;
  use_advance_authorisation?: boolean;
  forced_schemes?: string[] | null;
}

export interface ActiveRuleCitation {
  rule_id: string;
  rule_version: string;
  scheme: string;
  code: string;
  rate_pct: number;
  cap_inr_per_unit: number | null;
  notification_no: string;
  source_url: string;
  valid_from: string | null;
  valid_to: string | null;
  verification_status: string;
}

export interface MarketRouteItem {
  destination_country: string;
  country_name: string;
  fta_status: string;
  required_documents: string[];
  compliance_notes: string;
  active_schemes: ActiveRuleCitation[];
  expired_schemes: ActiveRuleCitation[];
}

export interface MarketRouteCompareResponse {
  hs_code: string;
  shipment_date: string;
  routes: MarketRouteItem[];
}

export interface TradeGraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    label: string;
    rate_pct?: number;
    notification_no?: string;
  };
}

export interface TradeGraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface TradeGraphResponse {
  nodes: TradeGraphNode[];
  edges: TradeGraphEdge[];
  meta: {
    hs_code: string;
    dest_country: string;
    shipment_date: string;
    rule_snapshot_id: string;
    active_rules: ActiveRuleCitation[];
    expired_rules: ActiveRuleCitation[];
  };
}

export interface DocumentPayload {
  exporter_name?: string;
  hs_code?: string;
  quantity?: number;
  uqc?: string;
  net_weight_kg?: number;
  incoterm?: string;
  insurance_ref?: string;
  currency?: string;
  fob_value_inr?: number;
  origin_country?: string;
  origin_declaration?: string;
  [key: string]: unknown;
}

export interface DocDnaFinding {
  check: string;
  severity: "HIGH" | "MED";
  invoice_val: unknown;
  packing_list_val: unknown;
  message: string;
}

export interface DocDnaCheckResponse {
  checks_run: number;
  findings: DocDnaFinding[];
  high_severity_count: number;
  med_severity_count: number;
  readiness_score: number;
  status: "ACTION REQUIRED" | "READY FOR APPROVAL";
  passed: boolean;
}

export interface DocReconcileFixes {
  quantity?: number;
  net_weight_kg?: number;
  insurance_ref?: string;
  generate_origin_declaration?: boolean;
}

export interface DocReconcileResponse {
  original_preserved: boolean;
  draft_invoice: DocumentPayload;
  draft_packing_list: DocumentPayload;
  before: DocDnaCheckResponse;
  after: DocDnaCheckResponse;
}

export interface HoldRiskRequest {
  qty_mismatch_ratio?: number;
  weight_mismatch_ratio?: number;
  missing_origin_decl?: number;
  missing_cif_insurance?: number;
}

export interface HoldRiskDriver {
  feature: string;
  shap_value: number;
}

export interface HoldRiskResponse {
  experimental_synthetic: boolean;
  disclaimer: string;
  hold_probability: number;
  shap_drivers: HoldRiskDriver[];
}

export interface RuleSimulateRequest {
  notification_no: string;
  effective_date: string;
  target_hs_prefix: string;
  new_rate_pct: number;
  new_cap_inr_per_unit?: number | null;
}

export interface AffectedOpenShipment {
  shipment_id: string;
  hs_code: string | null;
  quantity: number;
  old_rate_pct: number;
  new_rate_pct: number;
  delta_inr: number;
}

export interface RuleSimulateResponse {
  alert_id: string;
  notification_no: string;
  new_rule_id: string;
  supersedes: string;
  old_rate_pct: number;
  new_rate_pct: number;
  affected_open_shipments: AffectedOpenShipment[];
  closed_assessments_untouched: boolean;
}

export interface PassportResponse {
  assessment_id: string;
  shipment: ShipmentTwin;
  benefit_iq: BenefitIQResult;
  document_dna: DocDnaCheckResponse;
  hold_risk: HoldRiskResponse;
  rule_snapshot_id: string;
  approval_status: string;
  approved_by?: string;
  approved_at?: string;
  created_at: string;
  approval_requirements?: string[];
  audit_log?: PassportAuditEntry[];
}

export interface PassportAuditEntry {
  id: string;
  action: string;
  actor: string;
  notes?: string | null;
  created_at: string;
}

export interface PassportApprovalRequest {
  actor: string;
  decision: "APPROVE" | "ESCALATE";
  notes?: string | null;
}

export interface LiveImpexStatementItem {
  scheme: string;
  code: string;
  amount_inr: number;
  rate_pct: number;
}

export interface LiveImpexExportResponse {
  file_path: string;
  payload: {
    scheme_code: string;
    dbk_sr_no: string | null;
    sw_info_type: string;
    statement_table: LiveImpexStatementItem[];
    esanchit_docs: string[];
    pramaan_audit_meta: {
      assessment_id: string;
      rule_snapshot_id: string;
      approved_by?: string | null;
      approved_at?: string | null;
      readiness_score: number;
    };
  };
}

export type RoDTEPEligibilityStatus =
  | "ELIGIBLE"
  | "NOT_ELIGIBLE"
  | "NEEDS_REVIEW"
  | "INSUFFICIENT_EVIDENCE"
  | "EXPIRED";

export interface RoDTEPCheckRequest {
  shipment_id?: string | null;
  hs_code?: string | null;
  exporter_category?: string | null;
  shipment_date?: string | null;
  product_description?: string | null;
}

export interface RoDTEPClause {
  document_name: string;
  notification_no: string;
  source_url: string | null;
  page_number: number;
  clause_or_section: string;
  publication_date: string | null;
  effective_date: string | null;
  appendix: string;
  source_type: string;
  verification_status: string;
  excerpt: string;
  score: number;
}

export interface RoDTEPDocumentStatus {
  files_detected?: number;
  chunks_indexed?: number;
  embeddings_persisted?: boolean;
  legal_verification_status?: string;
  appendix_4r_missing?: boolean;
  appendix_4re_missing?: boolean;
  missing_official_documents?: string[];
}

export interface PendingOfficialDocument {
  title: string;
  url: string;
}

export interface RoDTEPCheckResponse {
  product_description: string;
  hs_code: string;
  exporter_category: string;
  shipment_date: string;
  applicable_schedule: "Appendix 4R" | "Appendix 4RE";
  eligibility_status: RoDTEPEligibilityStatus;
  rate_pct: number | null;
  cap_inr_per_unit: number | null;
  uqc?: string | null;
  is_future_shipment?: boolean;
  unverified_starter_rate_pct: number | null;
  explanation: string;
  conditions_and_exclusions: string[];
  notification_references: string[];
  source_document: string | null;
  page_number: number | null;
  citation_url: string | null;
  verification_status: string;
  verification_note: string;
  clauses: RoDTEPClause[];
  missing_documents: string[];
  pending_official_documents?: PendingOfficialDocument[];
  document_status?: RoDTEPDocumentStatus;
  reference_mode?: boolean;
  reference_label?: string | null;
  explanation_source: string;
}

export type PolicyTopic = "all" | "rodtep" | "ftp" | "dgft" | "icegate";

export interface RoDTEPReferenceAskRequest {
  question: string;
  hs_code?: string | null;
  exporter_category?: string | null;
  topic?: PolicyTopic;
}

export interface RoDTEPReferenceAskResponse {
  question: string;
  topic: string;
  answer: string;
  reference_mode: boolean;
  reference_label: string;
  eligibility_status: "NEEDS_REVIEW";
  rate_pct: number | null;
  cap_inr_per_unit: number | null;
  clauses: RoDTEPClause[];
  pending_official_documents: PendingOfficialDocument[];
  document_status: RoDTEPDocumentStatus;
  explanation_source: string;
}

export interface ExporterSummary {
  exporter_id: string;
  exporter_name: string;
  exporter_category: string;
  registered_hs_codes: string[];
}

export interface ExporterShipmentSummary {
  shipment_id: string;
  exporter_id: string;
  exporter_name: string;
  hs_code: string | null;
  destination_country: string;
  shipment_date: string;
  status: string;
}

export interface ExporterTradeGraphResponse {
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    label: string;
  }>;
  meta: {
    hs_code: string;
    dest_country: string;
    shipment_date: string;
    rule_snapshot_id: string;
    active_rules: ActiveRuleCitation[];
    expired_rules: ActiveRuleCitation[];
    exporter: ExporterSummary;
    shipment: ExporterShipmentSummary | null;
    shared_graph_stats: {
      total_central_nodes: number;
      total_central_edges: number;
      shared_policy_nodes: number;
    };
  };
}
