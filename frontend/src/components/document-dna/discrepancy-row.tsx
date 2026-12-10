"use client";

import React from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { DocDnaFinding } from "@/types/pramaan";

interface DiscrepancyRowProps {
  finding: DocDnaFinding;
}

export function DiscrepancyRow({ finding }: DiscrepancyRowProps) {
  const isHigh = finding.severity === "HIGH";

  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 ${
        isHigh
          ? "border-red-500/35 bg-red-500/[0.06]"
          : "border-amber-500/35 bg-amber-500/[0.06]"
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isHigh ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={isHigh ? "red" : "amber"}
              className="font-mono text-[10px]"
            >
              {finding.severity}
            </Badge>
            <code className="font-mono text-xs font-semibold text-white">
              {finding.check}
            </code>
          </div>
          <p className="mt-1 text-xs text-slate-200">{finding.message}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 font-mono text-[11px]">
        <span className="rounded-lg border border-slate-700/80 bg-[#03060E] px-2.5 py-1 text-slate-300">
          INV: {String(finding.invoice_val)}
        </span>
        <span className="rounded-lg border border-slate-700/80 bg-[#03060E] px-2.5 py-1 text-slate-300">
          PKL: {String(finding.packing_list_val)}
        </span>
      </div>
    </div>
  );
}
