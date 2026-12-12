"use client";

import React, { useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, Scale, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { BenefitIQSimulationOutput } from "@/lib/benefitiq-mock";
import { formatInr } from "@/lib/utils";

interface IncentiveBreakdownProps {
  simulation: BenefitIQSimulationOutput;
  baselineTotalInr: number | null;
  fobValueInr: number;
  revealKey?: number;
  isOfflineEstimate?: boolean;
}

export function IncentiveBreakdown({
  simulation,
  baselineTotalInr,
  fobValueInr,
  revealKey = 0,
  isOfflineEstimate = false,
}: IncentiveBreakdownProps) {
  const { result, rawUncappedTotalInr, capReductionInr, infeasibilityReason } =
    simulation;
  const [animatedTotal, setAnimatedTotal] = useState(result.total_benefit_inr);
  const [animatedRaw, setAnimatedRaw] = useState(rawUncappedTotalInr);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || revealKey === 0) {
      setAnimatedTotal(result.total_benefit_inr);
      setAnimatedRaw(rawUncappedTotalInr);
      return;
    }
    const start = performance.now();
    const duration = 750;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimatedTotal(Math.round(result.total_benefit_inr * eased));
      setAnimatedRaw(Math.round(rawUncappedTotalInr * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [result.total_benefit_inr, rawUncappedTotalInr, revealKey]);
  const isInfeasible = result.solver_status === "INFEASIBLE";
  const calcStatus = isOfflineEstimate
    ? "OFFLINE_ESTIMATE"
    : result.calculation_verification_status ?? "demo_estimate";
  const isLegallyVerified = !isInfeasible && !isOfflineEstimate && calcStatus === "verified";
  const warnings = result.verification_warnings ?? [];
  const effectivePct =
    fobValueInr > 0
      ? ((result.total_benefit_inr / fobValueInr) * 100).toFixed(2)
      : "0.00";
  const deltaVsBaseline =
    baselineTotalInr !== null ? result.total_benefit_inr - baselineTotalInr : null;

  return (
    <div className="space-y-4">
      {isInfeasible && (
        <Card className="border-red-500/35 bg-[#091020]">
          <CardContent className="flex items-start gap-3 p-5">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-400" strokeWidth={1.5} />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="red" className="font-mono">
                  Not Allowed Together
                </Badge>
                <span className="text-sm font-medium text-red-200">
                  Selected Schemes Cannot Be Combined
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {infeasibilityReason}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {warnings.length > 0 && (
        <Card className="border-amber-500/35 bg-[#091020]">
          <CardContent className="p-4 text-xs text-amber-200">
            <p className="font-mono font-semibold text-amber-300">
              Verification Notice ({calcStatus})
            </p>
            <ul className="mt-1 space-y-1 text-slate-300">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-teal-500/30">
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-teal-300">
                Maximum Eligible Payout
              </span>
              <Badge
                variant={isInfeasible || isOfflineEstimate ? "red" : isLegallyVerified ? "emerald" : "amber"}
                className="font-mono"
              >
                {isInfeasible ? "CONFLICT" : calcStatus.toUpperCase()}
              </Badge>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {formatInr(animatedTotal)}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
              {effectivePct}% effective yield of FOB
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-400">
                Uncapped Rate vs. Cap
              </span>
              <Scale className="h-4 w-4 text-slate-500" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {formatInr(animatedRaw)}
            </p>
            <p className="mt-1 font-mono text-xs text-amber-300 tabular-nums">
              {capReductionInr > 0
                ? `${formatInr(capReductionInr)} trimmed by per-unit cap`
                : "No per-unit cap reached"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-400">
                Difference vs. Shipment
              </span>
              <TrendingUp className="h-4 w-4 text-slate-500" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {deltaVsBaseline === null
                ? "—"
                : `${deltaVsBaseline >= 0 ? "+" : ""}${formatInr(
                    deltaVsBaseline
                  )}`}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
              {baselineTotalInr !== null
                ? `Current baseline: ${formatInr(baselineTotalInr)}`
                : "Confirm HS code for baseline"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-400">
                Eligible Schemes
              </span>
              <CheckCircle2 className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
              {result.optimal_bundle.length} Selected
            </p>
            <p className="mt-1 truncate font-mono text-xs text-slate-400">
              Rule version: {result.rule_snapshot_id}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
