"use client";

import React from "react";
import { AlertTriangle, Lock, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SAMPLE_CLOSED_ASSESSMENTS } from "@/lib/rulepulse-mock";
import { formatInr } from "@/lib/utils";
import type { RuleSimulateResponse } from "@/types/pramaan";

interface ImpactAlertProps {
  alerts: RuleSimulateResponse[];
}

export function ImpactAlert({ alerts }: ImpactAlertProps) {
  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Left: Impacted Open Shipments & Alert History */}
      <Card className="xl:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" strokeWidth={1.5} />
              <CardTitle>Affected Open Shipments</CardTitle>
            </div>
            <Badge variant="outline" className="font-mono">
              {alerts.length} Update(s)
            </Badge>
          </div>
          <CardDescription>
            Shows unapproved shipments matching the HS prefix and how their
            estimated payout changes under the new rate.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {alerts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-[#020408] p-6 text-center text-xs text-slate-400">
              No circular simulations run yet. Click{" "}
              <strong className="text-slate-200">Preview Rule Impact</strong>{" "}
              above to check open shipments.
            </div>
          ) : (
            alerts.map((alert) => {
              const isDrop = alert.new_rate_pct < alert.old_rate_pct;
              return (
                <div
                  key={alert.alert_id}
                  className="space-y-3 rounded-lg border border-border bg-[#020408] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={isDrop ? "amber" : "emerald"}
                        className="font-mono"
                      >
                        {alert.alert_id}
                      </Badge>
                      <span className="text-sm font-medium text-[#F8FAFC]">
                        {alert.notification_no}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {alert.old_rate_pct}% → {alert.new_rate_pct}%
                    </span>
                  </div>

                  {alert.affected_open_shipments.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-border bg-[#050912]">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="border-b border-border bg-[#091020] text-slate-400">
                          <tr>
                            <th className="px-3 py-2 font-mono font-medium">
                              Shipment ID
                            </th>
                            <th className="px-3 py-2 font-mono font-medium">
                              HS Code
                            </th>
                            <th className="px-3 py-2 font-mono font-medium">
                              Qty
                            </th>
                            <th className="px-3 py-2 font-mono font-medium">
                              Rupee Delta
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {alert.affected_open_shipments.map((shp) => (
                            <tr key={shp.shipment_id}>
                              <td className="px-3 py-2 font-mono font-medium text-[#F8FAFC]">
                                {shp.shipment_id}
                              </td>
                              <td className="px-3 py-2 font-mono text-[#60A5FA] tabular-nums">
                                {shp.hs_code}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300 tabular-nums">
                                {shp.quantity.toLocaleString("en-IN")}
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold tabular-nums">
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    shp.delta_inr < 0
                                      ? "text-red-300"
                                      : "text-teal-300"
                                  }`}
                                >
                                  {shp.delta_inr < 0 ? (
                                    <TrendingDown className="h-3.5 w-3.5" />
                                  ) : (
                                    <TrendingUp className="h-3.5 w-3.5" />
                                  )}
                                  {shp.delta_inr >= 0 ? "+" : ""}
                                  {formatInr(shp.delta_inr)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      0 open shipments matched this HS prefix.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Right: Historical Snapshot Protection */}
      <Card className="border-teal-500/25 xl:col-span-5">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
              <CardTitle>Protected Approved Filings</CardTitle>
            </div>
            <Badge variant="emerald" className="font-mono">
              <ShieldCheck className="h-3 w-3" strokeWidth={1.5} />
              Locked
            </Badge>
          </div>
          <CardDescription>
            Already-approved shipments stay locked to the rule version active at
            the time of sign-off for audit integrity.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {SAMPLE_CLOSED_ASSESSMENTS.map((item) => (
            <div
              key={item.assessment_id}
              className="rounded-lg border border-border bg-[#020408] p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-medium text-[#F8FAFC]">
                  {item.shipment_id}
                </span>
                <Badge variant="outline" className="font-mono">
                  Pinned: {item.pinned_rule_version}
                </Badge>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                HS {item.hs_code} · FOB {formatInr(item.fob_value_inr)}
              </p>
              <p className="mt-1 text-xs text-teal-300">
                Approved by {item.approved_by} · Historical snapshot immutable
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
