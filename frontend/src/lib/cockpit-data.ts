import type { ShipmentTwin, UserRole } from "@/types/pramaan";

export interface SamplePreviewTwin {
  label: string;
  twin: ShipmentTwin;
}

export const SAMPLE_PREVIEW_TWINS: SamplePreviewTwin[] = [
  {
    label: "61091000 · Tirupur → DE",
    twin: {
      shipment_id: "PREVIEW-6109-DE",
      exporter_name: "Kaveri Knitwear Exports Pvt Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AAACK1234F",
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description:
        "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000",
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
    label: "84191110 · Pune → AE",
    twin: {
      shipment_id: "PREVIEW-8419-AE",
      exporter_name: "Sahyadri Thermal Systems LLP",
      exporter_type: "Manufacturer Exporter",
      iec_code: "AABCS9087K",
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description:
        "400 instantaneous gas water heaters for domestic use to UAE under CEPA",
      hs_code: "84191110",
      confirmed_hs8: "84191110",
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "AE",
      incoterm: "CIF",
      fob_value_inr: 3200000,
      quantity: 400,
      unit: "NOS",
      gross_weight_kg: 4400,
      net_weight_kg: 4000,
      shipment_date: "2026-12-18",
      status: "hs_confirmed",
    },
  },
  {
    label: "08045020 · Ratnagiri → US",
    twin: {
      shipment_id: "PREVIEW-0804-US",
      exporter_name: "Konkan Fresh Agro Exports",
      exporter_type: "Merchant Exporter",
      iec_code: null,
      gst_route: null,
      input_sourcing: "Domestic",
      product_description:
        "2,500 kg fresh Alphonso mangoes from Ratnagiri to United States",
      hs_code: "08045020",
      confirmed_hs8: null,
      hs_confirmed: false,
      origin_country: "IN",
      destination_country: "US",
      incoterm: "FOB",
      fob_value_inr: 1850000,
      quantity: 2500,
      unit: "KGS",
      gross_weight_kg: 2700,
      net_weight_kg: 2500,
      shipment_date: "2026-12-18",
      status: "draft",
    },
  },
];

export interface RoleCapabilitySpec {
  role: UserRole;
  operationalGoals: string;
  permittedActions: string[];
  primaryRoutes: Array<{ href: string; label: string }>;
}

export const ROLE_CAPABILITIES: Record<UserRole, RoleCapabilitySpec> = {
  "MSME Exporter": {
    role: "MSME Exporter",
    operationalGoals:
      "Enter shipment details, complete compliance fields, estimate eligible incentives, and verify documents.",
    permittedActions: [
      "Create shipment records from text or Commercial Invoice & Packing List PDFs",
      "Confirm high-confidence 8-digit ITC-HS classifications",
      "Estimate RoSCTL, RoDTEP, and Duty Drawback payouts with caps applied",
      "Check invoice vs. packing list mismatches and prepare clean draft fixes",
    ],
    primaryRoutes: [
      { href: "/intake", label: "Shipment Intake" },
      { href: "/document-dna", label: "Document Check" },
      { href: "/hs-intelligence", label: "HS Code Gate" },
    ],
  },
  "CHA / Freight Forwarder": {
    role: "CHA / Freight Forwarder",
    operationalGoals:
      "Verify customs tariff lines, check destination market rules, resolve document discrepancies, and export filing payloads.",
    permittedActions: [
      "Verify ITC-HS-8 classifications and product attributes",
      "Compare Germany, UAE (CEPA), and US destination rules & documents",
      "Resolve invoice vs. packing list discrepancies and review hold-risk indicators",
      "Approve shipments and export ICEGATE-ready JSON and PDF reports",
    ],
    primaryRoutes: [
      { href: "/tradegraph", label: "Rules & Markets" },
      { href: "/document-dna", label: "Document Check" },
      { href: "/passport", label: "Approval & Export" },
    ],
  },
  "Compliance Reviewer": {
    role: "Compliance Reviewer",
    operationalGoals:
      "Enforce export controls, review escalated HS classifications, check circular rate impacts, and grant final sign-off.",
    permittedActions: [
      "Review and override SCOMET or low-confidence HS classification holds",
      "Audit government notifications, validity windows, and rule changes",
      "Preview how DGFT or CBIC circular rate updates affect open shipments",
      "Approve or escalate shipments while keeping historical filings locked",
    ],
    primaryRoutes: [
      { href: "/hs-intelligence", label: "HS Escalation Review" },
      { href: "/rulepulse", label: "Policy Updates" },
      { href: "/passport", label: "Reviewer Sign-Off" },
    ],
  },
  "Policy Admin": {
    role: "Policy Admin",
    operationalGoals:
      "Create, verify, and publish versioned export incentive policies and monitor RulePulse impact alerts.",
    permittedActions: [
      "Create and edit draft policy versions",
      "Verify official DGFT / CBIC source references",
      "Publish immutable policy versions to the active-rule repository",
      "Inspect policy version history and exporter impact notifications",
    ],
    primaryRoutes: [
      { href: "/admin-policy", label: "Admin Policy" },
      { href: "/rulepulse", label: "Policy Updates" },
    ],
  },
};

export interface BackendContractSpec {
  module: string;
  method: "GET" | "POST";
  path: string;
  purpose: string;
}

export const BACKEND_CONTRACTS: BackendContractSpec[] = [
  {
    module: "Health",
    method: "GET",
    path: "/health",
    purpose: "Check verification server connection",
  },
  {
    module: "Shipment Intake",
    method: "POST",
    path: "/api/v1/intake/parse",
    purpose: "Extract shipment details & missing compliance fields from text or PDF",
  },
  {
    module: "Document Check",
    method: "POST",
    path: "/api/v1/documents/analyze/{shipment_id}",
    purpose: "Run 3-way validation across Invoice, Packing List, and Shipment Twin",
  },
  {
    module: "HS Code Gate",
    method: "POST",
    path: "/api/v1/hs/classify",
    purpose: "Verify document-declared HS codes or classify pending items against ITC-HS",
  },
  {
    module: "HS Confirmation",
    method: "POST",
    path: "/api/v1/hs/confirm",
    purpose: "Confirm or override the 8-digit ITC-HS code after Document Check passes",
  },
  {
    module: "Market Comparison",
    method: "GET",
    path: "/api/v1/marketroute/compare",
    purpose: "Compare Germany, UAE, and US tariffs & required documents",
  },
  {
    module: "Policy Rules",
    method: "GET",
    path: "/api/v1/marketroute/graph",
    purpose: "Show active export rules filtered by your shipment date",
  },
  {
    module: "Incentive Calculator",
    method: "POST",
    path: "/api/v1/benefitiq/evaluate/{shipment_id}",
    purpose: "Calculate maximum eligible incentives under per-unit caps",
  },
  {
    module: "Scenario Testing",
    method: "POST",
    path: "/api/v1/benefitiq/whatif",
    purpose: "Test how HS code, value, or Advance Authorisation changes payouts",
  },
  {
    module: "Document Check",
    method: "POST",
    path: "/api/v1/documents/check",
    purpose: "Run 8 cross-checks between Commercial Invoice and Packing List",
  },
  {
    module: "Draft Fixes",
    method: "POST",
    path: "/api/v1/documents/reconcile",
    purpose: "Apply safe draft corrections without modifying uploaded files",
  },
  {
    module: "Hold Risk Advisory",
    method: "POST",
    path: "/api/v1/documents/hold-risk",
    purpose: "Estimate advisory customs inspection risk drivers",
  },
  {
    module: "Policy Updates",
    method: "POST",
    path: "/api/v1/rulepulse/simulate",
    purpose: "Preview DGFT/CBIC circular rate impact on open shipments",
  },
  {
    module: "Readiness Summary",
    method: "GET",
    path: "/api/v1/passport/{shipment_id}",
    purpose: "Compile unified incentive, document, and compliance summary",
  },
  {
    module: "Reviewer Sign-Off",
    method: "POST",
    path: "/api/v1/passport/{shipment_id}/approve",
    purpose: "Record reviewer approval or escalation in the audit log",
  },
  {
    module: "Filing JSON Export",
    method: "GET",
    path: "/api/v1/passport/{shipment_id}/export/json",
    purpose: "Download ICEGATE-ready JSON filing once approved",
  },
  {
    module: "Printable Report",
    method: "GET",
    path: "/api/v1/passport/{shipment_id}/export/pdf",
    purpose: "Download printable Export Readiness PDF once approved",
  },
];
