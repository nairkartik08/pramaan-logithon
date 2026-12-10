"use client";

import React from "react";
import { Check, Layers, Sparkles } from "lucide-react";

import { ConfidenceBadge } from "@/components/hs/confidence-badge";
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
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-400" />
            <CardTitle>Top-3 ITC-HS-8 Candidates</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            Constrained Catalog Retrieval
          </Badge>
        </div>
        <CardDescription>{explanation}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {candidates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/80 bg-[#03060E]/60 p-6 text-center text-sm text-slate-400">
            Run classification to retrieve top-3 candidate codes from the
            seeded ITC-HS catalog.
          </div>
        ) : (
          candidates.map((cand, index) => {
            const isSelected = selectedHs === cand.hs_code;
            const isConfirmed = confirmedHs === cand.hs_code;
            const confPct = Math.round(cand.confidence * 100);

            return (
              <button
                key={cand.hs_code}
                type="button"
                onClick={() => onSelect(cand.hs_code)}
                className={cn(
                  "w-full rounded-xl border p-4 text-left transition-all cursor-pointer",
                  isSelected
                    ? "border-[#1864FF] bg-[#1864FF]/12 shadow-[0_0_24px_rgba(24,100,255,0.18)]"
                    : "border-border bg-[#03060E]/85 hover:border-slate-600"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500">
                        #{index + 1}
                      </span>
                      <span className="font-mono text-base font-bold text-white">
                        {cand.hs_code}
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        (HS-6: {cand.hs_code.slice(0, 6)})
                      </span>
                      {isConfirmed && (
                        <Badge variant="emerald" className="font-mono">
                          <Check className="h-3 w-3" />
                          Locked
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-slate-200">{cand.description}</p>
                  </div>

                  <ConfidenceBadge confidence={cand.confidence} />
                </div>

                {/* Confidence Progress & Lexical Score */}
                <div className="mt-3 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        cand.confidence >= 0.75
                          ? "bg-teal-400"
                          : cand.confidence >= 0.55
                          ? "bg-amber-400"
                          : "bg-red-400"
                      )}
                      style={{ width: `${confPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                        <Sparkles className="h-3 w-3 text-[#FF6B1A]" />
                        Matched:
                      </span>
                      {cand.matched_keywords.length > 0 ? (
                        cand.matched_keywords.map((kw) => (
                          <span
                            key={kw}
                            className="rounded-md border border-slate-700/80 bg-[#060B16] px-2 py-0.5 font-mono text-[10px] text-blue-300"
                          >
                            {kw}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500">
                          No exact keyword match
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-[11px] text-slate-400">
                      BM25 Score: {cand.score.toFixed(2)}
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
