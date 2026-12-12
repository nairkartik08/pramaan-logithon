import {
  filterMockActiveRules,
  RULE_DATASET_VERSION,
  SEEDED_RULES,
} from "@/lib/tradegraph-mock";
import type {
  BenefitIQResult,
  RuleCitation,
  SchemeAllocation,
  WhatIfRequest,
} from "@/types/pramaan";

export interface BenefitIQSimulationOutput {
  result: BenefitIQResult;
  rawUncappedTotalInr: number;
  capReductionInr: number;
  infeasibilityReason: string | null;
  schemeDetails: Array<{
    code: string;
    scheme: string;
    rawUncappedInr: number;
    cappedPotentialInr: number;
    capApplied: boolean;
    capPerUnitInr: number | null;
  }>;
}

export interface BenefitIQPreset {
  id: string;
  label: string;
  params: Omit<WhatIfRequest, "shipment_id">;
}

export const BENEFITIQ_PRESETS: BenefitIQPreset[] = [
  {
    id: "flagship-6109",
    label: "61091000 · Optimal Stack (DE)",
    params: {
      hs_code: "61091000",
      dest_country: "DE",
      fob_value_inr: 5000000,
      quantity: 5000,
      shipment_date: "2026-12-18",
      use_advance_authorisation: false,
      forced_schemes: null,
    },
  },
  {
    id: "infeasible-rodtep",
    label: "Force RoSCTL + RoDTEP (Infeasible)",
    params: {
      hs_code: "61091000",
      dest_country: "DE",
      fob_value_inr: 5000000,
      quantity: 5000,
      shipment_date: "2026-12-18",
      use_advance_authorisation: false,
      forced_schemes: ["610901", "RODTEPY"],
    },
  },
  {
    id: "special-aa",
    label: "Advance Authorisation (610901D)",
    params: {
      hs_code: "61091000",
      dest_country: "DE",
      fob_value_inr: 5000000,
      quantity: 5000,
      shipment_date: "2026-12-18",
      use_advance_authorisation: true,
      forced_schemes: null,
    },
  },
  {
    id: "engineering-rodtep",
    label: "84191110 · Engineering RoDTEP (US)",
    params: {
      hs_code: "84191110",
      dest_country: "US",
      fob_value_inr: 1000000,
      quantity: 200,
      shipment_date: "2026-12-18",
      use_advance_authorisation: false,
      forced_schemes: null,
    },
  },
  {
    id: "expired-2027",
    label: "2027-01-05 · Post-Expiry Window",
    params: {
      hs_code: "61091000",
      dest_country: "DE",
      fob_value_inr: 5000000,
      quantity: 5000,
      shipment_date: "2027-01-05",
      use_advance_authorisation: false,
      forced_schemes: null,
    },
  },
];

export const FORCIBLE_SCHEME_OPTIONS = [
  { code: "610901", label: "RoSCTL (610901)" },
  { code: "610901B", label: "AIR Drawback (610901B)" },
  { code: "610901D", label: "Special AA Drawback (610901D)" },
  { code: "RODTEPY", label: "RoDTEP (RODTEPY)" },
];

function computeCappedPaise(
  fobPaise: number,
  ratePct: number,
  quantity: number,
  capPerUnit: number | null
): { rawPaise: number; cappedPaise: number; capApplied: boolean } {
  const rawPaise = Math.round(fobPaise * (ratePct / 100));
  if (capPerUnit !== null) {
    const capPaise = Math.round(quantity * capPerUnit * 100);
    const cappedPaise = Math.min(rawPaise, capPaise);
    return { rawPaise, cappedPaise, capApplied: rawPaise > capPaise };
  }
  return { rawPaise, cappedPaise: rawPaise, capApplied: false };
}

/**
 * UI-only deterministic CP-SAT equivalent solver aligned with
 * backend/app/services/benefit_iq.py & rules_seed.yaml.
 * Replace with api.runWhatIf(...) / api.evaluateBenefits(...) during backend integration.
 */
export function mockRunBenefitIQ(req: WhatIfRequest): BenefitIQSimulationOutput {
  const shipmentId = req.shipment_id ?? "WHATIF-SIM";
  const dest = (req.dest_country ?? "DE").toUpperCase() as "DE" | "AE" | "US";
  const shipmentDate = req.shipment_date ?? "2026-12-18";
  const useAA = Boolean(req.use_advance_authorisation);
  const forced = req.forced_schemes ?? [];

  const filtered = filterMockActiveRules(req.hs_code, dest, shipmentDate);
  const activeRules = filtered.active_rules;
  const seedById = new Map(SEEDED_RULES.map((r) => [r.rule_id, r]));

  if (activeRules.length === 0) {
    return {
      result: {
        shipment_id: shipmentId,
        total_benefit_inr: 0,
        optimal_bundle: [],
        excluded_schemes: [],
        solver_status: "OPTIMAL",
        rule_snapshot_id: filtered.rule_snapshot_id,
      },
      rawUncappedTotalInr: 0,
      capReductionInr: 0,
      infeasibilityReason:
        filtered.expired_rules.length > 0
          ? `All seeded incentive rules for HS ${req.hs_code} expired before ${shipmentDate}.`
          : `No active incentive rules found for HS ${req.hs_code} on ${shipmentDate}.`,
      schemeDetails: [],
    };
  }

  const fobPaise = Math.round(Math.max(0, req.fob_value_inr) * 100);
  const qty = Math.max(0, req.quantity ?? 1);

  const candidates = activeRules.map((rule) => {
    const rawRule = seedById.get(rule.rule_id);
    const { rawPaise, cappedPaise, capApplied } = computeCappedPaise(
      fobPaise,
      rule.rate_pct,
      qty,
      rule.cap_inr_per_unit
    );
    const citation: RuleCitation = {
      rule_id: rule.rule_id,
      scheme: rule.scheme,
      notification_no: rule.notification_no,
      valid_from: rule.valid_from ?? shipmentDate,
      valid_to: rule.valid_to,
      source_url: rule.source_url,
      verification_status: rule.verification_status,
    };
    return {
      rule,
      rawRule,
      rawPaise,
      cappedPaise,
      capApplied,
      citation,
    };
  });

  // Check forced-scheme existence & statutory mutual exclusions
  const activeCodes = new Set(candidates.map((c) => c.rule.code));
  for (const reqCode of forced) {
    if (!activeCodes.has(reqCode)) {
      const isApparel =
        req.hs_code.startsWith("61") || req.hs_code.startsWith("62");
      const reason =
        reqCode === "RODTEPY" && isApparel
          ? `Chapter 61–63 apparel is covered by RoSCTL and legally ineligible for RoDTEP (${reqCode}) under FTP 2023 / CBIC advisories.`
          : `Forced scheme ${reqCode} is not active or eligible for HS ${req.hs_code} on ${shipmentDate}.`;
      return {
        result: {
          shipment_id: shipmentId,
          total_benefit_inr: 0,
          optimal_bundle: [],
          excluded_schemes: [],
          solver_status: "INFEASIBLE",
          rule_snapshot_id: RULE_DATASET_VERSION,
        },
        rawUncappedTotalInr: 0,
        capReductionInr: 0,
        infeasibilityReason: reason,
        schemeDetails: candidates.map((c) => ({
          code: c.rule.code,
          scheme: c.rule.scheme,
          rawUncappedInr: Math.round(c.rawPaise / 100),
          cappedPotentialInr: Math.round(c.cappedPaise / 100),
          capApplied: c.capApplied,
          capPerUnitInr: c.rule.cap_inr_per_unit,
        })),
      };
    }
  }

  // Exact bitmask search over active rules (<= 8 rules) mirroring OR-Tools CP-SAT constraints
  const n = candidates.length;
  let bestMask = -1;
  let bestPaise = -1;

  for (let mask = 0; mask < 1 << n; mask++) {
    let valid = true;
    const selectedCodes = new Set<string>();

    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) {
        selectedCodes.add(candidates[i].rule.code);
      }
    }

    // Advance Authorisation gate (matches benefit_iq.py lines 86-90)
    if (activeCodes.has("610901D")) {
      if (useAA && !selectedCodes.has("610901D")) valid = false;
      if (!useAA && !forced.includes("610901D") && selectedCodes.has("610901D")) {
        valid = false;
      }
    }

    // Forced schemes must all be selected
    for (const reqCode of forced) {
      if (!selectedCodes.has(reqCode)) valid = false;
    }

    // Mutual exclusions from rules_seed.yaml
    if (valid) {
      for (let i = 0; i < n; i++) {
        if ((mask & (1 << i)) === 0) continue;
        const excl = candidates[i].rawRule?.mutually_exclusive_with ?? [];
        for (const exCode of excl) {
          if (selectedCodes.has(exCode)) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }
    }

    if (!valid) continue;

    let sumPaise = 0;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) {
        sumPaise += candidates[i].cappedPaise;
      }
    }

    if (sumPaise > bestPaise) {
      bestPaise = sumPaise;
      bestMask = mask;
    }
  }

  if (bestMask === -1) {
    return {
      result: {
        shipment_id: shipmentId,
        total_benefit_inr: 0,
        optimal_bundle: [],
        excluded_schemes: [],
        solver_status: "INFEASIBLE",
        rule_snapshot_id: filtered.rule_snapshot_id,
      },
      rawUncappedTotalInr: 0,
      capReductionInr: 0,
      infeasibilityReason:
        "Selected forced schemes violate statutory mutual-exclusion constraints (e.g., Special AA 610901D cannot combine with RoSCTL 610901 or AIR Drawback 610901B).",
      schemeDetails: candidates.map((c) => ({
        code: c.rule.code,
        scheme: c.rule.scheme,
        rawUncappedInr: Math.round(c.rawPaise / 100),
        cappedPotentialInr: Math.round(c.cappedPaise / 100),
        capApplied: c.capApplied,
        capPerUnitInr: c.rule.cap_inr_per_unit,
      })),
    };
  }

  const optimal_bundle: SchemeAllocation[] = [];
  const excluded_schemes: SchemeAllocation[] = [];
  let totalPaise = 0;
  let rawUncappedPaise = 0;

  candidates.forEach((c, idx) => {
    const selected = (bestMask & (1 << idx)) !== 0;
    const amtInr = Math.round(c.cappedPaise) / 100;
    const capTotalInr =
      c.rule.cap_inr_per_unit !== null
        ? Math.round(qty * c.rule.cap_inr_per_unit * 100) / 100
        : null;

    const alloc: SchemeAllocation = {
      scheme: c.rule.scheme,
      code: c.rule.code,
      eligible: selected,
      amount_inr: selected ? amtInr : 0,
      rate_pct: c.rule.rate_pct,
      cap_inr: capTotalInr,
      reason: selected
        ? c.capApplied
          ? "Selected by CP-SAT optimizer (per-unit cap bound)"
          : "Selected by CP-SAT optimizer"
        : useAA && c.rule.code !== "610901D"
        ? "Excluded under Advance Authorisation constraint"
        : "Excluded by mutual exclusion or lower yield",
      citation: c.citation,
    };

    if (selected) {
      optimal_bundle.push(alloc);
      totalPaise += c.cappedPaise;
      rawUncappedPaise += c.rawPaise;
    } else {
      excluded_schemes.push(alloc);
    }
  });

  const totalInr = Math.round(totalPaise) / 100;
  const rawUncappedTotalInr = Math.round(rawUncappedPaise) / 100;

  return {
    result: {
      shipment_id: shipmentId,
      total_benefit_inr: totalInr,
      optimal_bundle,
      excluded_schemes,
      solver_status: "OPTIMAL",
      rule_snapshot_id: filtered.rule_snapshot_id,
    },
    rawUncappedTotalInr,
    capReductionInr: Math.max(0, Math.round((rawUncappedTotalInr - totalInr) * 100) / 100),
    infeasibilityReason: null,
    schemeDetails: candidates.map((c) => ({
      code: c.rule.code,
      scheme: c.rule.scheme,
      rawUncappedInr: Math.round(c.rawPaise) / 100,
      cappedPotentialInr: Math.round(c.cappedPaise) / 100,
      capApplied: c.capApplied,
      capPerUnitInr: c.rule.cap_inr_per_unit,
    })),
  };
}
