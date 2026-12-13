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
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-slate-600" strokeWidth={1.5} />
            <CardTitle>Scheme Eligibility &amp; Cap Limits</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono">
            {rows.length} Scheme(s) Checked
          </Badge>
        </div>
        <CardDescription>
          Selected schemes maximize your legal payout while respecting per-unit
          caps and scheme exclusion rules.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-white p-6 text-center text-sm text-slate-600">
            {result.solver_status === "INFEASIBLE"
              ? "The selected schemes cannot be combined under export rules."
              : "No active incentive schemes apply for this HS code and shipment date."}
          </div>
        ) : (
          <div className="w-full max-w-full overflow-x-auto rounded-lg border border-border bg-white">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-mono font-medium">
                    Scheme / Code
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Status
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Rate
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Cap Limit
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Legal Payout
                  </th>
                  <th className="px-4 py-3 font-mono font-medium">
                    Reason &amp; Citation
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr
                    key={`${row.scheme}-${row.code}`}
                    className="hover:bg-white"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-[#111827]">
                        {row.scheme}
                      </div>
                      <div className="text-sm text-blue-800">
                        {row.code}
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.eligible ? (
                          <Badge variant="emerald" className="font-mono">
                            Eligible
                          </Badge>
                        ) : (
                          <Badge variant="amber" className="font-mono">
                            Not eligible
                          </Badge>
                        )}
                        <Badge
                          variant={
                            (row.verification_status ?? row.citation?.verification_status) === "verified"
                              ? "emerald"
                              : (row.verification_status ?? row.citation?.verification_status) === "rejected"
                              ? "red"
                              : "amber"
                          }
                          className="font-mono"
                        >
                          {row.verification_status ?? row.citation?.verification_status ?? "unverified"}
                        </Badge>
                      </div>
                    </td>

                    <td className="px-4 py-3 align-top font-mono text-slate-700 tabular-nums">
                      {row.rate_pct}%
                    </td>

                    <td className="px-4 py-3 align-top font-mono text-slate-600 tabular-nums">
                      {row.cap_inr !== null ? formatInr(row.cap_inr) : "Uncapped"}
                    </td>

                    <td className="px-4 py-3 align-top font-mono font-semibold text-[#111827] tabular-nums">
                      {formatInr(row.amount_inr)}
                    </td>

                    <td className="px-4 py-3 align-top">
                      <p className="text-slate-700">{row.reason}</p>
                      {row.citation && (
                      <p className="mt-1 whitespace-normal break-words text-sm text-slate-600">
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


