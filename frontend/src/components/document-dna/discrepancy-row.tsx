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
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 bg-[#020408] ${
        isHigh
          ? "border-red-500/30"
          : "border-amber-500/30"
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isHigh ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={isHigh ? "red" : "amber"}
              className="font-mono"
            >
              {finding.severity}
            </Badge>
            <code className="font-mono text-xs font-medium text-[#F8FAFC]">
              {finding.check}
            </code>
          </div>
          <p className="mt-1 text-xs text-slate-300">{finding.message}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 font-mono text-xs tabular-nums">
        <span className="rounded-md border border-border bg-[#050912] px-2.5 py-1 text-slate-300">
          INV: {String(finding.invoice_val)}
        </span>
        <span className="rounded-md border border-border bg-[#050912] px-2.5 py-1 text-slate-300">
          PKL: {String(finding.packing_list_val)}
        </span>
      </div>
    </div>
  );
}
