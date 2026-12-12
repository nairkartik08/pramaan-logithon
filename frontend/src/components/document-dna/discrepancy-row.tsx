"use client";

import React, { useState } from "react";
import { AlertCircle, AlertTriangle, ChevronDown, ChevronUp, FileSearch } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { DocDnaFinding, DocumentFieldEvidence } from "@/types/pramaan";

interface DiscrepancyRowProps {
  finding: DocDnaFinding;
}

function EvidenceBlock({
  label,
  ev,
}: {
  label: string;
  ev?: DocumentFieldEvidence | null;
}) {
  if (!ev) return null;
  return (
    <div className="rounded-md border border-border bg-[#050912] p-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono font-semibold text-[#60A5FA]">{label}</span>
        <span className="font-mono text-[10px] text-slate-400">
          {ev.extraction_method}
          {ev.page_number ? ` · Page ${ev.page_number}` : ""}
          {ev.ocr_confidence !== null && ev.ocr_confidence !== undefined
            ? ` · OCR ${(ev.ocr_confidence * 100).toFixed(0)}%`
            : ""}
          {` · ${ev.extraction_status}`}
        </span>
      </div>
      <div className="mt-1.5 grid gap-1 text-slate-300">
        {ev.raw_value !== null && ev.raw_value !== undefined && (
          <p className="font-mono">
            <span className="text-slate-500">Raw:</span> {ev.raw_value}
          </p>
        )}
        {ev.normalized_value !== null && ev.normalized_value !== undefined && (
          <p className="font-mono">
            <span className="text-slate-500">Normalized:</span>{" "}
            {String(ev.normalized_value)}
          </p>
        )}
        {ev.source_text && (
          <p className="truncate font-mono text-slate-400" title={ev.source_text}>
            <span className="text-slate-500">Source:</span> {ev.source_text}
          </p>
        )}
      </div>
    </div>
  );
}

export function DiscrepancyRow({ finding }: DiscrepancyRowProps) {
  const [showEvidence, setShowEvidence] = useState(false);
  const isHigh =
    finding.severity === "HIGH" ||
    finding.rule_severity === "CRITICAL" ||
    finding.rule_severity === "HIGH";
  const hasEvidence = Boolean(finding.invoice_evidence || finding.packing_list_evidence);

  return (
    <div
      className={`space-y-2.5 rounded-lg border bg-[#020408] p-3.5 ${
        isHigh ? "border-red-500/30" : "border-amber-500/30"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {isHigh ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isHigh ? "red" : "amber"} className="font-mono">
                {finding.rule_severity ?? finding.severity}
              </Badge>
              {finding.status && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {finding.status}
                </Badge>
              )}
              <code className="font-mono text-xs font-medium text-[#F8FAFC]">
                {finding.rule_id ? `${finding.rule_id} · ` : ""}
                {finding.rule_name ?? finding.check}
              </code>
            </div>
            <p className="mt-1 text-xs text-slate-200">{finding.message}</p>
            {finding.suggested_action && finding.suggested_action !== "None" && (
              <p className="mt-1 text-[11px] text-slate-400">
                Action: {finding.suggested_action}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <span className="rounded-md border border-border bg-[#050912] px-2.5 py-1 text-slate-300">
            INV: {String(finding.invoice_val ?? "N/A")}
          </span>
          <span className="rounded-md border border-border bg-[#050912] px-2.5 py-1 text-slate-300">
            PKL: {String(finding.packing_list_val ?? "N/A")}
          </span>
          {finding.shipment_twin_val !== null &&
            finding.shipment_twin_val !== undefined && (
              <span className="rounded-md border border-border bg-[#050912] px-2.5 py-1 text-slate-300">
                TWIN: {String(finding.shipment_twin_val)}
              </span>
            )}
          {hasEvidence && (
            <button
              type="button"
              onClick={() => setShowEvidence((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-[#091020] px-2 py-1 text-[11px] text-[#60A5FA] hover:border-blue-400/50"
            >
              <FileSearch className="h-3 w-3" />
              <span>Evidence</span>
              {showEvidence ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      </div>

      {showEvidence && hasEvidence && (
        <div className="grid gap-2 border-t border-border pt-2.5 sm:grid-cols-2">
          <EvidenceBlock
            label="Commercial Invoice Evidence"
            ev={finding.invoice_evidence}
          />
          <EvidenceBlock
            label="Packing List Evidence"
            ev={finding.packing_list_evidence}
          />
        </div>
      )}
    </div>
  );
}
