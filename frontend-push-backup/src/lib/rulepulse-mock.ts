import { RULE_DATASET_VERSION, SEEDED_RULES } from "@/lib/tradegraph-mock";
import type {
  AffectedOpenShipment,
  RuleSimulateRequest,
  RuleSimulateResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface RulePulsePreset {
  id: string;
  label: string;
  description: string;
  request: RuleSimulateRequest;
}

export const RULEPULSE_PRESETS: RulePulsePreset[] = [
  {
    id: "dgft-99-6109",
    label: "DGFT-99/2026 · 6109* Rate Cut (3.1% → 2.1%)",
    description: "SRS Case 14: Impacts open 6109* shipments; closed remain pinned.",
    request: {
      notification_no: "DGFT-99/2026",
      effective_date: "2026-12-20",
      target_hs_prefix: "6109",
      new_rate_pct: 2.1,
      new_cap_inr_per_unit: 14.0,
    },
  },
  {
    id: "mot-boost-6109",
    label: "MoT-104/2026 · 6109* Rate Enhancement (3.1% → 3.8%)",
    description: "Positive e-Scrip delta across open cotton knit apparel shipments.",
    request: {
      notification_no: "MoT-104/2026",
      effective_date: "2026-12-22",
      target_hs_prefix: "6109",
      new_rate_pct: 3.8,
      new_cap_inr_per_unit: 20.0,
    },
  },
  {
    id: "rodtep-8419",
    label: "DGFT-45/2026 · 8419* RoDTEP Revision (1.4% → 1.9%)",
    description: "Engineering goods RoDTEP Appendix 4R rate adjustment.",
    request: {
      notification_no: "DGFT-45/2026",
      effective_date: "2026-12-24",
      target_hs_prefix: "8419",
      new_rate_pct: 1.9,
      new_cap_inr_per_unit: 110.0,
    },
  },
];

export interface HistoricalSnapshotRecord {
  assessment_id: string;
  shipment_id: string;
  hs_code: string;
  fob_value_inr: number;
  pinned_rule_version: string;
  approved_at: string;
  approved_by: string;
}

export const SAMPLE_CLOSED_ASSESSMENTS: HistoricalSnapshotRecord[] = [
  {
    assessment_id: "ASM-HIST-6109A",
    shipment_id: "SHP-HIST-0041",
    hs_code: "61091000",
    fob_value_inr: 3200000,
    pinned_rule_version: RULE_DATASET_VERSION,
    approved_at: "2026-12-04T11:20:00Z",
    approved_by: "senior_cha",
  },
  {
    assessment_id: "ASM-HIST-8419B",
    shipment_id: "SHP-HIST-0038",
    hs_code: "84191110",
    fob_value_inr: 1500000,
    pinned_rule_version: RULE_DATASET_VERSION,
    approved_at: "2026-11-28T16:05:00Z",
    approved_by: "compliance_lead",
  },
];

const SAMPLE_OPEN_FALLBACK: Array<{
  shipment_id: string;
  hs_code: string;
  fob_value_inr: number;
  quantity: number;
}> = [
  {
    shipment_id: "SHP-OPEN-6109",
    hs_code: "61091000",
    fob_value_inr: 5000000,
    quantity: 5000,
  },
  {
    shipment_id: "SHP-OPEN-8419",
    hs_code: "84191110",
    fob_value_inr: 1000000,
    quantity: 200,
  },
];

export interface ExtendedRuleSimulateResult extends RuleSimulateResponse {
  old_cap_inr_per_unit: number | null;
  new_cap_inr_per_unit: number | null;
  effective_date: string;
  target_hs_prefix: string;
  source_url: string;
}

/**
 * UI-only deterministic RulePulse diff simulator aligned with
 * backend/app/services/rule_pulse.py simulate_rule_update.
 * Replace with api.simulateRuleUpdate(...) during backend integration.
 */
export function mockSimulateRuleUpdate(
  req: RuleSimulateRequest,
  recentShipments: ShipmentTwin[]
): ExtendedRuleSimulateResult {
  const matched = SEEDED_RULES.find((r) =>
    r.hs_codes.some((hs) => hs.startsWith(req.target_hs_prefix))
  );

  const oldRuleId = matched
    ? matched.rule_id
    : `RULE-${req.target_hs_prefix}-BASE`;
  const oldRatePct = matched ? matched.rate_pct : 0;
  const oldCap = matched ? matched.cap_inr_per_unit : null;

  const revHex = Math.random().toString(16).slice(2, 8).toUpperCase();
  const newRuleId = `${oldRuleId}-REV-${revHex}`;
  const alertId = `ALERT-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;

  // Combine open session shipments + sample open shipments (avoiding duplicate IDs)
  const sessionOpen = recentShipments
    .filter((s) => s.status !== "approved")
    .map((s) => ({
      shipment_id: s.shipment_id,
      hs_code: s.confirmed_hs8 ?? s.hs_code ?? "61091000",
      fob_value_inr: s.fob_value_inr > 0 ? s.fob_value_inr : 5000000,
      quantity: s.quantity > 0 ? s.quantity : 5000,
    }));

  const seenIds = new Set(sessionOpen.map((s) => s.shipment_id));
  const combinedOpen = [
    ...sessionOpen,
    ...SAMPLE_OPEN_FALLBACK.filter((s) => !seenIds.has(s.shipment_id)),
  ];

  const affected_open_shipments: AffectedOpenShipment[] = combinedOpen
    .filter((s) => s.hs_code.startsWith(req.target_hs_prefix))
    .map((s) => ({
      shipment_id: s.shipment_id,
      hs_code: s.hs_code,
      quantity: s.quantity,
      old_rate_pct: oldRatePct,
      new_rate_pct: req.new_rate_pct,
      delta_inr:
        Math.round(
          s.fob_value_inr * ((req.new_rate_pct - oldRatePct) / 100) * 100
        ) / 100,
    }));

  return {
    alert_id: alertId,
    notification_no: req.notification_no,
    new_rule_id: newRuleId,
    supersedes: oldRuleId,
    old_rate_pct: oldRatePct,
    new_rate_pct: req.new_rate_pct,
    affected_open_shipments,
    closed_assessments_untouched: true,
    old_cap_inr_per_unit: oldCap,
    new_cap_inr_per_unit: req.new_cap_inr_per_unit ?? null,
    effective_date: req.effective_date,
    target_hs_prefix: req.target_hs_prefix,
    source_url: matched?.source_url ?? "https://dgft.gov.in/",
  };
}
