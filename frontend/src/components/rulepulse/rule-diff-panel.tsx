"use client";

import React from "react";
import { ArrowRight, BellRing, GitCommitHorizontal, Play } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  RULEPULSE_PRESETS,
  type ExtendedRuleSimulateResult,
} from "@/lib/rulepulse-mock";
import type { RuleSimulateRequest } from "@/types/pramaan";

interface RuleDiffPanelProps {
  form: RuleSimulateRequest;
  onFormChange: (next: RuleSimulateRequest) => void;
  onSimulate: () => void;
  latestDiff: ExtendedRuleSimulateResult | null;
}

export function RuleDiffPanel({
  form,
  onFormChange,
  onSimulate,
  latestDiff,
}: RuleDiffPanelProps) {
  return (
    <div className="space-y-6">
      <Card className="border-slate-700/70">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Circular Notification Simulator</CardTitle>
            </div>
            <Badge variant="orange" className="font-mono text-[10px]">
              FR-6.1 · UI Mock Mode
            </Badge>
          </div>
          <CardDescription>
            Ingest or simulate a DGFT / CBIC circular update to diff against the
            active rule version, add a SUPERSEDES edge, and compute open
            shipment deltas.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5 lg:col-span-2">
              <label
                htmlFor="rp-notif"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                Notification Number
              </label>
              <input
                id="rp-notif"
                type="text"
                value={form.notification_no}
                onChange={(e) =>
                  onFormChange({ ...form, notification_no: e.target.value })
                }
                className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rp-prefix"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                Target HS Prefix
              </label>
              <select
                id="rp-prefix"
                value={form.target_hs_prefix}
                onChange={(e) =>
                  onFormChange({ ...form, target_hs_prefix: e.target.value })
                }
                className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              >
                <option value="6109">6109* (Knit T-Shirts)</option>
                <option value="6205">6205* (Woven Shirts)</option>
                <option value="8419">8419* (Gas Water Heaters)</option>
                <option value="0804">0804* (Mangoes)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rp-rate"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                New Rate (%)
              </label>
              <input
                id="rp-rate"
                type="number"
                step={0.1}
                min={0}
                value={form.new_rate_pct}
                onChange={(e) =>
                  onFormChange({
                    ...form,
                    new_rate_pct: Number(e.target.value) || 0,
                  })
                }
                className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rp-date"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                Effective Date
              </label>
              <input
                id="rp-date"
                type="date"
                value={form.effective_date}
                onChange={(e) =>
                  onFormChange({ ...form, effective_date: e.target.value })
                }
                className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {RULEPULSE_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onFormChange({ ...preset.request })}
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            <Button
              type="button"
              variant="cobalt"
              size="lg"
              disabled={!form.notification_no.trim()}
              onClick={onSimulate}
            >
              <Play className="h-4 w-4" />
              <span>Simulate Circular Diff</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Old vs. New Rule Version Diff */}
      {latestDiff && (
        <Card className="border-blue-500/35 bg-[#060E1E]">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCommitHorizontal className="h-4 w-4 text-blue-400" />
                <CardTitle>Rule Version Diff &amp; SUPERSEDES Edge</CardTitle>
              </div>
              <Badge variant="blue" className="font-mono text-[11px]">
                {latestDiff.notification_no}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="grid gap-4 sm:grid-cols-3 items-center">
            <div className="rounded-xl border border-border bg-[#03060E] p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Prior Active Rule
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-300">
                {latestDiff.supersedes}
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-200">
                {latestDiff.old_rate_pct}%
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                Cap:{" "}
                {latestDiff.old_cap_inr_per_unit !== null
                  ? `₹${latestDiff.old_cap_inr_per_unit}/unit`
                  : "Uncapped"}
              </p>
            </div>

            <div className="flex flex-col items-center justify-center gap-1.5 text-center">
              <Badge variant="orange" className="font-mono text-[10px]">
                SUPERSEDES
              </Badge>
              <ArrowRight className="h-5 w-5 text-[#FF6B1A]" />
              <span className="font-mono text-[11px] text-slate-400">
                Effective {latestDiff.effective_date}
              </span>
            </div>

            <div className="rounded-xl border border-[#1864FF]/50 bg-[#03060E] p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-blue-300">
                New Rule Version
              </p>
              <p className="mt-1 truncate font-mono text-xs font-semibold text-white">
                {latestDiff.new_rule_id}
              </p>
              <p
                className={`mt-2 font-mono text-2xl font-bold ${
                  latestDiff.new_rate_pct < latestDiff.old_rate_pct
                    ? "text-amber-300"
                    : "text-teal-300"
                }`}
              >
                {latestDiff.new_rate_pct}%
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                Cap:{" "}
                {latestDiff.new_cap_inr_per_unit !== null
                  ? `₹${latestDiff.new_cap_inr_per_unit}/unit`
                  : "Uncapped"}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
