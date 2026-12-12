import type { ShipmentTwin, UserRole } from "@/types/pramaan";

export interface RoleCapabilitySpec {
  role: UserRole;
  operationalGoals: string;
  permittedActions: string[];
  primaryRoutes: Array<{ label: string; href: string }>;
}

export const ROLE_CAPABILITIES: Record<UserRole, RoleCapabilitySpec> = {
  "MSME Exporter": {
    role: "MSME Exporter",
    operationalGoals:
      "Identify required export and destination documents, uncover eligible incentives, catch invoice errors early, and compare target markets.",
    permittedActions: [
      "Create Shipment Twin via prompt or PDF upload",
      "Confirm 8-digit ITC-HS code",
      "Run BenefitIQ What-If & MarketRoute comparisons",
      "Apply Document DNA reconciliation drafts & view Passport",
    ],
    primaryRoutes: [
      { label: "Smart Intake", href: "/intake" },
      { label: "HS Intelligence", href: "/hs-intelligence" },
      { label: "BenefitIQ Simulator", href: "/benefitiq" },
    ],
  },
  "CHA / Freight Forwarder": {
    role: "CHA / Freight Forwarder",
    operationalGoals:
      "Prevent customs holds, verify exact ICEGATE scheme codes and declarations before EGM filing, and ingest clean payloads.",
    permittedActions: [
      "Inspect Document DNA flags & Readiness Score",
      "Review experimental synthetic hold-risk drivers",
      "Approve Export Readiness Passport for filing",
      "Export Live IMPEX JSON & Passport PDF",
    ],
    primaryRoutes: [
      { label: "Document DNA & Risk", href: "/document-dna" },
      { label: "Readiness Passport", href: "/passport" },
    ],
  },
  "Compliance Reviewer": {
    role: "Compliance Reviewer",
    operationalGoals:
      "Maintain rule versions, verify regulatory changes, and resolve low-confidence or SCOMET classifications.",
    permittedActions: [
      "Review escalated low-confidence (< 0.75) or SCOMET cases",
      "Override or confirm restricted HS classifications",
      "Trigger & verify RulePulse circular notification diffs",
      "Inspect historical rule snapshots & audit trail",
    ],
    primaryRoutes: [
      { label: "HS Intelligence", href: "/hs-intelligence" },
      { label: "RulePulse", href: "/rulepulse" },
      { label: "Readiness Passport", href: "/passport" },
    ],
  },
};

export interface BackendContractEntry {
  module: string;
  method: "GET" | "POST";
  path: string;
  purpose: string;
}

export const BACKEND_CONTRACTS: BackendContractEntry[] = [
  { module: "Core", method: "GET", path: "/health", purpose: "API availability & service status" },
  { module: "Intake", method: "POST", path: "/api/v1/intake/parse", purpose: "Parse prompt / PDF into ShipmentTwin + slot questions" },
  { module: "HS", method: "POST", path: "/api/v1/hs/classify", purpose: "BM25 ITC-HS retrieval + SCOMET / knit-woven flags" },
  { module: "HS", method: "POST", path: "/api/v1/hs/confirm", purpose: "Lock confirmed_hs8 and log audit event" },
  { module: "TradeGraph", method: "GET", path: "/api/v1/marketroute/graph", purpose: "Temporal NetworkX subgraph for React Flow" },
  { module: "MarketRoute", method: "GET", path: "/api/v1/marketroute/compare", purpose: "Factual DE / AE / US destination comparison" },
  { module: "BenefitIQ", method: "POST", path: "/api/v1/benefitiq/evaluate/{shipment_id}", purpose: "OR-Tools CP-SAT optimal stack for confirmed shipment" },
  { module: "BenefitIQ", method: "POST", path: "/api/v1/benefitiq/whatif", purpose: "Isolated What-If CP-SAT simulation" },
  { module: "Document DNA", method: "POST", path: "/api/v1/documents/check", purpose: "8 deterministic Invoice vs Packing List checks" },
  { module: "Document DNA", method: "POST", path: "/api/v1/documents/reconcile", purpose: "Non-destructive draft fixes + Readiness recalc" },
  { module: "Hold-Risk", method: "POST", path: "/api/v1/documents/hold-risk", purpose: "Experimental synthetic XGBoost + SHAP drivers" },
  { module: "RulePulse", method: "POST", path: "/api/v1/rulepulse/simulate", purpose: "Rule version diff + open-shipment rupee deltas" },
  { module: "Passport", method: "GET", path: "/api/v1/passport/{shipment_id}", purpose: "Assemble & persist Export Readiness Passport" },
  { module: "Passport", method: "POST", path: "/api/v1/passport/{shipment_id}/approve", purpose: "Record human APPROVE / ESCALATE gate" },
  { module: "Export", method: "GET", path: "/api/v1/passport/{shipment_id}/export/json", purpose: "Gated Live IMPEX canonical JSON payload" },
  { module: "Export", method: "GET", path: "/api/v1/passport/{shipment_id}/export/pdf", purpose: "Gated ReportLab Passport PDF binary" },
];

/**
 * Clearly isolated UI-only sample preview twins matching SRS/seed examples.
 * Used only when the user explicitly clicks "Load UI Preview" before creating a live shipment.
 */
export const SAMPLE_PREVIEW_TWINS: Array<{ label: string; twin: ShipmentTwin }> = [
  {
    label: "61091000 · Cotton Knit T-Shirts → DE",
    twin: {
      shipment_id: "PREVIEW-6109-DE",
      exporter_name: "Demo Apparel Exports Pvt Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: null,
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description: "5,000 cotton knit T-shirts from Tirupur to Germany",
      hs_code: "61091000",
      confirmed_hs8: "61091000",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "DE",
      incoterm: "FOB",
      fob_value_inr: 5000000,
      quantity: 5000,
      unit: "PCS",
      gross_weight_kg: 1320,
      net_weight_kg: 1250,
      shipment_date: "2026-12-18",
      status: "hs_confirmed",
    },
  },
  {
    label: "84191110 · Gas Water Heaters → US",
    twin: {
      shipment_id: "PREVIEW-8419-US",
      exporter_name: "Demo Engineering Works Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: "ABCDE1234F",
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description: "Instantaneous gas water heaters, for domestic use",
      hs_code: "84191110",
      confirmed_hs8: "84191110",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "US",
      incoterm: "FOB",
      fob_value_inr: 1000000,
      quantity: 200,
      unit: "NOS",
      gross_weight_kg: 2450,
      net_weight_kg: 2200,
      shipment_date: "2026-12-18",
      status: "hs_confirmed",
    },
  },
];
