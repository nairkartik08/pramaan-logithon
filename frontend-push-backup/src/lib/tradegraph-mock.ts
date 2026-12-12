import type {
  ActiveRuleCitation,
  MarketRouteCompareResponse,
  MarketRouteItem,
  TradeGraphEdge,
  TradeGraphNode,
  TradeGraphResponse,
} from "@/types/pramaan";

export interface SeedRuleDefinition {
  rule_id: string;
  scheme: string;
  code: string;
  hs_codes: string[];
  destinations: Array<"DE" | "AE" | "US">;
  rate_pct: number;
  cap_inr_per_unit: number | null;
  valid_from: string;
  valid_to: string | null;
  supersedes: string | null;
  mutually_exclusive_with: string[];
  notification_no: string;
  source_url: string;
  verification_status: string;
  rule_text: string;
}

export const RULE_DATASET_VERSION = "2026.12.01-pilot";

export const SEEDED_RULES: SeedRuleDefinition[] = [
  {
    rule_id: "ROSCTL-61091000-2026",
    scheme: "RoSCTL",
    code: "610901",
    hs_codes: ["61091000"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 3.1,
    cap_inr_per_unit: 18.0,
    valid_from: "2024-04-01",
    valid_to: "2026-12-31",
    supersedes: "ROSCTL-61091000-2021",
    mutually_exclusive_with: ["610901D"],
    notification_no: "DGFT Notification No. 72/2023-24",
    source_url: "https://dgft.gov.in/CP/?opt=rosctl",
    verification_status: "verified",
    rule_text:
      "Cotton knitted T-shirts under Chapter 61 qualify for RoSCTL e-Scrip through 31 Dec 2026; mutually exclusive with RoDTEP and Special AA.",
  },
  {
    rule_id: "ROSCTL-62052000-2026",
    scheme: "RoSCTL",
    code: "620501",
    hs_codes: ["62052000"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 2.8,
    cap_inr_per_unit: 22.0,
    valid_from: "2024-04-01",
    valid_to: "2026-12-31",
    supersedes: "ROSCTL-62052000-2021",
    mutually_exclusive_with: [],
    notification_no: "DGFT Notification No. 72/2023-24",
    source_url: "https://dgft.gov.in/CP/?opt=rosctl",
    verification_status: "verified",
    rule_text:
      "Men's woven cotton shirts under Chapter 62 qualify for RoSCTL rebate subject to per-piece statutory caps through 31 Dec 2026.",
  },
  {
    rule_id: "AIR-DBK-61091000-2026",
    scheme: "AIR Drawback",
    code: "610901B",
    hs_codes: ["61091000"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 1.9,
    cap_inr_per_unit: 12.0,
    valid_from: "2024-10-01",
    valid_to: null,
    supersedes: "AIR-DBK-61091000-2023",
    mutually_exclusive_with: ["610901D"],
    notification_no: "CBIC Notification No. 77/2023-Customs (N.T.)",
    source_url: "https://cbic-gst.gov.in/duty-drawback.html",
    verification_status: "verified",
    rule_text:
      "All Industry Rate (AIR) Duty Drawback stackable with RoSCTL under ICEGATE Scheme Code 60 using suffix B (blocked under Special AA).",
  },
  {
    rule_id: "AIR-DBK-62052000-2026",
    scheme: "AIR Drawback",
    code: "620501B",
    hs_codes: ["62052000"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 1.7,
    cap_inr_per_unit: 14.0,
    valid_from: "2024-10-01",
    valid_to: null,
    supersedes: "AIR-DBK-62052000-2023",
    mutually_exclusive_with: [],
    notification_no: "CBIC Notification No. 77/2023-Customs (N.T.)",
    source_url: "https://cbic-gst.gov.in/duty-drawback.html",
    verification_status: "verified",
    rule_text:
      "All Industry Rate (AIR) Duty Drawback for woven cotton shirts stackable with RoSCTL under Scheme Code 60.",
  },
  {
    rule_id: "SPECIAL-AA-61091000-2026",
    scheme: "Special Advance Authorisation",
    code: "610901D",
    hs_codes: ["61091000"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 4.5,
    cap_inr_per_unit: null,
    valid_from: "2024-04-01",
    valid_to: null,
    supersedes: null,
    mutually_exclusive_with: ["610901", "610901B"],
    notification_no: "DGFT Public Notice No. 12/2024-25",
    source_url: "https://dgft.gov.in/CP/?opt=advance-authorisation",
    verification_status: "verified",
    rule_text:
      "Alternative lower AIR Drawback rate ('D' suffix) for apparel manufactured under Special Advance Authorisation; excludes standard 610901B.",
  },
  {
    rule_id: "RODTEP-84191110-2026",
    scheme: "RoDTEP",
    code: "RODTEPY",
    hs_codes: ["84191110"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 1.4,
    cap_inr_per_unit: 95.0,
    valid_from: "2024-09-30",
    valid_to: "2026-12-31",
    supersedes: "RODTEP-84191110-2023",
    mutually_exclusive_with: [],
    notification_no: "DGFT Notification No. 32/2024-25",
    source_url: "https://dgft.gov.in/CP/?opt=rodtep",
    verification_status: "verified",
    rule_text:
      "Non-apparel engineering export RoDTEP entitlement; requires SW_INFO_TYPE DTY / RDT / RODTEPY declaration prior to EGM finality.",
  },
  {
    rule_id: "RODTEP-RD001-84191110-2026",
    scheme: "RoDTEP",
    code: "RD001",
    hs_codes: ["84191110"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 0.8,
    cap_inr_per_unit: 45.0,
    valid_from: "2024-09-30",
    valid_to: "2026-12-31",
    supersedes: null,
    mutually_exclusive_with: [],
    notification_no: "DGFT Notification No. 32/2024-25 (Appendix 4R)",
    source_url: "https://dgft.gov.in/CP/?opt=rodtep",
    verification_status: "verified",
    rule_text:
      "Mandatory ICEGATE Statement Table declaration STATEMENT TYPE = DEC, STATEMENT CODE = RD001 for RoDTEP claim.",
  },
  {
    rule_id: "AGRI-MANGO-08045020-2026",
    scheme: "APEDA / Phytosanitary Compliance",
    code: "APEDA-0804",
    hs_codes: ["08045020"],
    destinations: ["DE", "AE", "US"],
    rate_pct: 0.0,
    cap_inr_per_unit: null,
    valid_from: "2024-01-01",
    valid_to: null,
    supersedes: null,
    mutually_exclusive_with: [],
    notification_no: "APEDA Export Advisory 04/2024",
    source_url: "https://apeda.gov.in/",
    verification_status: "verified",
    rule_text:
      "Requires APEDA registration, Plant Quarantine Phytosanitary Certificate, pesticide residue test, and traceability record.",
  },
];

export const DESTINATION_PROFILES: Record<
  "DE" | "AE" | "US",
  {
    country_name: string;
    fta_status: string;
    required_docs: string[];
    compliance_notes: string;
    origin_rule: string;
  }
> = {
  DE: {
    country_name: "Germany (EU)",
    fta_status:
      "India-EU BTIA (under negotiation); GSP withdrawn for most textiles",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "Certificate of Origin (Non-Preferential)",
    ],
    compliance_notes:
      "Regulation (EU) No 1007/2011 textile fibre composition labelling & REACH chemical checks apply.",
    origin_rule: "Non-Preferential Origin Declaration (EU customs verification)",
  },
  AE: {
    country_name: "United Arab Emirates",
    fta_status:
      "India-UAE CEPA (Active — preferential tariff subject to Rules of Origin)",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "CEPA Electronic Certificate of Origin (e-CoO)",
    ],
    compliance_notes:
      "CEPA e-CoO issued by authorised Indian agencies (EIA/FIEO); UAE MOCCAE rules for agri-perishables.",
    origin_rule: "India-UAE CEPA Melt-and-Pour / Cut-and-Sew Rules of Origin",
  },
  US: {
    country_name: "United States",
    fta_status: "MFN Tariff (No active India-US FTA)",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "Importer Security Filing (ISF 10+2)",
    ],
    compliance_notes:
      "CBP country-of-origin marking, textile fiber content labelling, and ISF 10+2 pre-arrival filing apply.",
    origin_rule: "CBP Substantial Transformation & Marking Rules",
  },
};

export const HS_PRESET_OPTIONS = [
  { hs_code: "61091000", label: "61091000 · Cotton Knit T-Shirts" },
  { hs_code: "62052000", label: "62052000 · Men's Woven Cotton Shirts" },
  { hs_code: "08045020", label: "08045020 · Fresh Alphonso Mangoes" },
  { hs_code: "84191110", label: "84191110 · Gas Water Heaters" },
  { hs_code: "99999999", label: "99999999 · Unseeded HS (Guardrail Test)" },
];

export function filterMockActiveRules(
  confirmedHs8: string,
  destCountry: "DE" | "AE" | "US",
  shipmentDate: string
): TradeGraphResponse["meta"] {
  const active_rules: ActiveRuleCitation[] = [];
  const expired_rules: ActiveRuleCitation[] = [];

  for (const rule of SEEDED_RULES) {
    if (!rule.hs_codes.includes(confirmedHs8)) continue;
    if (!rule.destinations.includes(destCountry)) continue;

    let isActive = true;
    if (rule.valid_from && shipmentDate < rule.valid_from) {
      isActive = false;
    }
    if (rule.valid_to && shipmentDate > rule.valid_to) {
      isActive = false;
    }

    const citation: ActiveRuleCitation = {
      rule_id: rule.rule_id,
      rule_version: RULE_DATASET_VERSION,
      scheme: rule.scheme,
      code: rule.code,
      rate_pct: rule.rate_pct,
      cap_inr_per_unit: rule.cap_inr_per_unit,
      notification_no: rule.notification_no,
      source_url: rule.source_url,
      valid_from: rule.valid_from,
      valid_to: rule.valid_to,
      verification_status: rule.verification_status,
    };

    if (isActive) {
      active_rules.push(citation);
    } else {
      expired_rules.push(citation);
    }
  }

  return {
    hs_code: confirmedHs8,
    dest_country: destCountry,
    shipment_date: shipmentDate,
    rule_snapshot_id: RULE_DATASET_VERSION,
    active_rules,
    expired_rules,
  };
}

export interface ExtendedTradeGraphResponse extends TradeGraphResponse {
  nodes: Array<
    TradeGraphNode & {
      data: TradeGraphNode["data"] & {
        status?: "active" | "expired";
        rule_id?: string;
        sublabel?: string;
      };
    }
  >;
  edges: Array<
    TradeGraphEdge & {
      animated?: boolean;
      edgeType?: string;
    }
  >;
}

/**
 * UI-only temporal NetworkX graph serializer aligned with
 * backend/app/services/trade_graph.py serialize_react_flow.
 */
export function buildMockTradeGraph(
  confirmedHs8: string,
  destCountry: "DE" | "AE" | "US",
  shipmentDate: string
): ExtendedTradeGraphResponse {
  const meta = filterMockActiveRules(confirmedHs8, destCountry, shipmentDate);
  const destProfile = DESTINATION_PROFILES[destCountry];

  const nodes: ExtendedTradeGraphResponse["nodes"] = [
    {
      id: `HS:${confirmedHs8}`,
      type: "HSCode",
      position: { x: 40, y: 175 },
      data: {
        label: `HS ${confirmedHs8}`,
        sublabel: "Confirmed ITC-HS-8",
      },
    },
    {
      id: `DEST:${destCountry}`,
      type: "DestinationRule",
      position: { x: 640, y: 175 },
      data: {
        label: destProfile.country_name,
        sublabel: destProfile.fta_status.split(";")[0],
      },
    },
  ];

  const edges: ExtendedTradeGraphResponse["edges"] = [];
  const allRules = [
    ...meta.active_rules.map((r) => ({ rule: r, status: "active" as const })),
    ...meta.expired_rules.map((r) => ({ rule: r, status: "expired" as const })),
  ];

  allRules.forEach(({ rule, status }, idx) => {
    const rId = `RULE:${rule.rule_id}`;
    nodes.push({
      id: rId,
      type: "RateRule",
      position: { x: 330, y: 40 + idx * 125 },
      data: {
        label: `${rule.scheme} (${rule.code})`,
        rate_pct: rule.rate_pct,
        notification_no: rule.notification_no,
        status,
        rule_id: rule.rule_id,
        sublabel:
          status === "active"
            ? `${rule.rate_pct}%${
                rule.cap_inr_per_unit !== null
                  ? ` · cap ₹${rule.cap_inr_per_unit}`
                  : ""
              }`
            : `Expired (${rule.valid_to})`,
      },
    });

    edges.push({
      id: `e-hs-${rule.rule_id}`,
      source: `HS:${confirmedHs8}`,
      target: rId,
      label: status === "active" ? "ELIGIBLE_FOR" : "EXPIRED_ON_DATE",
      animated: status === "active",
      edgeType: status === "active" ? "ELIGIBLE_FOR" : "EXPIRED",
    });

    edges.push({
      id: `e-dest-${rule.rule_id}`,
      source: rId,
      target: `DEST:${destCountry}`,
      label: "APPLIES_IN",
      animated: status === "active",
      edgeType: "APPLIES_IN",
    });
  });

  // Add DocumentSpec nodes required by the destination
  destProfile.required_docs.slice(0, 3).forEach((docName, idx) => {
    const docId = `DOC:${destCountry}:${idx}`;
    nodes.push({
      id: docId,
      type: "DocumentSpec",
      position: { x: 920, y: 55 + idx * 115 },
      data: {
        label: docName,
        sublabel: "Required Document",
      },
    });
    edges.push({
      id: `e-doc-${destCountry}-${idx}`,
      source: `DEST:${destCountry}`,
      target: docId,
      label: "REQUIRES_DOC",
      edgeType: "REQUIRES_DOC",
    });
  });

  return { nodes, edges, meta };
}

export function buildMockMarketRouteCompare(
  confirmedHs8: string,
  shipmentDate: string
): MarketRouteCompareResponse {
  const routes: MarketRouteItem[] = (["DE", "AE", "US"] as const).map((dest) => {
    const profile = DESTINATION_PROFILES[dest];
    const filtered = filterMockActiveRules(confirmedHs8, dest, shipmentDate);
    return {
      destination_country: dest,
      country_name: profile.country_name,
      fta_status: profile.fta_status,
      required_documents: profile.required_docs,
      compliance_notes: profile.compliance_notes,
      active_schemes: filtered.active_rules,
      expired_schemes: filtered.expired_rules,
    };
  });

  return {
    hs_code: confirmedHs8,
    shipment_date: shipmentDate,
    routes,
  };
}
