/**
 * PRAMAAN Frontend TypeScript Contracts
 * Strictly aligned with backend/app/schemas.py and FastAPI router implementations.
 */

export type UserRole =
  | "MSME Exporter"
  | "CHA / Freight Forwarder"
  | "Compliance Reviewer"
  | "Policy Admin";
export type AuthRole = "Exporter" | "Compliance Reviewer" | "Policy Admin" | "CHA";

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
  force_regenerate?: boolean;
}

export interface DeclaredHSVerification {
  hs_code: string;
  official_description?: string | null;
  chapter?: string | null;
  heading?: string | null;
  subheading?: string | null;
  invoice_hs_code?: string | null;
  packing_list_hs_code?: string | null;
  invoice_page?: number | null;
  packing_list_page?: number | null;
  source_document_names?: string[];
  catalogue_valid: boolean;
  product_compatible: boolean;
  verification_status:
    | "VERIFIED"
    | "REVIEW_REQUIRED"
    | "INVALID_OR_INCOMPATIBLE"
    | "CONFLICT";
  compatibility_reasons?: string[];
  banner_label?: string;
  human_confirmation_required?: boolean;
}

export interface LineItemHSClassification {
  item_no?: string | null;
  description: string;
  mode: "declared_verification" | "ai_generation";
  declared_hs?: DeclaredHSVerification | null;
  candidates: HSCandidate[];
  status: string;
  confirmed_hs8?: string | null;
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
  hs_mode?: "declared_verification" | "ai_generation" | "multi_item";
  banner_label?: string | null;
  declared_hs_info?: DeclaredHSVerification | null;
  line_item_classifications?: LineItemHSClassification[];
  reassessment_warning?: string | null;
}

export interface HSConfirmationRequest {
  shipment_id: string;
  hs_code: string;
  confirmed_by?: string;
  override?: boolean;
}

export type AttributeAnswers = Partial<Record<HSAttributeQuestion["field"], string>>;

export interface FieldSourceValue {
  source_type: string;
  source_label: string;
  document_id?: string | null;
  page_number?: number | null;
  raw_value?: string | null;
  normalized_value?: unknown;
  extraction_status: string;
}

export interface FieldResolutionEntry {
  field: string;
  resolution_status:
    | "CONSISTENT"
    | "SINGLE_SOURCE"
    | "CONFLICT"
    | "MISSING"
    | "EXTRACTION_REVIEW_REQUIRED"
    | "USER_EDITED"
    | "NOT_APPLICABLE";
  resolved_value?: unknown;
  user_confirmed: boolean;
  conflict_status: boolean;
  sources: FieldSourceValue[];
}

export interface WorkflowStageInfo {
  stage: string;
  step: string;
  label: string;
  status:
    | "not_started"
    | "in_progress"
    | "completed"
    | "locked"
    | "correction_required"
    | "review_required"
    | "stale";
  unlocked: boolean;
  blocking_reasons: string[];
}

export interface WorkflowStatusReport {
  workflow_state: string;
  shipment_revision: number;
  doc_dna_validated_rev?: number | null;
  doc_dna_passed: boolean;
  doc_dna_stale: boolean;
  hs_revalidation_required: boolean;
  hs_mode?: "declared_verification" | "ai_generation" | "multi_item" | "pending" | null;
  missing_intake_fields: string[];
  missing_mandatory_documents: string[];
  mandatory_documents_total?: number;
  mandatory_documents_uploaded?: number;
  uploaded_document_categories?: string[];
  blocking_discrepancies: string[];
  stages: Record<string, WorkflowStageInfo>;
}

export interface ShipmentTwin {
  shipment_id: string;
  exporter_name: string;
  exporter_type: string | null;
  exporter_regime?: string | null;
  iec_code: string | null;
  gstin?: string | null;
  gst_route: string | null;
  input_sourcing: string | null;
  product_description: string;
  classification_attributes?: Record<string, string>;
  invoice_number?: string | null;
  invoice_date?: string | null;
  importer_name?: string | null;
  importer_address?: string | null;
  importer_country?: string | null;
  hs_code: string | null;
  confirmed_hs8: string | null;
  hs_confirmed: boolean;
  hs_override?: boolean;
  origin_city?: string | null;
  origin_country: string;
  origin_country_inferred?: boolean;
  origin_country_verified?: boolean;
  destination_city?: string | null;
  destination_country: string;
  incoterm: string;
  payment_terms?: string | null;
  trade_agreement?: string | null;
  fob_value?: number;
  fob_currency?: string | null;
  fob_value_inr: number;
  invoice_value?: number | null;
  unit_price?: number | null;
  quantity: number;
  unit: string;
  gross_weight_kg: number;
  net_weight_kg: number;
  shipment_date: string | null;
  status: string;
  workflow_state?: string;
  shipment_revision?: number;
  doc_dna_passed?: boolean;
  doc_dna_validated_rev?: number | null;
  doc_dna_stale?: boolean;
  hs_revalidation_required?: boolean;
  line_item_hs_confirmations?: Record<string, string>;
  multi_source_fields?: Record<string, FieldResolutionEntry>;
  package_count?: number | null;
  package_type?: string | null;
  transport_mode?: string | null;
  port_of_loading?: string | null;
  port_of_discharge?: string | null;
  input_language?: string | null;
  original_input_text?: string | null;
  field_sources?: Record<string, string>;
  extraction_conflicts?: ExtractionConflict[];
  extraction_warnings?: string[];
  source_documents?: ShipmentDocumentSource[];
}

export interface DocumentFieldEvidence {
  document_id?: string | null;
  field_name: string;
  raw_value?: string | null;
  normalized_value?: unknown;
  page_number?: number | null;
  source_text?: string | null;
  bbox?: number[] | null;
  extraction_method: string;
  ocr_confidence?: number | null;
  extraction_status:
    | "EXTRACTED"
    | "LOW_CONFIDENCE"
    | "UNREADABLE"
    | "MISSING"
    | "AMBIGUOUS"
    | "USER_CONFIRMED";
}

export interface DocumentLineItem {
  item_no?: string | null;
  sku?: string | null;
  po_line_ref?: string | null;
  description: string;
  hs_code?: string | null;
  hs_code_raw?: string | null;
  quantity?: number | null;
  uqc?: string | null;
  uqc_raw?: string | null;
  unit_price?: number | null;
  line_total?: number | null;
  currency?: string | null;
  net_weight_kg?: number | null;
  gross_weight_kg?: number | null;
  package_count?: number | null;
  package_type?: string | null;
  country_of_origin?: string | null;
  attributes?: Record<string, string>;
  source_evidence?: DocumentFieldEvidence | null;
}

export interface ShipmentDocumentSource {
  document_id?: string | null;
  doc_type:
    | "commercial_invoice"
    | "packing_list"
    | "buyer_po"
    | "supplier_invoice"
    | "production_technical_specification"
    | "manufacturer_declaration"
    | "bill_of_lading"
    | "country_of_origin_marking_evidence"
    | "certificate_of_origin";
  original_filename: string;
  mime_type?: string | null;
  file_size?: number | null;
  sha256_hash?: string | null;
  extraction_status?: string;
  uploaded_at: string;
  is_active?: boolean;
  superseded_by?: string | null;
  extracted_fields: Record<string, unknown>;
  extracted_record?: Record<string, unknown> | null;
}

export interface RequiredFieldDefinition {
  field: string;
  label: string;
  question: string;
  kind: "text" | "select" | "number" | "date";
  options: string[];
  placeholder?: string | null;
  helper: string;
  required?: boolean;
  conditional_note?: string | null;
}

export type ShipmentUpdate = Partial<
  Pick<
    ShipmentTwin,
    | "exporter_name"
    | "exporter_type"
    | "exporter_regime"
    | "iec_code"
    | "gstin"
    | "gst_route"
    | "input_sourcing"
    | "product_description"
    | "classification_attributes"
    | "invoice_number"
    | "invoice_date"
    | "importer_name"
    | "importer_address"
    | "importer_country"
    | "origin_city"
    | "origin_country"
    | "destination_city"
    | "destination_country"
    | "incoterm"
    | "payment_terms"
    | "trade_agreement"
    | "fob_value"
    | "fob_currency"
    | "invoice_value"
    | "unit_price"
    | "quantity"
    | "unit"
    | "package_count"
    | "package_type"
    | "gross_weight_kg"
    | "net_weight_kg"
    | "port_of_loading"
    | "port_of_discharge"
    | "transport_mode"
    | "shipment_date"
  >
>;

export interface ShipmentRecordResponse {
  shipment: ShipmentTwin;
  missing_fields: string[];
  slot_questions: string[];
  required_fields: RequiredFieldDefinition[];
  workflow_gate?: WorkflowStatusReport | null;
  multi_source_fields?: Record<string, FieldResolutionEntry>;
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
  workflow_gate?: WorkflowStatusReport | null;
  multi_source_fields?: Record<string, FieldResolutionEntry>;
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
  schedule?: string | null;
  rate_pct?: number | null;
  cap_inr_per_unit?: number | null;
  valid_from: string;
  valid_to: string | null;
  source_url: string | null;
  verification_status: string;
}

export interface SchemeAllocation {
  scheme: string;
  code: string;
  schedule?: string | null;
  eligible: boolean;
  amount_inr: number;
  rate_pct: number;
  cap_inr: number | null;
  uqc?: string | null;
  verification_status?: string;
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
  exporter_category?: string | null;
  calculation_verification_status?: "verified" | "partial_unverified" | "demo_estimate";
  verification_warnings?: string[];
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
  exporter_category?: string | null;
  input_sourcing?: string | null;
  quantity_uqc?: string | null;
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
  exclusion_reason?: string;
  status?: string;
}

export interface DestinationCitation {
  rule_id: string;
  hs_prefix: string;
  product_category: string;
  trade_agreement: string;
  document_reference: string;
  source_url: string;
  effective_from: string;
  effective_to: string | null;
  verification_status: string;
}

export interface ConflictingRulePair {
  rule_a: string;
  code_a: string;
  scheme_a: string;
  rule_b: string;
  code_b: string;
  scheme_b: string;
  reason: string;
}

export interface CountrySchemeApplicabilityItem {
  scheme: string;
  matched_scheme: string | null;
  code: string | null;
  applicable: boolean;
  rate_pct: number | null;
  verification_status: string;
  country_regulation_status: string;
  reason: string;
}

export interface MarketRouteItem {
  destination_country: string;
  country_name: string;
  fta_status: string;
  fta_eligible?: boolean;
  destination_status?: string;
  rules_of_origin?: {
    supported?: boolean;
    criteria?: string | null;
    status?: string;
    note?: string;
  };
  import_restrictions?: string[];
  required_documents: string[];
  labelling_packaging_requirements?: string[];
  compliance_notes: string;
  destination_citations?: DestinationCitation[];
  country_scheme_applicability?: CountrySchemeApplicabilityItem[];
  active_schemes: ActiveRuleCitation[];
  expired_schemes: ActiveRuleCitation[];
  excluded_schemes?: ActiveRuleCitation[];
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
    superseded_rules?: ActiveRuleCitation[];
    excluded_rules?: ActiveRuleCitation[];
    conflicting_pairs?: ConflictingRulePair[];
    destination_policy?: Record<string, unknown>;
    country_scheme_applicability?: CountrySchemeApplicabilityItem[];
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

export type DocumentDnaReviewStatus =
  | "VALIDATION_PENDING"
  | "EXTRACTION_REVIEW_REQUIRED"
  | "CORRECTION_REQUIRED"
  | "DOCUMENT_REVIEW_REQUIRED"
  | "DOCUMENT_CONSISTENCY_PASSED";

export type DocDnaRuleStatus =
  | "MATCH"
  | "MISMATCH"
  | "SANITY_FAIL"
  | "WARNING"
  | "MISSING_REQUIRED"
  | "NOT_APPLICABLE"
  | "UNVERIFIED"
  | "REVIEW_REQUIRED"
  | "NOT_CHECKED";

export interface DocDnaRuleFinding {
  rule_id: string;
  check: string;
  rule_name: string;
  category: string;
  documents_compared: string[];
  fields: string[];
  comparison_method: string;
  status: DocDnaRuleStatus;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFORMATIONAL";
  legacy_severity: "HIGH" | "MED" | "INFO";
  invoice_val: unknown;
  packing_list_val: unknown;
  shipment_twin_val?: unknown;
  difference?: string | null;
  tolerance_applied?: string | null;
  message: string;
  explanation?: string;
  suggested_action?: string;
  source_reference?: string;
  blocks_approval: boolean;
  invoice_evidence?: DocumentFieldEvidence | null;
  packing_list_evidence?: DocumentFieldEvidence | null;
  discrepancy_type?:
    | "NONE"
    | "TYPE_A_SHIPMENT_DISCREPANCY"
    | "TYPE_B_DOCUMENT_DISCREPANCY"
    | "TYPE_C_INTERNAL_INCONSISTENCY"
    | "TYPE_D_MISSING_REQUIRED_DOC_INFO"
    | "TYPE_E_EXTRACTION_UNCERTAINTY"
    | "TYPE_F_OPTIONAL_OMISSION";
  affected_document?: string | null;
}

export interface DocDnaLineMatch {
  match_status:
    | "MATCHED"
    | "MISMATCHED"
    | "UNMATCHED_INVOICE"
    | "UNMATCHED_PACKING_LIST"
    | "AMBIGUOUS";
  match_method: string;
  invoice_item?: DocumentLineItem | null;
  packing_list_item?: DocumentLineItem | null;
  discrepancies: string[];
}

export interface DocDnaSummaryCounts {
  total_rules: number;
  matched: number;
  mismatched: number;
  sanity_fail: number;
  missing_required: number;
  warnings: number;
  not_applicable: number;
  blocking_issues: number;
}

export interface DocDnaFinding {
  check: string;
  severity: "HIGH" | "MED";
  rule_severity?: string;
  rule_id?: string;
  rule_name?: string;
  status?: DocDnaRuleStatus;
  invoice_val: unknown;
  packing_list_val: unknown;
  shipment_twin_val?: unknown;
  difference?: string | null;
  message: string;
  explanation?: string;
  suggested_action?: string;
  source_reference?: string;
  invoice_evidence?: DocumentFieldEvidence | null;
  packing_list_evidence?: DocumentFieldEvidence | null;
}

export interface DocDnaCheckResponse {
  shipment_id?: string | null;
  invoice_document_id?: string | null;
  packing_list_document_id?: string | null;
  rule_engine_version?: string;
  checks_run: number;
  rules?: DocDnaRuleFinding[];
  findings: DocDnaFinding[];
  line_matches?: DocDnaLineMatch[];
  invoice_extracted?: Record<string, unknown>;
  packing_list_extracted?: Record<string, unknown>;
  summary_counts?: DocDnaSummaryCounts;
  high_severity_count: number;
  med_severity_count: number;
  readiness_score: number;
  review_status?: DocumentDnaReviewStatus;
  status: "ACTION REQUIRED" | "READY FOR APPROVAL";
  passed: boolean;
  document_stage_passed?: boolean;
  hs_classification_pending?: boolean;
  missing_mandatory_documents?: string[];
  workflow_gate?: WorkflowStatusReport | null;
  hold_risk?: HoldRiskResponse;
}

export interface DocReconcileFixes {
  quantity?: number;
  net_weight_kg?: number;
  gross_weight_kg?: number;
  hs_code?: string;
  exporter_name?: string;
  uqc?: string;
  package_count?: number;
  incoterm?: string;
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
  findings?: Array<Record<string, unknown>>;
}

export interface HoldRiskDriver {
  feature: string;
  shap_value: number;
}

export interface HoldRiskResponse {
  experimental_synthetic: boolean;
  indicator_type?: string;
  disclaimer: string;
  hold_probability: number;
  shap_drivers: HoldRiskDriver[];
  risk_breakdown?: {
    discrepancy_count: number;
    missing_mandatory_count: number;
    ocr_uncertainty_count: number;
    regulatory_concern_count: number;
    optional_omission_count: number;
  };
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
    superseded_rules?: ActiveRuleCitation[];
    excluded_rules?: ActiveRuleCitation[];
    conflicting_pairs?: ConflictingRulePair[];
    destination_policy?: Record<string, unknown>;
    country_scheme_applicability?: CountrySchemeApplicabilityItem[];
    exporter: ExporterSummary;
    shipment: ExporterShipmentSummary | null;
    shared_graph_stats: {
      total_central_nodes: number;
      total_central_edges: number;
      shared_policy_nodes: number;
    };
  };
}

export interface ImportEligibilityCitation {
  document_id: string;
  document_title: string;
  issuing_authority: string;
  notification_no: string;
  source_url: string;
  page_or_section: string;
  effective_from: string | null;
  effective_to: string | null;
  verification_status: string;
}

export interface OfficialSourceCheck {
  name: string;
  url: string;
  accessed_live: boolean;
  http_status: number | null;
  note: string;
}

export interface RegisteredCountryItem {
  iso_code: string;
  country_name: string;
  adapter?: string | null;
  customs_authority?: string | null;
  official_tariff_database_url?: string | null;
  verification_status: string;
}

export interface TariffDetails {
  standard_duty_rate?: string | null;
  duty_basis?: string | null;
  duty_type?: string | null;
  duty_verification_status?: string | null;
  duty_source?: string | null;
  preferential_duty_rate?: string | null;
  trade_agreement?: string | null;
  rules_of_origin_note?: string | null;
  vat_or_import_tax?: string | null;
  vat_verification_status?: string | null;
  additional_measures?: string | null;
}

export interface ImportEligibilityResponse {
  destination_country: string;
  country_name: string;
  customs_authority?: string | null;
  indian_hs_code: string;
  dest_tariff_code: string | null;
  dest_tariff_description: string | null;
  product_description: string;
  origin_country: string;
  shipment_date: string;
  eligibility_status: "ALLOWED" | "RESTRICTED" | "PROHIBITED" | "NEEDS_REVIEW";
  eligibility_decision?: "APPROVED" | "REJECTED" | "CONDITIONAL" | "UNABLE_TO_DETERMINE";
  superseded_note?: string | null;
  trust_status?: string;
  tariff_details?: TariffDetails | null;
  reason: string;
  explanation: string;
  required_permissions_and_certifications: string[];
  labelling_and_packaging_conditions: string[];
  india_origin_conditions: string[];
  citations: ImportEligibilityCitation[];
  rag_clauses?: Array<{
    chunk_id: string;
    score: number;
    document_name: string;
    chunk_role?: string;
    page_number: number;
    hs_code?: string | null;
    chapter?: string;
    effective_date?: string | null;
    verification_status: string;
    clause_excerpt: string;
  }>;
  rules_checks?: Array<{
    rule: string;
    status: string;
    detail: string;
  }>;
  verification_summary?: {
    status: "VERIFIED" | "PARTIALLY_VERIFIED" | "UNVERIFIED";
    matched_checks: number;
    total_checks: number;
    label: string;
  } | null;
  official_sources_checked: OfficialSourceCheck[];
  verification_status: string;
  last_retrieved_at?: string;
  disclaimer: string;
}

export interface SourceStatusItem {
  source_name: string;
  issuing_authority: string;
  source_type: string;
  url?: string | null;
  access_status: string;
  data_retrieval_status: string;
  last_successful_retrieval?: string | null;
  records_extracted: number;
  verification_status: string;
  error_details?: string | null;
  effective_from?: string | null;
  effective_to?: string | null;
}

export interface SourceStatusResponse {
  destination_country: string;
  country_name?: string;
  sources: SourceStatusItem[];
  summary: {
    documents_ingested: number;
    total_records: number;
    last_ingested_at?: string | null;
  };
  ingestion_status?: Record<string, unknown>;
}

export interface ExtractedTariffRecord {
  id: number;
  destination_country: string;
  hs8: string;
  dest_tariff_code: string;
  dest_tariff_formatted: string;
  description: string;
  arabic_description?: string;
  unit: string;
  duty_rate: string;
  prohibited: number;
  is_incomplete?: number;
  page_number: number;
  source_document: string;
  effective_from?: string | null;
  effective_to?: string | null;
  verification_status: string;
}

export interface ExtractedTariffRecordsResponse {
  destination_country: string;
  hs_code?: string | null;
  count: number;
  records: ExtractedTariffRecord[];
}
