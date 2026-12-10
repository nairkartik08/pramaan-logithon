import {
  RULE_SNAPSHOT_VERSION,
  SEEDED_RULES,
  type SeededRuleEntry,
} from "@/lib/tradegraph-mock";
import type {
  BenefitIQResult,
  RuleCitation,
  SchemeAllocation,
  WhatIfRequest,
} from "@/types/pramaan";

export interface BenefitIQSchemeDetail {
  scheme: string;
  code: string;
  rawUncappedInr: number;
  cappedPotentialInr: number;
  selected: boolean;
}

export interface BenefitIQSimulationOutput {
  result: BenefitIQResult;
  rawUncappedTotalInr: number;
  capReductionInr: number;
  infeasibilityReason: string | null;
  schemeDetails: BenefitIQSchemeDetail[];
}

export const FORCIBLE_SCHEME_OPTIONS: Array<{ code: string; label: string }> = [
  { code: "610901", label: "RoSCTL (610901)" },
  { code: "610901B", label: "AIR DBK (610901B)" },
  { code: "610901D", label: "Special AA (610901D)" },
  { code: "RODTEPY", label: "RoDTEP (RODTEPY)" },
];

export const BENEFITIQ_PRESETS: Array<{
  id: string;
  label: string;
  params: Omit<WhatIfRequest, "shipment_id">;
}> = [
  {
    id: "tirupur-standard",
    label: "61091000 · Standard Stack (RoSCTL + DBK)",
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
    id: "tirupur-aa",
    label: "61091000 · Advance Authorisation",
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
    id: "tirupur-infeasible",
    label: "61091000 · Force Mutual Exclusion (INFEASIBLE)",
    params: {
      hs_code: "61091000",
      dest_country: "DE",
      fob_value_inr: 5000000,
      quantity: 5000,
      shipment_date: "2026-12-18",
      use_advance_authorisation: false,
      forced_schemes: ["610901", "610901D"],
    },
  },
  {
    id: "heater-rodtep",
    label: "84191110 · Water Heaters (RoDTEP)",
    params: {
      hs_code: "84191110",
      dest_country: "AE",
      fob_value_inr: 3200000,
      quantity: 400,
      shipment_date: "2026-12-18",
      use_advance_authorisation: false,
      forced_schemes: null,
    },
  },
  {
    id: "post-expiry",
    label: "61091000 · Post-Expiry Cliff (2027-01-05)",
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

function computePayouts(
  rule: SeededRuleEntry,
  fobInr: number,
  quantity: number
): { rawUncappedInr: number; cappedInr: number } {
  const rawUncappedInr = Number((fobInr * (rule.rate_pct / 100)).toFixed(2));
  if (rule.cap_inr_per_unit !== null) {
    const capTotal = Number((quantity * rule.cap_inr_per_unit).toFixed(2));
    return {
      rawUncappedInr,
      cappedInr: Math.min(rawUncappedInr, capTotal),
    };
  }
  return { rawUncappedInr, cappedInr: rawUncappedInr };
}

function toRuleCitation(rule: SeededRuleEntry): RuleCitation {
  return {
    rule_id: rule.rule_id,
    scheme: rule.scheme,
    notification_no: rule.notification_no,
    valid_from: rule.valid_from,
    valid_to: rule.valid_to,
    source_url: rule.source_url,
    verification_status: rule.verification_status,
  };
}

export function mockRunBenefitIQ(req: WhatIfRequest): BenefitIQSimulationOutput {
  const shipmentId = req.shipment_id ?? "WHATIF-SIM";
  const dest = (req.dest_country ?? "DE").toUpperCase();
  const shipmentDate = req.shipment_date ?? "2026-12-18";
  const quantity = Math.max(1, req.quantity ?? 1);
  const fobInr = Math.max(0, req.fob_value_inr);
  const forced = req.forced_schemes ?? [];
  const useAA = Boolean(req.use_advance_authorisation);

  const activeRules = SEEDED_RULES.filter((rule) => {
    if (!rule.hs_codes.includes(req.hs_code)) return false;
    if (!rule.destinations.includes(dest as "DE" | "AE" | "US")) return false;
    const afterStart = !rule.valid_from || shipmentDate >= rule.valid_from;
    const beforeEnd = !rule.valid_to || shipmentDate <= rule.valid_to;
    return afterStart && beforeEnd;
  });

  if (activeRules.length === 0) {
    return {
      result: {
        shipment_id: shipmentId,
        total_benefit_inr: 0,
        optimal_bundle: [],
        excluded_schemes: [],
        solver_status: forced.length > 0 ? "INFEASIBLE" : "OPTIMAL",
        rule_snapshot_id: RULE_SNAPSHOT_VERSION,
      },
      rawUncappedTotalInr: 0,
      capReductionInr: 0,
      infeasibilityReason:
        forced.length > 0
          ? `Forced scheme(s) [${forced.join(
              ", "
            )}] are not active for HS ${req.hs_code} on ${shipmentDate}.`
          : null,
      schemeDetails: [],
    };
  }

  const activeByCode = new Map(activeRules.map((r) => [r.code, r]));
  const payouts = new Map(
    activeRules.map((r) => [r.code, computePayouts(r, fobInr, quantity)])
  );

  // Check forced infeasibility: missing scheme or mutually exclusive pair forced together
  for (const code of forced) {
    if (!activeByCode.has(code)) {
      return {
        result: {
          shipment_id: shipmentId,
          total_benefit_inr: 0,
          optimal_bundle: [],
          excluded_schemes: [],
          solver_status: "INFEASIBLE",
          rule_snapshot_id: RULE_SNAPSHOT_VERSION,
        },
        rawUncappedTotalInr: 0,
        capReductionInr: 0,
        infeasibilityReason: `Forced scheme "${code}" is inactive or invalid for HS ${req.hs_code} on ${shipmentDate}.`,
        schemeDetails: activeRules.map((r) => {
          const p = payouts.get(r.code)!;
          return {
            scheme: r.scheme,
            code: r.code,
            rawUncappedInr: p.rawUncappedInr,
            cappedPotentialInr: p.cappedInr,
            selected: false,
          };
        }),
      };
    }
  }

  for (const codeA of forced) {
    const ruleA = activeByCode.get(codeA)!;
    for (const codeB of forced) {
      if (codeA !== codeB && ruleA.mutually_exclusive_with.includes(codeB)) {
        return {
          result: {
            shipment_id: shipmentId,
            total_benefit_inr: 0,
            optimal_bundle: [],
            excluded_schemes: [],
            solver_status: "INFEASIBLE",
            rule_snapshot_id: RULE_SNAPSHOT_VERSION,
          },
          rawUncappedTotalInr: 0,
          capReductionInr: 0,
          infeasibilityReason: `Statutory mutual exclusion violated: ${codeA} cannot be claimed alongside ${codeB}.`,
          schemeDetails: activeRules.map((r) => {
            const p = payouts.get(r.code)!;
            return {
              scheme: r.scheme,
              code: r.code,
              rawUncappedInr: p.rawUncappedInr,
              cappedPotentialInr: p.cappedInr,
              selected: false,
            };
          }),
        };
      }
    }
  }

  if (useAA && forced.some((c) => ["610901", "610901B"].includes(c))) {
    return {
      result: {
        shipment_id: shipmentId,
        total_benefit_inr: 0,
        optimal_bundle: [],
        excluded_schemes: [],
        solver_status: "INFEASIBLE",
        rule_snapshot_id: RULE_SNAPSHOT_VERSION,
      },
      rawUncappedTotalInr: 0,
      capReductionInr: 0,
      infeasibilityReason:
        "Advance Authorisation (610901D) cannot be combined with standard RoSCTL (610901) or AIR Drawback (610901B).",
      schemeDetails: activeRules.map((r) => {
        const p = payouts.get(r.code)!;
        return {
          scheme: r.scheme,
          code: r.code,
          rawUncappedInr: p.rawUncappedInr,
          cappedPotentialInr: p.cappedInr,
          selected: false,
        };
      }),
    };
  }

  // Exact enumeration over active subset (mirrors CP-SAT binary solver for small rule sets)
  const n = activeRules.length;
  let bestMask = 0;
  let bestTotal = -1;

  for (let mask = 0; mask < 1 << n; mask++) {
    let valid = true;
    const chosenCodes = new Set<string>();

    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) {
        chosenCodes.add(activeRules[i].code);
      }
    }

    // Advance Authorisation constraint on 610901D
    if (activeByCode.has("610901D")) {
      if (useAA && !chosenCodes.has("610901D")) valid = false;
      if (!useAA && !forced.includes("610901D") && chosenCodes.has("610901D")) {
        valid = false;
      }
    }

    // Forced schemes must be chosen
    for (const reqCode of forced) {
      if (!chosenCodes.has(reqCode)) valid = false;
    }

    // Mutual exclusions
    if (valid) {
      for (const rule of activeRules) {
        if (!chosenCodes.has(rule.code)) continue;
        for (const excl of rule.mutually_exclusive_with) {
          if (chosenCodes.has(excl)) {
            valid = false;
            break;
          }
        }
        if (!valid) break;
      }
    }

    if (!valid) continue;

    let sum = 0;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) {
        sum += payouts.get(activeRules[i].code)!.cappedInr;
      }
    }
    if (sum > bestTotal) {
      bestTotal = sum;
      bestMask = mask;
    }
  }

  const optimal_bundle: SchemeAllocation[] = [];
  const excluded_schemes: SchemeAllocation[] = [];
  const schemeDetails: BenefitIQSchemeDetail[] = [];

  let totalBenefit = 0;
  let rawUncappedSelected = 0;

  activeRules.forEach((rule, idx) => {
    const selected = (bestMask & (1 << idx)) !== 0;
    const p = payouts.get(rule.code)!;
    const capTotal =
      rule.cap_inr_per_unit !== null
        ? Number((quantity * rule.cap_inr_per_unit).toFixed(2))
        : null;

    const alloc: SchemeAllocation = {
      scheme: rule.scheme,
      code: rule.code,
      eligible: selected,
      amount_inr: selected ? p.cappedInr : 0,
      rate_pct: rule.rate_pct,
      cap_inr: capTotal,
      reason: selected
        ? "Selected by CP-SAT optimizer"
        : "Excluded by mutual exclusion or lower yield",
      citation: toRuleCitation(rule),
    };

    if (selected) {
      optimal_bundle.push(alloc);
      totalBenefit += p.cappedInr;
      rawUncappedSelected += p.rawUncappedInr;
    } else {
      excluded_schemes.push(alloc);
    }

    schemeDetails.push({
      scheme: rule.scheme,
      code: rule.code,
      rawUncappedInr: p.rawUncappedInr,
      cappedPotentialInr: p.cappedInr,
      selected,
    });
  });

  const roundedTotal = Number(totalBenefit.toFixed(2));
  const roundedUncapped = Number(rawUncappedSelected.toFixed(2));

  return {
    result: {
      shipment_id: shipmentId,
      total_benefit_inr: roundedTotal,
      optimal_bundle,
      excluded_schemes,
      solver_status: "OPTIMAL",
      rule_snapshot_id: RULE_SNAPSHOT_VERSION,
    },
    rawUncappedTotalInr: roundedUncapped,
    capReductionInr: Number(Math.max(0, roundedUncapped - roundedTotal).toFixed(2)),
    infeasibilityReason: null,
    schemeDetails,
  };
}
