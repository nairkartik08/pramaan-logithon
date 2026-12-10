import { SEEDED_RULES } from "@/lib/tradegraph-mock";
import type {
  AffectedOpenShipment,
  RuleSimulateRequest,
  RuleSimulateResponse,
  ShipmentTwin,
} from "@/types/pramaan";

export interface ExtendedRuleSimulateResult extends RuleSimulateResponse {
  effective_date: string;
  old_cap_inr_per_unit: number | null;
  new_cap_inr_per_unit: number | null;
}

export const RULEPULSE_PRESETS: Array<{
  id: string;
  label: string;
  request: RuleSimulateRequest;
}> = [
  {
    id: "rosctl-cut",
    label: "DGFT 6109 RoSCTL Cut (3.1% → 2.4%)",
    request: {
      notification_no: "DGFT Notification No. 48/2026-27",
      effective_date: "2026-12-20",
      target_hs_prefix: "6109",
      new_rate_pct: 2.4,
      new_cap_inr_per_unit: 15.0,
    },
  },
  {
    id: "rodtep-boost",
    label: "DGFT 8419 RoDTEP Revision (1.4% → 1.9%)",
    request: {
      notification_no: "DGFT Notification No. 51/2026-27",
      effective_date: "2026-12-22",
      target_hs_prefix: "8419",
      new_rate_pct: 1.9,
      new_cap_inr_per_unit: 110.0,
    },
  },
  {
    id: "woven-cut",
    label: "DGFT 6205 RoSCTL Cut (2.8% → 2.1%)",
    request: {
      notification_no: "DGFT Circular No. 19/2026",
      effective_date: "2026-12-24",
      target_hs_prefix: "6205",
      new_rate_pct: 2.1,
      new_cap_inr_per_unit: 18.0,
    },
  },
];

export interface ClosedAssessmentRecord {
  assessment_id: string;
  shipment_id: string;
  hs_code: string;
  fob_value_inr: number;
  pinned_rule_version: string;
  approved_by: string;
}

export const SAMPLE_CLOSED_ASSESSMENTS: ClosedAssessmentRecord[] = [
  {
    assessment_id: "ASM-98A12C4F",
    shipment_id: "SHP-CLOSED-6109",
    hs_code: "61091000",
    fob_value_inr: 4200000,
    pinned_rule_version: "2026.12.01-pilot",
    approved_by: "R. Deshmukh (CHA #4412)",
  },
  {
    assessment_id: "ASM-77D30B19",
    shipment_id: "SHP-CLOSED-8419",
    hs_code: "84191110",
    fob_value_inr: 2800000,
    pinned_rule_version: "2026.12.01-pilot",
    approved_by: "M. Iyer (Compliance Lead)",
  },
];

const FALLBACK_OPEN_SHIPMENTS: Array<{
  shipment_id: string;
  hs_code: string;
  fob_value_inr: number;
  quantity: number;
}> = [
  {
    shipment_id: "SHP-OPEN-6109A",
    hs_code: "61091000",
    fob_value_inr: 5000000,
    quantity: 5000,
  },
  {
    shipment_id: "SHP-OPEN-6205B",
    hs_code: "62052000",
    fob_value_inr: 3600000,
    quantity: 3000,
  },
  {
    shipment_id: "SHP-OPEN-8419C",
    hs_code: "84191110",
    fob_value_inr: 3200000,
    quantity: 400,
  },
];

export function mockSimulateRuleUpdate(
  req: RuleSimulateRequest,
  recentShipments: ShipmentTwin[]
): ExtendedRuleSimulateResult {
  const baseRule = SEEDED_RULES.find((r) =>
    r.hs_codes.some((hs) => hs.startsWith(req.target_hs_prefix))
  );

  const oldRuleId = baseRule?.rule_id ?? `RULE-${req.target_hs_prefix}-BASE`;
  const oldRatePct = baseRule?.rate_pct ?? 0;
  const oldCap = baseRule?.cap_inr_per_unit ?? null;

  const suffix = Math.random().toString(16).slice(2, 8).toUpperCase();
  const newRuleId = `${oldRuleId}-REV-${suffix}`;
  const alertId = `ALERT-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;

  const openSessionMatches = recentShipments.filter((s) => {
    const hs = s.confirmed_hs8 ?? s.hs_code ?? "";
    return hs.startsWith(req.target_hs_prefix) && s.status !== "approved";
  });

  const sourcePool =
    openSessionMatches.length > 0
      ? openSessionMatches.map((s) => ({
          shipment_id: s.shipment_id,
          hs_code: s.confirmed_hs8 ?? s.hs_code ?? req.target_hs_prefix,
          fob_value_inr: s.fob_value_inr,
          quantity: s.quantity,
        }))
      : FALLBACK_OPEN_SHIPMENTS.filter((s) =>
          s.hs_code.startsWith(req.target_hs_prefix)
        );

  const affected_open_shipments: AffectedOpenShipment[] = sourcePool.map((s) => ({
    shipment_id: s.shipment_id,
    hs_code: s.hs_code,
    quantity: s.quantity,
    old_rate_pct: oldRatePct,
    new_rate_pct: req.new_rate_pct,
    delta_inr: Number(
      (s.fob_value_inr * ((req.new_rate_pct - oldRatePct) / 100)).toFixed(2)
    ),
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
    effective_date: req.effective_date,
    old_cap_inr_per_unit: oldCap,
    new_cap_inr_per_unit: req.new_cap_inr_per_unit ?? oldCap,
  };
}
