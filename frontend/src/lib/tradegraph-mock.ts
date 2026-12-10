import type {
  ActiveRuleCitation,
  MarketRouteCompareResponse,
  MarketRouteItem,
  TradeGraphEdge,
  TradeGraphNode,
  TradeGraphResponse,
} from "@/types/pramaan";

export interface HsPresetOption {
  hs_code: string;
  label: string;
}

export const HS_PRESET_OPTIONS: HsPresetOption[] = [
  { hs_code: "61091000", label: "61091000 · Cotton Knit T-Shirts" },
  { hs_code: "62052000", label: "62052000 · Woven Cotton Shirts" },
  { hs_code: "84191110", label: "84191110 · Gas Water Heaters" },
  { hs_code: "08045020", label: "08045020 · Alphonso Mangoes" },
  { hs_code: "99999999", label: "99999999 · Unseeded HS (Tier-3 Guard)" },
];

export interface DestinationProfile {
  country_name: string;
  fta_status: string;
  origin_rule: string;
  required_docs: string[];
  compliance_notes: string;
}

export const DESTINATION_PROFILES: Record<"DE" | "AE" | "US", DestinationProfile> = {
  DE: {
    country_name: "Germany (EU)",
    fta_status: "India-EU BTIA (under negotiation); GSP withdrawn for most textiles",
    origin_rule: "Non-Preferential Certificate of Origin (Chamber of Commerce / FIEO)",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "Certificate of Origin (Non-Preferential)",
    ],
    compliance_notes: "EU REACH & textile labeling (Regulation 1007/2011) apply.",
  },
  AE: {
    country_name: "United Arab Emirates",
    fta_status:
      "India-UAE CEPA (Active — preferential tariff subject to Rules of Origin)",
    origin_rule: "Wholly Obtained / Change in Tariff Subheading + 40% Value Addition (CEPA)",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "CEPA Certificate of Origin",
    ],
    compliance_notes: "CEPA CoO issued by authorised Indian agencies (e.g., EIA/FIEO).",
  },
  US: {
    country_name: "United States",
    fta_status: "MFN Tariff (No active India-US FTA)",
    origin_rule: "CBP Country-of-Origin Marking (19 CFR 134) & textile fiber disclosure",
    required_docs: [
      "Commercial Invoice",
      "Packing List",
      "Bill of Lading",
      "Importer Security Filing (ISF 10+2)",
    ],
    compliance_notes: "CBP country-of-origin marking & textile fiber content rules apply.",
  },
};

export interface SeededRuleEntry {
  rule_id: string;
  rule_version: string;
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

export const RULE_SNAPSHOT_VERSION = "2026.12.01-pilot";

export const SEEDED_RULES: SeededRuleEntry[] = [
  {
    rule_id: "ROSCTL-61091000-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "Rebate of State and Central Taxes and Levies for cotton knit T-shirts at 3.1% FOB subject to ₹18/unit statutory cap through 2026-12-31. Mutually exclusive with Special Advance Authorisation (610901D).",
  },
  {
    rule_id: "ROSCTL-62052000-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "RoSCTL rebate for woven cotton men's/boys' shirts at 2.8% FOB capped at ₹22/unit through 2026-12-31.",
  },
  {
    rule_id: "AIR-DBK-61091000-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "All Industry Rate Duty Drawback (Custom portion) at 1.9% FOB capped at ₹12/unit; stackable with RoSCTL (610901) unless Special AA (610901D) is claimed.",
  },
  {
    rule_id: "AIR-DBK-62052000-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "AIR Duty Drawback for woven cotton shirts at 1.7% FOB capped at ₹14/unit.",
  },
  {
    rule_id: "SPECIAL-AA-61091000-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "Duty-free input import entitlement (4.5% notional value) for Special Advance Authorisation. Strictly mutually exclusive with RoSCTL (610901) and AIR Drawback (610901B).",
  },
  {
    rule_id: "RODTEP-84191110-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "RoDTEP remission for domestic instantaneous gas water heaters at 1.4% FOB capped at ₹95/unit through 2026-12-31.",
  },
  {
    rule_id: "RODTEP-RD001-84191110-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "Appendix 4R supplementary RoDTEP line for engineering component duty neutralization at 0.8% FOB capped at ₹45/unit.",
  },
  {
    rule_id: "AGRI-MANGO-08045020-2026",
    rule_version: RULE_SNAPSHOT_VERSION,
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
      "Mandatory APEDA packhouse registration, phytosanitary certificate, and hot-water / irradiation treatment clearance for fresh mango exports.",
  },
];

export interface ExtendedTradeGraphNode extends TradeGraphNode {
  data: {
    label: string;
    sublabel?: string;
    status?: "active" | "expired";
    rule_id?: string;
    rate_pct?: number;
    notification_no?: string;
  };
}

export interface ExtendedTradeGraphEdge extends TradeGraphEdge {
  edgeType?: "ELIGIBLE_FOR" | "APPLIES_IN" | "REQUIRES_DOC" | "EXPIRED";
  animated?: boolean;
}

export interface ExtendedTradeGraphResponse extends Omit<TradeGraphResponse, "nodes" | "edges"> {
  nodes: ExtendedTradeGraphNode[];
  edges: ExtendedTradeGraphEdge[];
}

function toCitation(rule: SeededRuleEntry): ActiveRuleCitation {
  return {
    rule_id: rule.rule_id,
    rule_version: rule.rule_version,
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
}

export function filterRulesForDate(
  hsCode: string,
  destCountry: "DE" | "AE" | "US",
  shipmentDate: string
): { active_rules: ActiveRuleCitation[]; expired_rules: ActiveRuleCitation[] } {
  const active_rules: ActiveRuleCitation[] = [];
  const expired_rules: ActiveRuleCitation[] = [];

  for (const rule of SEEDED_RULES) {
    if (!rule.hs_codes.includes(hsCode)) continue;
    if (!rule.destinations.includes(destCountry)) continue;

    const afterStart = !rule.valid_from || shipmentDate >= rule.valid_from;
    const beforeEnd = !rule.valid_to || shipmentDate <= rule.valid_to;
    const citation = toCitation(rule);

    if (afterStart && beforeEnd) {
      active_rules.push(citation);
    } else {
      expired_rules.push(citation);
    }
  }

  return { active_rules, expired_rules };
}

export function buildMockTradeGraph(
  hsCode: string,
  destCountry: "DE" | "AE" | "US",
  shipmentDate: string
): ExtendedTradeGraphResponse {
  const { active_rules, expired_rules } = filterRulesForDate(
    hsCode,
    destCountry,
    shipmentDate
  );
  const profile = DESTINATION_PROFILES[destCountry];

  const allRules = [
    ...active_rules.map((r) => ({ rule: r, expired: false })),
    ...expired_rules.map((r) => ({ rule: r, expired: true })),
  ];

  const nodes: ExtendedTradeGraphNode[] = [
    {
      id: `HS:${hsCode}`,
      type: "HSCode",
      position: { x: 20, y: 150 },
      data: {
        label: `HS ${hsCode}`,
        sublabel:
          HS_PRESET_OPTIONS.find((o) => o.hs_code === hsCode)?.label.split("·")[1]?.trim() ??
          "ITC-HS-8 Line",
      },
    },
    {
      id: `DEST:${destCountry}`,
      type: "DestinationRule",
      position: { x: 580, y: 150 },
      data: {
        label: profile.country_name,
        sublabel: profile.fta_status,
      },
    },
  ];

  const edges: ExtendedTradeGraphEdge[] = [];

  allRules.forEach(({ rule, expired }, idx) => {
    const rId = `RULE:${rule.rule_id}`;
    nodes.push({
      id: rId,
      type: "RateRule",
      position: { x: 290, y: 35 + idx * 105 },
      data: {
        label: `${rule.scheme} (${rule.code})`,
        sublabel: `${rule.rate_pct}%${
          rule.cap_inr_per_unit !== null ? ` · cap ₹${rule.cap_inr_per_unit}` : ""
        }`,
        status: expired ? "expired" : "active",
        rule_id: rule.rule_id,
        rate_pct: rule.rate_pct,
        notification_no: rule.notification_no,
      },
    });

    edges.push({
      id: `e-${hsCode}-${rule.rule_id}`,
      source: `HS:${hsCode}`,
      target: rId,
      label: expired ? "EXPIRED" : "ELIGIBLE_FOR",
      edgeType: expired ? "EXPIRED" : "ELIGIBLE_FOR",
      animated: !expired,
    });

    edges.push({
      id: `e-${rule.rule_id}-${destCountry}`,
      source: rId,
      target: `DEST:${destCountry}`,
      label: expired ? "INACTIVE" : "APPLIES_IN",
      edgeType: expired ? "EXPIRED" : "APPLIES_IN",
    });
  });

  profile.required_docs.forEach((docName, idx) => {
    const docId = `DOC:${destCountry}:${idx}`;
    nodes.push({
      id: docId,
      type: "DocumentSpec",
      position: { x: 850, y: 30 + idx * 82 },
      data: { label: docName },
    });
    edges.push({
      id: `e-doc-${destCountry}-${idx}`,
      source: `DEST:${destCountry}`,
      target: docId,
      label: "REQUIRES_DOC",
      edgeType: "REQUIRES_DOC",
    });
  });

  return {
    nodes,
    edges,
    meta: {
      hs_code: hsCode,
      dest_country: destCountry,
      shipment_date: shipmentDate,
      rule_snapshot_id: RULE_SNAPSHOT_VERSION,
      active_rules,
      expired_rules,
    },
  };
}

export function buildMockMarketRouteCompare(
  hsCode: string,
  shipmentDate: string
): MarketRouteCompareResponse {
  const routes: MarketRouteItem[] = (["DE", "AE", "US"] as const).map((dest) => {
    const profile = DESTINATION_PROFILES[dest];
    const { active_rules, expired_rules } = filterRulesForDate(
      hsCode,
      dest,
      shipmentDate
    );
    return {
      destination_country: dest,
      country_name: profile.country_name,
      fta_status: profile.fta_status,
      required_documents: profile.required_docs,
      compliance_notes: profile.compliance_notes,
      active_schemes: active_rules,
      expired_schemes: expired_rules,
    };
  });

  return {
    hs_code: hsCode,
    shipment_date: shipmentDate,
    routes,
  };
}
