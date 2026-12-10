"use client";

import React from "react";
import { ArrowRight, FileCheck2, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { DocReconcileResponse, DocumentPayload } from "@/types/pramaan";

interface ReconciliationPreviewProps {
  reconciliation: DocReconcileResponse | null;
  originalPackingList: DocumentPayload;
}

export function ReconciliationPreview({
  reconciliation,
  originalPackingList,
}: ReconciliationPreviewProps) {
  if (!reconciliation) return null;

  return (
    <Card className="border-teal-500/30">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
            <CardTitle>Safe Draft Corrections</CardTitle>
          </div>
          <Badge variant="emerald" className="font-mono">
            <ShieldCheck className="h-3 w-3" strokeWidth={1.5} />
            Originals Preserved
          </Badge>
        </div>
        <CardDescription>
          Your original uploaded documents remain untouched; suggested fixes are
          applied to a reviewable draft copy.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-[#020408] p-4">
          <div>
            <p className="font-mono text-xs text-slate-500">
              Before Fixes
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-amber-300 tabular-nums">
              {reconciliation.before.readiness_score} ({reconciliation.before.status})
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-teal-400" strokeWidth={1.5} />
          <div>
            <p className="font-mono text-xs text-slate-500">
              After Draft Fixes
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-teal-300 tabular-nums">
              {reconciliation.after.readiness_score} ({reconciliation.after.status})
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-lg border border-border bg-[#020408] p-3.5">
            <p className="font-mono text-xs text-slate-400">
              Original Packing List (Preserved)
            </p>
            <p className="mt-1 font-mono text-slate-300 tabular-nums">
              Qty: {String(originalPackingList.quantity)} · Weight:{" "}
              {String(originalPackingList.net_weight_kg)} kg
            </p>
          </div>

          <div className="rounded-lg border border-teal-500/25 bg-[#020408] p-3.5">
            <p className="font-mono text-xs text-teal-300">
              Reconciled Draft Packing List
            </p>
            <p className="mt-1 font-mono text-[#F8FAFC] tabular-nums">
              Qty: {String(reconciliation.draft_packing_list.quantity)} · Weight:{" "}
              {String(reconciliation.draft_packing_list.net_weight_kg)} kg
            </p>
          </div>
        </div>

        {Boolean(reconciliation.draft_invoice.origin_declaration) && (
          <div className="rounded-lg border border-amber-500/25 bg-[#091020] p-3.5 text-xs text-amber-100">
            <p className="font-mono text-xs text-amber-300">
              Generated Origin Declaration Draft
            </p>
            <p className="mt-1 font-mono">
              {String(reconciliation.draft_invoice.origin_declaration)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
