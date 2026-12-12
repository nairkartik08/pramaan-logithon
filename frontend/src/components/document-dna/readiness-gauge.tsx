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
  const isReady =
    result.review_status === "DOCUMENT_CONSISTENCY_PASSED" ||
    (!result.review_status && result.status === "READY FOR APPROVAL");
  const pct = Math.min(100, Math.max(0, result.readiness_score));
  const displayStatus = result.review_status ?? result.status;
  const counts = result.summary_counts;

  return (
    <Card className={isReady ? "border-teal-500/30" : "border-amber-500/30"}>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Document Readiness &amp; Consistency</CardTitle>
            <Badge
              variant={isReady ? "emerald" : "amber"}
              className="font-mono"
            >
              {isReady ? (
                <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
              ) : (
                <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
              )}
              {displayStatus}
            </Badge>
          </div>
          <CardDescription>
            Independent Commercial Invoice, Packing List, and Shipment Digital Twin verification. Document consistency is distinct from final approval.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!result.passed && (
            <Button type="button" variant="cobalt" onClick={onApplyFixes}>
              <Wand2 className="h-4 w-4" strokeWidth={1.5} />
              <span>Preview Safe Draft Fixes</span>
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
            <span className="font-mono text-4xl font-semibold text-[#F8FAFC] tabular-nums">
              {pct}
            </span>
            <span className="ml-1.5 font-mono text-sm text-slate-400">
              / 100
            </span>
          </div>
          <div className="flex flex-wrap gap-2 font-mono text-xs">
            <Badge variant="red">
              {result.high_severity_count} CRITICAL / HIGH
            </Badge>
            <Badge variant="amber">
              {result.med_severity_count} MEDIUM
            </Badge>
            {counts && (
              <>
                <Badge variant="emerald">{counts.matched} MATCH</Badge>
                {counts.sanity_fail > 0 && (
                  <Badge variant="red">{counts.sanity_fail} SANITY FAIL</Badge>
                )}
                {counts.missing_required > 0 && (
                  <Badge variant="amber">{counts.missing_required} MISSING</Badge>
                )}
              </>
            )}
            <Badge variant="outline">{result.checks_run} Rules Run</Badge>
          </div>
        </div>

        {/* Visual Readiness Bar */}
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#091020]">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              isReady ? "bg-[#14B8A6]" : "bg-[#FF6B1A]"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* 35 / 25 / 25 / 15 Sub-Scores */}
        <div className="grid gap-3 pt-1 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-400">Compliance (35%)</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
              {result.subScores.compliance} / 100
            </p>
          </div>
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-400">Documents (25%)</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
              {result.subScores.documents} / 100
            </p>
          </div>
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-400">Consistency (25%)</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
              {result.subScores.consistency} / 100
            </p>
          </div>
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-400">Claims (15%)</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
              {result.subScores.claims} / 100
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
