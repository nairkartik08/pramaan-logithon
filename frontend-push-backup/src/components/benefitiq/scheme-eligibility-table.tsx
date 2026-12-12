"use client";

import React from "react";
import { FileSpreadsheet } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatInr } from "@/lib/utils";
import type { BenefitIQResult } from "@/types/pramaan";

interface SchemeEligibilityTableProps {
  result: BenefitIQResult;
}

export function SchemeEligibilityTable({ result }: SchemeEligibilityTableProps) {
  const rows = [...result.optimal_bundle, ...result.excluded_schemes];

  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-teal-400" />
            <CardTitle>Scheme Eligibility &amp; Per-Unit Cap Breakdown</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            {rows.length} Rule(s) Evaluated
          </Badge>
        </div>
        <CardDescription>
          FR-4.1: Selected schemes maximize legal rupee yield subject to
          statutory per-unit caps and mutual exclusions.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-[#03060E]/60 p-6 text-center text-xs text-slate-400">
            {result.solver_status === "INFEASIBLE"
              ? "Model is INFEASIBLE — no compliant scheme stack returned."
              : "No active incentive schemes apply for this HS code and shipment date."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-[#03060E]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-[#060B16] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Scheme / Code
                  </th>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Rate
                  </th>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Cap Limit
                  </th>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Legal Payout
                  </th>
                  <th className="px-4 py-3 font-mono uppercase tracking-wider">
                    Reason &amp; Citation
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr
                    key={`${row.scheme}-${row.code}`}
                    className="hover:bg-slate-900/45"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-white">
                        {row.scheme}
                      </div>
                      <div className="font-mono text-[11px] text-blue-300">
                        {row.code}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      {row.eligible ? (
                        <Badge variant="emerald" className="font-mono text-[10px]">
                          Eligible
                        </Badge>
                      ) : (
                        <Badge variant="amber" className="font-mono text-[10px]">
                          Not eligible
                        </Badge>
                      )}
                    </td>

                    <td className="px-4 py-3 align-top font-mono text-slate-200">
                      {row.rate_pct}%
                    </td>

                    <td className="px-4 py-3 align-top font-mono text-slate-300">
                      {row.cap_inr !== null ? formatInr(row.cap_inr) : "Uncapped"}
                    </td>

                    <td className="px-4 py-3 align-top font-mono font-bold text-white">
                      {formatInr(row.amount_inr)}
                    </td>

                    <td className="px-4 py-3 align-top">
                      <p className="text-slate-200">{row.reason}</p>
                      {row.citation && (
                        <p className="mt-1 font-mono text-[10px] text-slate-400">
                          {row.citation.notification_no} · Valid{" "}
                          {row.citation.valid_from} →{" "}
                          {row.citation.valid_to ?? "Open"}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
