"use client";

import React from "react";
import { CheckCircle2, FileDiff } from "lucide-react";

import { DiscrepancyRow } from "@/components/document-dna/discrepancy-row";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ExtendedDocCheckResult } from "@/lib/doc-dna-mock";
import type { DocumentPayload } from "@/types/pramaan";

interface DocumentComparisonTableProps {
  invoice: DocumentPayload;
  packingList: DocumentPayload;
  checkResult: ExtendedDocCheckResult;
  isDraft: boolean;
  onUpdateInvoice: (patch: Partial<DocumentPayload>) => void;
  onUpdatePackingList: (patch: Partial<DocumentPayload>) => void;
}

export function DocumentComparisonTable({
  invoice,
  packingList,
  checkResult,
  isDraft,
  onUpdateInvoice,
  onUpdatePackingList,
}: DocumentComparisonTableProps) {
  const findingByCheck = new Map(
    checkResult.findings.map((f) => [f.check, f])
  );

  const statusBadge = (checkKey: string) => {
    const f = findingByCheck.get(checkKey);
    if (!f) {
      return (
        <Badge variant="emerald" className="font-mono text-[10px]">
          <CheckCircle2 className="h-3 w-3" />
          MATCH
        </Badge>
      );
    }
    return (
      <Badge
        variant={f.severity === "HIGH" ? "red" : "amber"}
        className="font-mono text-[10px]"
      >
        {f.severity}
      </Badge>
    );
  };

  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileDiff className="h-4 w-4 text-blue-400" />
            <CardTitle>8 Deterministic Pairwise Cross-Checks</CardTitle>
          </div>
          <Badge variant={isDraft ? "emerald" : "outline"} className="font-mono text-[11px]">
            {isDraft ? "Inspecting Reconciled Draft" : "Inspecting Uploaded Baseline"}
          </Badge>
        </div>
        <CardDescription>
          FR-5.1: Edit any field below or click Apply One-Click Fixes to test
          zero-tolerance quantity, weight, Incoterm, and origin checks.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="overflow-x-auto rounded-xl border border-border bg-[#03060E]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-border bg-[#060B16] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-mono uppercase tracking-wider">
                  Check Field
                </th>
                <th className="px-4 py-3 font-mono uppercase tracking-wider">
                  Commercial Invoice
                </th>
                <th className="px-4 py-3 font-mono uppercase tracking-wider">
                  Packing List {isDraft ? "(Draft)" : ""}
                </th>
                <th className="px-4 py-3 font-mono uppercase tracking-wider">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  1. Exporter Legal Name
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(invoice.exporter_name ?? "")}
                    onChange={(e) =>
                      onUpdateInvoice({ exporter_name: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(packingList.exporter_name ?? "")}
                    onChange={(e) =>
                      onUpdatePackingList({ exporter_name: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  {statusBadge("exporter_legal_name")}
                </td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  2. 8-Digit HS Code
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(invoice.hs_code ?? "")}
                    onChange={(e) =>
                      onUpdateInvoice({ hs_code: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(packingList.hs_code ?? "")}
                    onChange={(e) =>
                      onUpdatePackingList({ hs_code: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">{statusBadge("hs_code")}</td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  3. Quantity (0 Tolerance)
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={Number(invoice.quantity ?? 0)}
                    onChange={(e) =>
                      onUpdateInvoice({ quantity: Number(e.target.value) || 0 })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={Number(packingList.quantity ?? 0)}
                    onChange={(e) =>
                      onUpdatePackingList({
                        quantity: Number(e.target.value) || 0,
                      })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">{statusBadge("quantity")}</td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  4. UQC
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(invoice.uqc ?? "PCS")}
                    onChange={(e) => onUpdateInvoice({ uqc: e.target.value })}
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="text"
                    value={String(packingList.uqc ?? "PCS")}
                    onChange={(e) =>
                      onUpdatePackingList({ uqc: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">{statusBadge("uqc")}</td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  5. Net Weight (kg)
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={Number(invoice.net_weight_kg ?? 0)}
                    onChange={(e) =>
                      onUpdateInvoice({
                        net_weight_kg: Number(e.target.value) || 0,
                      })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={Number(packingList.net_weight_kg ?? 0)}
                    onChange={(e) =>
                      onUpdatePackingList({
                        net_weight_kg: Number(e.target.value) || 0,
                      })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">{statusBadge("net_weight")}</td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  6. Incoterm / Insurance Ref
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-2">
                    <select
                      value={String(invoice.incoterm ?? "FOB")}
                      onChange={(e) =>
                        onUpdateInvoice({ incoterm: e.target.value })
                      }
                      className="h-8 rounded-lg border border-slate-700/80 bg-[#060B16] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    >
                      <option value="FOB">FOB</option>
                      <option value="CIF">CIF</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Insurance Ref (CIF)"
                      value={String(invoice.insurance_ref ?? "")}
                      onChange={(e) =>
                        onUpdateInvoice({ insurance_ref: e.target.value })
                      }
                      className="h-8 flex-1 rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
                    />
                  </div>
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-400">
                  {String(invoice.incoterm ?? "FOB")}
                </td>
                <td className="px-4 py-2.5">
                  {statusBadge("incoterm_insurance")}
                </td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  7. Currency &amp; FOB Value
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={String(invoice.currency ?? "INR")}
                      onChange={(e) =>
                        onUpdateInvoice({ currency: e.target.value })
                      }
                      className="h-8 w-16 rounded-lg border border-slate-700/80 bg-[#060B16] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                    <input
                      type="number"
                      value={Number(invoice.fob_value_inr ?? 0)}
                      onChange={(e) =>
                        onUpdateInvoice({
                          fob_value_inr: Number(e.target.value) || 0,
                        })
                      }
                      className="h-8 flex-1 rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                  </div>
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-500">N/A</td>
                <td className="px-4 py-2.5">{statusBadge("currency_value")}</td>
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  8. Origin Declaration
                </td>
                <td className="px-4 py-2.5" colSpan={2}>
                  <input
                    type="text"
                    placeholder="Missing Origin Declaration (click One-Click Fixes to draft)"
                    value={String(invoice.origin_declaration ?? "")}
                    onChange={(e) =>
                      onUpdateInvoice({ origin_declaration: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-slate-700/80 bg-[#060B16] px-2.5 text-xs text-slate-100 placeholder:text-amber-300/70 focus:border-blue-400 focus:outline-none"
                  />
                </td>
                <td className="px-4 py-2.5">
                  {statusBadge("origin_declaration")}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Severity-Ranked Discrepancy List */}
        {checkResult.findings.length > 0 ? (
          <div className="space-y-2.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Flagged Discrepancies ({checkResult.findings.length})
            </p>
            {checkResult.findings.map((finding) => (
              <DiscrepancyRow key={finding.check} finding={finding} />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/8 px-4 py-3 text-xs text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            <span>
              All 8 deterministic Document DNA checks passed with zero
              discrepancies.
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
