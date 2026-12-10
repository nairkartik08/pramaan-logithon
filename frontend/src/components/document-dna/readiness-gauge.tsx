"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Wand2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ExtendedDocCheckResult } from "@/lib/doc-dna-mock";

interface ReadinessGaugeProps {
  result: ExtendedDocCheckResult;
  reconciled: boolean;
  onApplyFixes: () => void;
  onResetDraft: () => void;
}

export function ReadinessGauge({
  result,
  reconciled,
  onApplyFixes,
  onResetDraft,
}: ReadinessGaugeProps) {
  const isReady = result.status === "READY FOR APPROVAL";
  const pct = Math.min(100, Math.max(0, result.readiness_score));

  return (
    <Card
      className={
        isReady
          ? "border-teal-500/40 bg-[#061318]"
          : "border-amber-500/40 bg-[#140F06]"
      }
    >
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Deterministic Export Readiness Score</CardTitle>
            <Badge
              variant={isReady ? "emerald" : "amber"}
              className="font-mono uppercase"
            >
              {isReady ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {result.status}
            </Badge>
          </div>
          <CardDescription>
            FR-5.2: 35% Compliance + 25% Documents + 25% Consistency + 15%
            Claims (with critical-mismatch override).
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!result.passed && (
            <Button type="button" variant="cobalt" onClick={onApplyFixes}>
              <Wand2 className="h-4 w-4" />
              <span>Apply One-Click Fixes</span>
            </Button>
          )}
          {reconciled && (
            <Button type="button" variant="outline" onClick={onResetDraft}>
              Revert to Original Upload
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-mono text-4xl font-bold text-white">
              {pct}
            </span>
            <span className="ml-1.5 font-mono text-sm text-slate-400">
              / 100
            </span>
          </div>
          <div className="flex flex-wrap gap-2 font-mono text-xs">
            <Badge variant="red">
              {result.high_severity_count} HIGH Severity
            </Badge>
            <Badge variant="amber">
              {result.med_severity_count} MED Severity
            </Badge>
            <Badge variant="outline">{result.checks_run} Checks Run</Badge>
          </div>
        </div>

        {/* Visual Readiness Bar */}
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isReady ? "bg-teal-400" : "bg-[#FF6B1A]"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* 35 / 25 / 25 / 15 Sub-Scores */}
        <div className="grid gap-3 pt-1 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-[#03060E]/85 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Compliance (35%)
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-white">
              {result.subScores.compliance} / 100
            </p>
          </div>
          <div className="rounded-xl border border-border bg-[#03060E]/85 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Documents (25%)
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-white">
              {result.subScores.documents} / 100
            </p>
          </div>
          <div className="rounded-xl border border-border bg-[#03060E]/85 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Consistency (25%)
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-white">
              {result.subScores.consistency} / 100
            </p>
          </div>
          <div className="rounded-xl border border-border bg-[#03060E]/85 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Claims (15%)
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-white">
              {result.subScores.claims} / 100
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
