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
    <Card className="border-teal-500/35 bg-[#061318]">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-teal-400" />
            <CardTitle>Non-Destructive Draft Reconciliation</CardTitle>
          </div>
          <Badge variant="emerald" className="font-mono text-[10px]">
            <ShieldCheck className="h-3 w-3" />
            original_preserved: {String(reconciliation.original_preserved)}
          </Badge>
        </div>
        <CardDescription>
          Original uploaded documents remain untouched in storage; corrections
          are generated as a reviewable draft revision.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-[#03060E] p-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Before Fixes
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-300">
              {reconciliation.before.readiness_score} ({reconciliation.before.status})
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-teal-400" />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              After Draft Fixes
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-teal-300">
              {reconciliation.after.readiness_score} ({reconciliation.after.status})
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-border bg-[#03060E] p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Original Packing List (Preserved)
            </p>
            <p className="mt-1 font-mono text-slate-300">
              Qty: {String(originalPackingList.quantity)} · Weight:{" "}
              {String(originalPackingList.net_weight_kg)} kg
            </p>
          </div>

          <div className="rounded-xl border border-teal-500/30 bg-[#03060E] p-3.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
              Reconciled Draft Packing List
            </p>
            <p className="mt-1 font-mono text-white">
              Qty: {String(reconciliation.draft_packing_list.quantity)} · Weight:{" "}
              {String(reconciliation.draft_packing_list.net_weight_kg)} kg
            </p>
          </div>
        </div>

        {Boolean(reconciliation.draft_invoice.origin_declaration) && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3.5 text-xs text-amber-100">
            <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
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
