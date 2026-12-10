"use client";

import React from "react";
import { AlertOctagon, CheckCircle2, Scale, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { BenefitIQSimulationOutput } from "@/lib/benefitiq-mock";
import { formatInr } from "@/lib/utils";

interface IncentiveBreakdownProps {
  simulation: BenefitIQSimulationOutput;
  baselineTotalInr: number | null;
  fobValueInr: number;
}

export function IncentiveBreakdown({
  simulation,
  baselineTotalInr,
  fobValueInr,
}: IncentiveBreakdownProps) {
  const { result, rawUncappedTotalInr, capReductionInr, infeasibilityReason } =
    simulation;
  const isInfeasible = result.solver_status === "INFEASIBLE";
  const effectivePct =
    fobValueInr > 0
      ? ((result.total_benefit_inr / fobValueInr) * 100).toFixed(2)
      : "0.00";
  const deltaVsBaseline =
    baselineTotalInr !== null ? result.total_benefit_inr - baselineTotalInr : null;

  return (
    <div className="space-y-4">
      {isInfeasible && (
        <Card className="border-red-500/45 bg-red-500/10">
          <CardContent className="flex items-start gap-3 p-5">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="red" className="font-mono uppercase">
                  Solver Status: INFEASIBLE
                </Badge>
                <span className="text-sm font-semibold text-red-200">
                  Illegal / Mutually Exclusive Scheme Combination Rejected
                </span>
              </div>
              <p className="text-xs leading-relaxed text-red-200/90">
                {infeasibilityReason}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-teal-500/35 bg-[#061318]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                Optimal Legal Stack
              </span>
              <Badge
                variant={isInfeasible ? "red" : "emerald"}
                className="font-mono text-[10px]"
              >
                {result.solver_status}
              </Badge>
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {formatInr(result.total_benefit_inr)}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-300">
              {effectivePct}% effective yield of FOB
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Uncapped Headline vs. Cap
              </span>
              <Scale className="h-4 w-4 text-[#FF6B1A]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-100">
              {formatInr(rawUncappedTotalInr)}
            </p>
            <p className="mt-1 font-mono text-xs text-amber-300">
              {capReductionInr > 0
                ? `${formatInr(capReductionInr)} prevented over-claim`
                : "No per-unit cap bound"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                What-If vs. Shipment Twin
              </span>
              <TrendingUp className="h-4 w-4 text-blue-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {deltaVsBaseline === null
                ? "—"
                : `${deltaVsBaseline >= 0 ? "+" : ""}${formatInr(
                    deltaVsBaseline
                  )}`}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-400">
              {baselineTotalInr !== null
                ? `Baseline Twin: ${formatInr(baselineTotalInr)}`
                : "No confirmed Twin baseline"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Selected Schemes &amp; Snapshot
              </span>
              <CheckCircle2 className="h-4 w-4 text-teal-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-white">
              {result.optimal_bundle.length} Selected
            </p>
            <p className="mt-1 truncate font-mono text-xs text-slate-400">
              Snapshot: {result.rule_snapshot_id}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
