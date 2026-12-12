"use client";

import React from "react";
import { Check, Layers, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { HSCandidate } from "@/types/pramaan";

interface HSCandidateListProps {
  candidates: HSCandidate[];
  selectedHs: string;
  confirmedHs: string | null;
  explanation: string;
  onSelect: (hsCode: string) => void;
}

export function HSCandidateList({
  candidates,
  selectedHs,
  confirmedHs,
  explanation,
  onSelect,
}: HSCandidateListProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>Suggested ITC-HS-8 Codes</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono">
            Verified Catalog
          </Badge>
        </div>
        <CardDescription>{explanation}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {candidates.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-[#020408] p-6 text-center text-sm text-slate-400">
            No compatible catalog entries matched the persisted shipment description.
          </div>
        ) : (
          candidates.map((cand, index) => {
            const isSelected = selectedHs === cand.hs_code;
            const isConfirmed = confirmedHs === cand.hs_code;

            return (
              <button
                key={cand.hs_code}
                type="button"
                onClick={() => onSelect(cand.hs_code)}
                className={cn(
                  "w-full rounded-lg border p-4 text-left transition-[color,background-color,border-color] duration-150 cursor-pointer",
                  isSelected
                    ? "border-[#1864FF] bg-[#091020] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "border-border bg-[#020408] hover:border-slate-600"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        #{index + 1}
                      </span>
                      <span className="font-mono text-base font-semibold text-[#F8FAFC] tabular-nums">
                        {cand.hs_code}
                      </span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        (HS-6: {cand.hs_code.slice(0, 6)})
                      </span>
                      {isConfirmed && (
                        <Badge variant="emerald" className="font-mono">
                          <Check className="h-3 w-3" strokeWidth={1.5} />
                          Locked
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-slate-200">{cand.description}</p>
                  </div>

                  <Badge variant="outline" className="font-mono">Master catalog match</Badge>
                </div>

                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-400">
                        <Sparkles className="h-3 w-3 text-[#FF6B1A]" strokeWidth={1.5} />
                        Matched:
                      </span>
                      {cand.matched_keywords.length > 0 ? (
                        cand.matched_keywords.map((kw) => (
                          <span
                            key={kw}
                            className="rounded border border-border bg-[#050912] px-2 py-0.5 font-mono text-xs text-[#60A5FA]"
                          >
                            {kw}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-xs text-slate-500">
                          No exact keyword match
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      BM25 retrieval score: {cand.score.toFixed(2)} (ranking signal, not confidence)
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
