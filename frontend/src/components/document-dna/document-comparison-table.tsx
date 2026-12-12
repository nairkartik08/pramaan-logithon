"use client";

import React, { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, FileDiff, Layers, SlidersHorizontal } from "lucide-react";

import { DiscrepancyRow } from "@/components/document-dna/discrepancy-row";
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
import type { DocDnaRuleFinding, DocumentPayload } from "@/types/pramaan";

interface DocumentComparisonTableProps {
  invoice: DocumentPayload;
  packingList: DocumentPayload;
  checkResult: ExtendedDocCheckResult;
  isDraft: boolean;
  onUpdateInvoice: (patch: Partial<DocumentPayload>) => void;
  onUpdatePackingList: (patch: Partial<DocumentPayload>) => void;
}

function statusVariant(status: DocDnaRuleFinding["status"]) {
  if (status === "MATCH") return "emerald" as const;
  if (status === "MISMATCH" || status === "SANITY_FAIL") return "red" as const;
  if (status === "NOT_APPLICABLE" || status === "NOT_CHECKED") return "outline" as const;
  return "amber" as const;
}

function discrepancyLabel(dtype?: DocDnaRuleFinding["discrepancy_type"]): string | null {
  switch (dtype) {
    case "TYPE_A_SHIPMENT_DISCREPANCY":
      return "Type A · Shipment Field";
    case "TYPE_B_DOCUMENT_DISCREPANCY":
      return "Type B · Doc Mismatch";
    case "TYPE_C_INTERNAL_INCONSISTENCY":
      return "Type C · Doc Internal Error";
    case "TYPE_D_MISSING_REQUIRED_DOC_INFO":
      return "Type D · Missing Doc Info";
    case "TYPE_E_EXTRACTION_UNCERTAINTY":
      return "Type E · OCR Review";
    case "TYPE_F_OPTIONAL_OMISSION":
      return "Type F · Optional / N/A";
    default:
      return null;
  }
}

export function DocumentComparisonTable({
  invoice,
  packingList,
  checkResult,
  isDraft,
  onUpdateInvoice,
  onUpdatePackingList,
}: DocumentComparisonTableProps) {
  const [showEditor, setShowEditor] = useState(false);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);

  const rules = checkResult.rules ?? [];
  const lineMatches = checkResult.line_matches ?? [];
  const findingByCheck = new Map(checkResult.findings.map((f) => [f.check, f]));

  const legacyStatusBadge = (checkKey: string) => {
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
        {f.status ?? f.severity}
      </Badge>
    );
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileDiff className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>Invoice vs. Packing List vs. Shipment Twin</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowEditor((prev) => !prev)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{showEditor ? "Hide Draft Editor" : "Edit Draft Values"}</span>
            </Button>
            <Badge variant={isDraft ? "emerald" : "outline"} className="font-mono">
              {isDraft ? "Viewing Corrected Draft" : "Originals Preserved"}
            </Badge>
          </div>
        </div>
        <CardDescription>
          Independent field extraction, modular rule validation ({checkResult.checks_run} rules), and document source evidence inspection. Originals remain immutable.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Comprehensive Dynamic Modular Rule Matrix */}
        {rules.length > 0 && !showEditor && (
          <div className="overflow-x-auto rounded-lg border border-border bg-[#020408]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-[#091020] text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-mono font-medium">Rule</th>
                  <th className="px-3 py-2.5 font-mono font-medium">Commercial Invoice</th>
                  <th className="px-3 py-2.5 font-mono font-medium">Packing List</th>
                  <th className="px-3 py-2.5 font-mono font-medium">Shipment Twin</th>
                  <th className="px-3 py-2.5 font-mono font-medium">Status</th>
                  <th className="px-3 py-2.5 font-mono font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rules.map((rule) => {
                  const isOpen = expandedRuleId === rule.rule_id;
                  return (
                    <React.Fragment key={rule.rule_id}>
                      <tr className="hover:bg-[#050912]">
                        <td className="px-3 py-2.5 align-top">
                          <p className="font-medium text-slate-100">
                            <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                              {rule.rule_id}
                            </span>
                            {rule.rule_name}
                          </p>
                          <p className="text-[11px] text-slate-500">{rule.category}</p>
                        </td>
                        <td className="max-w-44 break-words px-3 py-2.5 font-mono text-[11px] text-slate-200 align-top">
                          {String(rule.invoice_val ?? "N/A")}
                        </td>
                        <td className="max-w-44 break-words px-3 py-2.5 font-mono text-[11px] text-slate-200 align-top">
                          {String(rule.packing_list_val ?? "N/A")}
                        </td>
                        <td className="max-w-36 break-words px-3 py-2.5 font-mono text-[11px] text-slate-400 align-top">
                          {rule.shipment_twin_val !== null &&
                          rule.shipment_twin_val !== undefined
                            ? String(rule.shipment_twin_val)
                            : "—"}
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <Badge
                              variant={statusVariant(rule.status)}
                              className="font-mono text-[10px]"
                            >
                              {rule.status}
                            </Badge>
                            {rule.status !== "MATCH" &&
                              rule.status !== "NOT_APPLICABLE" && (
                                <span className="font-mono text-[10px] text-slate-400">
                                  {rule.severity}
                                </span>
                              )}
                            {discrepancyLabel(rule.discrepancy_type) && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {discrepancyLabel(rule.discrepancy_type)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRuleId(isOpen ? null : rule.rule_id)
                            }
                            className="inline-flex items-center gap-1 rounded border border-border bg-[#091020] px-2 py-1 font-mono text-[10px] text-[#60A5FA] hover:border-blue-400/50"
                          >
                            <span>Inspect</span>
                            {isOpen ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#050912]">
                          <td colSpan={6} className="px-4 py-3 text-[11px] text-slate-300">
                            <div className="space-y-2">
                              <p className="text-slate-100">{rule.message}</p>
                              {rule.difference && (
                                <p className="font-mono text-amber-300">
                                  Deviation: {rule.difference}
                                </p>
                              )}
                              {rule.explanation && (
                                <p className="text-slate-400">{rule.explanation}</p>
                              )}
                              {rule.suggested_action &&
                                rule.suggested_action !== "None" && (
                                  <p className="text-teal-300">
                                    Suggested Action: {rule.suggested_action}
                                  </p>
                                )}
                              <p className="font-mono text-[10px] text-slate-500">
                                Source Rule: {rule.source_reference || rule.comparison_method}
                                {rule.affected_document
                                  ? ` · Affected: ${rule.affected_document}`
                                  : ""}
                                {rule.tolerance_applied
                                  ? ` · Tolerance: ${rule.tolerance_applied}`
                                  : ""}
                              </p>
                              {(rule.invoice_evidence || rule.packing_list_evidence) && (
                                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                                  {rule.invoice_evidence && (
                                    <div className="rounded border border-border bg-[#020408] p-2 font-mono text-[10px]">
                                      <p className="text-[#60A5FA]">
                                        Invoice Source · {rule.invoice_evidence.extraction_method}
                                        {rule.invoice_evidence.page_number
                                          ? ` (p.${rule.invoice_evidence.page_number})`
                                          : ""}
                                      </p>
                                      {rule.invoice_evidence.source_text && (
                                        <p className="mt-1 truncate text-slate-400">
                                          {rule.invoice_evidence.source_text}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                  {rule.packing_list_evidence && (
                                    <div className="rounded border border-border bg-[#020408] p-2 font-mono text-[10px]">
                                      <p className="text-[#60A5FA]">
                                        Packing List Source · {rule.packing_list_evidence.extraction_method}
                                        {rule.packing_list_evidence.page_number
                                          ? ` (p.${rule.packing_list_evidence.page_number})`
                                          : ""}
                                      </p>
                                      {rule.packing_list_evidence.source_text && (
                                        <p className="mt-1 truncate text-slate-400">
                                          {rule.packing_list_evidence.source_text}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Interactive Draft Editor (preserved for scenario testing & safe draft corrections) */}
        {(showEditor || rules.length === 0) && (
          <div className="overflow-x-auto rounded-lg border border-border bg-[#020408]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-[#091020] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-mono font-medium">Check Field</th>
                  <th className="px-4 py-3 font-mono font-medium">Commercial Invoice</th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Packing List {isDraft ? "(Draft)" : ""}
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    Exporter Legal Name
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      value={String(invoice.exporter_name ?? "")}
                      onChange={(e) => onUpdateInvoice({ exporter_name: e.target.value })}
                      className="h-8 w-full rounded-lg border border-border bg-[#050912] px-2.5 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      value={String(packingList.exporter_name ?? "")}
                      onChange={(e) => onUpdatePackingList({ exporter_name: e.target.value })}
                      className="h-8 w-full rounded-lg border border-border bg-[#050912] px-2.5 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2.5">{legacyStatusBadge("exporter_legal_name")}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    8-Digit HS Code
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      value={String(invoice.hs_code ?? "")}
                      onChange={(e) => onUpdateInvoice({ hs_code: e.target.value })}
                      className="h-8 w-full rounded-lg border border-border bg-[#050912] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      value={String(packingList.hs_code ?? "")}
                      onChange={(e) => onUpdatePackingList({ hs_code: e.target.value })}
                      className="h-8 w-full rounded-lg border border-border bg-[#050912] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2.5">{legacyStatusBadge("hs_code")}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    Quantity &amp; UQC
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <input
                        type="number"
                        value={Number(invoice.quantity ?? 0)}
                        onChange={(e) =>
                          onUpdateInvoice({ quantity: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={String(invoice.uqc ?? "")}
                        onChange={(e) => onUpdateInvoice({ uqc: e.target.value })}
                        className="h-8 w-20 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <input
                        type="number"
                        value={Number(packingList.quantity ?? 0)}
                        onChange={(e) =>
                          onUpdatePackingList({ quantity: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={String(packingList.uqc ?? "")}
                        onChange={(e) => onUpdatePackingList({ uqc: e.target.value })}
                        className="h-8 w-20 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5">{legacyStatusBadge("quantity")}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    Net &amp; Gross Weight (kg)
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <input
                        type="number"
                        placeholder="Net kg"
                        value={Number(invoice.net_weight_kg ?? 0)}
                        onChange={(e) =>
                          onUpdateInvoice({ net_weight_kg: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                      <input
                        type="number"
                        placeholder="Gross kg"
                        value={Number(invoice.gross_weight_kg ?? 0)}
                        onChange={(e) =>
                          onUpdateInvoice({ gross_weight_kg: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <input
                        type="number"
                        placeholder="Net kg"
                        value={Number(packingList.net_weight_kg ?? 0)}
                        onChange={(e) =>
                          onUpdatePackingList({ net_weight_kg: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                      <input
                        type="number"
                        placeholder="Gross kg"
                        value={Number(packingList.gross_weight_kg ?? 0)}
                        onChange={(e) =>
                          onUpdatePackingList({ gross_weight_kg: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5">{legacyStatusBadge("net_weight")}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    Incoterm &amp; Currency / Value
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <select
                        value={String(invoice.incoterm ?? "FOB")}
                        onChange={(e) => onUpdateInvoice({ incoterm: e.target.value })}
                        className="h-8 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      >
                        <option value="FOB">FOB</option>
                        <option value="CIF">CIF</option>
                        <option value="CFR">CFR</option>
                        <option value="EXW">EXW</option>
                      </select>
                      <input
                        type="text"
                        value={String(invoice.currency ?? "INR")}
                        onChange={(e) => onUpdateInvoice({ currency: e.target.value })}
                        className="h-8 w-16 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                      <input
                        type="number"
                        value={Number(invoice.fob_value_inr ?? 0)}
                        onChange={(e) =>
                          onUpdateInvoice({ fob_value_inr: Number(e.target.value) || 0 })
                        }
                        className="h-8 flex-1 rounded-lg border border-border bg-[#050912] px-2 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">
                    {String(packingList.incoterm ?? "Not stated")}
                  </td>
                  <td className="px-4 py-2.5">{legacyStatusBadge("incoterm")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Line-Item Level Matching */}
        {lineMatches.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-[#60A5FA]" />
              <p className="font-mono text-xs text-slate-400">
                Line-Item Matching ({lineMatches.length})
              </p>
            </div>
            <div className="space-y-2">
              {lineMatches.map((m, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-[#020408] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-slate-100">
                      {m.invoice_item?.description ?? m.packing_list_item?.description ?? "Item"}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      INV: HS {m.invoice_item?.hs_code ?? "—"} · Qty{" "}
                      {m.invoice_item?.quantity ?? "—"} {m.invoice_item?.uqc ?? ""} | PKL: HS{" "}
                      {m.packing_list_item?.hs_code ?? "—"} · Qty{" "}
                      {m.packing_list_item?.quantity ?? "—"} {m.packing_list_item?.uqc ?? ""}
                    </p>
                  </div>
                  <Badge
                    variant={m.match_status === "MATCHED" ? "emerald" : "red"}
                    className="font-mono text-[10px]"
                  >
                    {m.match_status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Flagged Discrepancies & Review Items */}
        {checkResult.findings.length > 0 ? (
          <div className="space-y-2.5">
            <p className="font-mono text-xs text-slate-400">
              Flagged Discrepancies &amp; Review Items ({checkResult.findings.length})
            </p>
            {checkResult.findings.map((finding, idx) => (
              <DiscrepancyRow key={`${finding.check}-${idx}`} finding={finding} />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-teal-500/25 bg-[#091020] px-4 py-3 text-xs text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            <span>
              All {checkResult.checks_run} deterministic Document DNA checks passed with zero discrepancies.
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
