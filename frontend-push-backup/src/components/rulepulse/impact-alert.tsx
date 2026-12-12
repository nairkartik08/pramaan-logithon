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
      <Card className="border-slate-700/70 xl:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <CardTitle>Impacted Open Shipments &amp; Rupee Deltas</CardTitle>
            </div>
            <Badge variant="outline" className="font-mono text-[11px]">
              {alerts.length} Active Alert(s)
            </Badge>
          </div>
          <CardDescription>
            Traverses open (unapproved) shipments matching the target HS prefix
            and computes exact rupee yield changes.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-[#03060E]/60 p-6 text-center text-xs text-slate-400">
              No RulePulse simulations run in this session yet. Click{" "}
              <strong className="text-slate-200">Simulate Circular Diff</strong>{" "}
              above to evaluate open-shipment impact.
            </div>
          ) : (
            alerts.map((alert) => {
              const isDrop = alert.new_rate_pct < alert.old_rate_pct;
              return (
                <div
                  key={alert.alert_id}
                  className="space-y-3 rounded-xl border border-border bg-[#03060E]/90 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={isDrop ? "amber" : "emerald"}
                        className="font-mono text-[10px]"
                      >
                        {alert.alert_id}
                      </Badge>
                      <span className="text-sm font-semibold text-white">
                        {alert.notification_no}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-300">
                      {alert.old_rate_pct}% → {alert.new_rate_pct}%
                    </span>
                  </div>

                  {alert.affected_open_shipments.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#060B16]">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="border-b border-border text-slate-400">
                          <tr>
                            <th className="px-3 py-2 font-mono uppercase">
                              Shipment ID
                            </th>
                            <th className="px-3 py-2 font-mono uppercase">
                              HS Code
                            </th>
                            <th className="px-3 py-2 font-mono uppercase">
                              Qty
                            </th>
                            <th className="px-3 py-2 font-mono uppercase">
                              Rupee Delta
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {alert.affected_open_shipments.map((shp) => (
                            <tr key={shp.shipment_id}>
                              <td className="px-3 py-2 font-mono font-semibold text-white">
                                {shp.shipment_id}
                              </td>
                              <td className="px-3 py-2 font-mono text-blue-300">
                                {shp.hs_code}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300">
                                {shp.quantity.toLocaleString("en-IN")}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold">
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
      <Card className="border-teal-500/30 bg-[#061318] xl:col-span-5">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-teal-400" />
              <CardTitle>Historical Snapshot Protection</CardTitle>
            </div>
            <Badge variant="emerald" className="font-mono text-[10px]">
              <ShieldCheck className="h-3 w-3" />
              Untouched
            </Badge>
          </div>
          <CardDescription>
            Closed / approved Export Readiness Passports remain pinned to their
            original{" "}
            <code className="font-mono text-xs text-teal-300">
              rule_snapshot_version
            </code>{" "}
            for audit reproducibility.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {SAMPLE_CLOSED_ASSESSMENTS.map((item) => (
            <div
              key={item.assessment_id}
              className="rounded-xl border border-border bg-[#03060E] p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-white">
                  {item.shipment_id}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Pinned: {item.pinned_rule_version}
                </Badge>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                HS {item.hs_code} · FOB {formatInr(item.fob_value_inr)}
              </p>
              <p className="mt-1 text-[11px] text-teal-300">
                Approved by {item.approved_by} · Historical snapshot immutable
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
