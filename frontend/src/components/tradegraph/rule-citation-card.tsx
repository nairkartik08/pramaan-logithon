"use client";

import React from "react";
import {
  AlertCircle,
  BookOpenCheck,
  CalendarClock,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ActiveRuleCitation, ConflictingRulePair } from "@/types/pramaan";

interface RuleCitationCardProps {
  activeRules: ActiveRuleCitation[];
  expiredRules: ActiveRuleCitation[];
  excludedRules?: ActiveRuleCitation[];
  supersededRules?: ActiveRuleCitation[];
  conflictingPairs?: ConflictingRulePair[];
  shipmentDate: string;
  selectedRuleId: string | null;
  onSelectRule: (ruleId: string) => void;
}

export function RuleCitationCard({
  activeRules,
  expiredRules,
  excludedRules = [],
  supersededRules = [],
  conflictingPairs = [],
  shipmentDate,
  selectedRuleId,
  onSelectRule,
}: RuleCitationCardProps) {
  const combined = [
    ...activeRules.map((r) => ({ rule: r, state: "active" as const })),
    ...expiredRules.map((r) => ({ rule: r, state: "expired" as const })),
    ...excludedRules.map((r) => ({ rule: r, state: "excluded" as const })),
    ...supersededRules.map((r) => ({ rule: r, state: "superseded" as const })),
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-slate-600" strokeWidth={1.5} />
            <CardTitle>Official Notifications &amp; Citations</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono">
            {activeRules.length} Active · {expiredRules.length} Expired
          </Badge>
        </div>
        <CardDescription>
          Each rule includes its official notification number, validity dates,
          and government source evaluated for{" "}
          <span className="font-mono text-slate-700">{shipmentDate}</span>.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {conflictingPairs.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-slate-50 p-3 text-xs text-amber-900">
            <p className="font-mono font-semibold text-amber-900">
              Mutual Exclusion Conflicts ({conflictingPairs.length})
            </p>
            <ul className="mt-1 space-y-1 text-slate-600">
              {conflictingPairs.map((c) => (
                <li key={`${c.code_a}-${c.code_b}`}>{c.reason}</li>
              ))}
            </ul>
          </div>
        )}

        {combined.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-white p-5 text-xs text-slate-600">
            No matching rules found for this HS code and corridor.
          </div>
        ) : (
          combined.map(({ rule, state }) => {
            const isSelected = selectedRuleId === rule.rule_id;
            const expired = state === "expired";
            const isVerified = rule.verification_status === "verified";

            return (
              <div
                key={`${state}-${rule.rule_id}`}
                onClick={() => onSelectRule(rule.rule_id)}
                className={cn(
                  "cursor-pointer rounded-lg border p-4 transition-[color,background-color,border-color] duration-150",
                  state !== "active"
                    ? "border-red-500/30 bg-white opacity-80"
                    : isSelected
                    ? "border-[#FF6B1A] bg-slate-50"
                    : "border-border bg-white hover:border-slate-600"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[#111827]">
                        {rule.scheme} ({rule.code})
                      </span>
                      {state === "expired" ? (
                        <Badge variant="red" className="font-mono">
                          <AlertCircle className="h-3 w-3" strokeWidth={1.5} />
                          Expired on {shipmentDate}
                        </Badge>
                      ) : state === "excluded" ? (
                        <Badge variant="amber" className="font-mono">
                          Excluded
                        </Badge>
                      ) : state === "superseded" ? (
                        <Badge variant="outline" className="font-mono">
                          Superseded
                        </Badge>
                      ) : (
                        <Badge
                          variant={isVerified ? "emerald" : "amber"}
                          className="font-mono"
                        >
                          <ShieldCheck className="h-3 w-3" strokeWidth={1.5} />
                          Active · {rule.verification_status}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-xs text-blue-800">
                      {rule.notification_no}
                    </p>
                    {rule.exclusion_reason && (
                      <p className="mt-1 text-xs text-amber-900">
                        {rule.exclusion_reason}
                      </p>
                    )}
                  </div>

                  <div className="text-right font-mono text-xs tabular-nums">
                    <div className="font-semibold text-[#111827]">
                      {rule.rate_pct}%
                      {rule.cap_inr_per_unit !== null
                        ? ` · cap ₹${rule.cap_inr_per_unit}/unit`
                        : ""}
                    </div>
                    <div className="text-xs text-slate-600">
                      v{rule.rule_version}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-600 tabular-nums">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
                    Valid: {rule.valid_from ?? "N/A"} →{" "}
                    {rule.valid_to ?? "Open-ended"}
                  </span>

                  {rule.source_url && (
                    <a
                      href={rule.source_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-mono text-blue-800 hover:text-slate-700"
                    >
                      <span>Official Source</span>
                      <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                    </a>
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}



