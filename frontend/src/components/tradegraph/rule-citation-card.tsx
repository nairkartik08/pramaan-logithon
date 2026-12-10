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
import { SEEDED_RULES } from "@/lib/tradegraph-mock";
import { cn } from "@/lib/utils";
import type { ActiveRuleCitation } from "@/types/pramaan";

interface RuleCitationCardProps {
  activeRules: ActiveRuleCitation[];
  expiredRules: ActiveRuleCitation[];
  shipmentDate: string;
  selectedRuleId: string | null;
  onSelectRule: (ruleId: string) => void;
}

export function RuleCitationCard({
  activeRules,
  expiredRules,
  shipmentDate,
  selectedRuleId,
  onSelectRule,
}: RuleCitationCardProps) {
  const combined = [
    ...activeRules.map((r) => ({ rule: r, expired: false })),
    ...expiredRules.map((r) => ({ rule: r, expired: true })),
  ];

  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-[#FF6B1A]" />
            <CardTitle>Statutory Citation Cards</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            Tier 1: Rule-Verified
          </Badge>
        </div>
        <CardDescription>
          FR-3.1: Every requirement carries its official notification number,
          rule version, validity window, and source URL evaluated on{" "}
          <span className="font-mono text-slate-200">{shipmentDate}</span>.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {combined.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-[#03060E]/60 p-5 text-xs text-slate-400">
            No verified citations returned for this HS code in pilot scope.
          </div>
        ) : (
          combined.map(({ rule, expired }) => {
            const seedDetails = SEEDED_RULES.find(
              (s) => s.rule_id === rule.rule_id
            );
            const isSelected = selectedRuleId === rule.rule_id;

            return (
              <div
                key={rule.rule_id}
                onClick={() => onSelectRule(rule.rule_id)}
                className={cn(
                  "cursor-pointer rounded-xl border p-4 transition-all",
                  expired
                    ? "border-red-500/35 bg-red-500/[0.05]"
                    : isSelected
                    ? "border-[#FF6B1A] bg-[#FF6B1A]/[0.07]"
                    : "border-border bg-[#03060E]/85 hover:border-slate-600"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {rule.scheme} ({rule.code})
                      </span>
                      {expired ? (
                        <Badge variant="red" className="font-mono text-[10px]">
                          <AlertCircle className="h-3 w-3" />
                          Expired on {shipmentDate}
                        </Badge>
                      ) : (
                        <Badge
                          variant="emerald"
                          className="font-mono text-[10px]"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Active · {rule.verification_status}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-xs text-blue-300">
                      {rule.notification_no}
                    </p>
                  </div>

                  <div className="text-right font-mono text-xs">
                    <div className="font-bold text-white">
                      {rule.rate_pct}%
                      {rule.cap_inr_per_unit !== null
                        ? ` · cap ₹${rule.cap_inr_per_unit}/unit`
                        : ""}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      v{rule.rule_version}
                    </div>
                  </div>
                </div>

                {seedDetails?.rule_text && (
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                    {seedDetails.rule_text}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-400">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                    Valid: {rule.valid_from ?? "N/A"} →{" "}
                    {rule.valid_to ?? "Open-ended"}
                  </span>

                  {rule.source_url && (
                    <a
                      href={rule.source_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-mono text-blue-400 hover:text-blue-300"
                    >
                      <span>Official Source</span>
                      <ExternalLink className="h-3 w-3" />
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
