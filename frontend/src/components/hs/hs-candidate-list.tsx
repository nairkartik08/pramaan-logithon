"use client";

import React from "react";
import { Check, FileText, Layers, ShieldX, Sparkles } from "lucide-react";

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
import type { HSCandidate, HSRejectedAlternative } from "@/types/pramaan";

interface HSCandidateListProps {
  candidates: HSCandidate[];
  selectedHs: string;
  confirmedHs: string | null;
  explanation: string;
  classificationStatus?: string | null;
  whyThisHsCode?: string | null;
  whyNotAlternatives?: HSRejectedAlternative[];
  chapterLabel?: string | null;
  headingLabel?: string | null;
  subheadingLabel?: string | null;
  relevantRules?: string[];
  officialSources?: string[];
  catalogueVersion?: string | null;
  verificationResult?: string | null;
  onSelect: (hsCode: string) => void;
}

export function HSCandidateList({
  candidates,
  selectedHs,
  confirmedHs,
  explanation,
  classificationStatus,
  whyThisHsCode,
  whyNotAlternatives = [],
  chapterLabel,
  headingLabel,
  subheadingLabel,
  relevantRules = [],
  officialSources = [],
  catalogueVersion,
  verificationResult,
  onSelect,
}: HSCandidateListProps) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
              <CardTitle>Suggested ITC-HS-8 Codes</CardTitle>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {classificationStatus && (
                <ConfidenceBadge
                  confidence={candidates[0]?.confidence ?? 0}
                  classificationState={classificationStatus}
                />
              )}
              <Badge variant="outline" className="font-mono">
                {catalogueVersion ? "Verified ITC-HS" : "Verified Catalog"}
              </Badge>
            </div>
          </div>
          <CardDescription>{explanation}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-[#020408] p-6 text-center text-sm text-slate-400">
              No grounded Indian ITC-HS entry passed attribute and tariff verification. Provide fuller product details or escalate for expert review.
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
                    "w-full cursor-pointer rounded-lg border p-4 text-left transition-[color,background-color,border-color] duration-150",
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
                      <p className="text-sm font-medium text-slate-200">
                        {cand.description}
                      </p>
                      {cand.hierarchical_description && (
                        <p className="text-xs text-slate-400">
                          {cand.hierarchical_description}
                        </p>
                      )}
                    </div>

                    <Badge variant="outline" className="font-mono">
                      {cand.verification_status ?? "Candidate"}
                    </Badge>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-400">
                          <Sparkles
                            className="h-3 w-3 text-[#FF6B1A]"
                            strokeWidth={1.5}
                          />
                          Matched:
                        </span>
                        {(cand.matched_attributes?.length
                          ? cand.matched_attributes
                          : cand.matched_keywords
                        ).length > 0 ? (
                          (cand.matched_attributes?.length
                            ? cand.matched_attributes
                            : cand.matched_keywords
                          ).map((kw) => (
                            <span
                              key={kw}
                              className="rounded border border-border bg-[#050912] px-2 py-0.5 font-mono text-xs text-[#60A5FA]"
                            >
                              {kw}
                            </span>
                          ))
                        ) : (
                          <span className="font-mono text-xs text-slate-500">
                            No exact attribute match
                          </span>
                        )}
                      </div>

                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        Match relevance signal: {cand.score.toFixed(2)} (not probability)
                      </span>
                    </div>

                    {cand.source_reference && (
                      <p className="font-mono text-[11px] text-slate-500">
                        Source: {cand.source_reference}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </CardContent>
      </Card>

      {whyThisHsCode && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#14B8A6]" strokeWidth={1.5} />
                <CardTitle className="text-base">Why this HS code?</CardTitle>
              </div>
              {verificationResult && (
                <Badge variant="outline" className="font-mono">
                  {verificationResult}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-slate-300">
            <p className="leading-relaxed">{whyThisHsCode}</p>
            {(chapterLabel || headingLabel || subheadingLabel) && (
              <div className="space-y-1 rounded-lg border border-border bg-[#020408] p-3 font-mono text-[11px] text-slate-400">
                {chapterLabel && <div>Chapter: {chapterLabel}</div>}
                {headingLabel && <div>Heading: {headingLabel}</div>}
                {subheadingLabel && <div>Subheading: {subheadingLabel}</div>}
              </div>
            )}
            {relevantRules.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {relevantRules.map((rule) => (
                  <Badge key={rule} variant="outline" className="font-mono text-[11px]">
                    {rule}
                  </Badge>
                ))}
              </div>
            )}
            {officialSources.length > 0 && (
              <p className="font-mono text-[11px] text-slate-500">
                Authoritative source(s): {officialSources.join(" · ")}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {whyNotAlternatives.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <ShieldX className="h-4 w-4 text-[#FF6B1A]" strokeWidth={1.5} />
              <CardTitle className="text-base">Why not the alternatives?</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {whyNotAlternatives.map((alt) => (
              <div
                key={alt.hs_code}
                className="rounded-lg border border-border bg-[#020408] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-200">
                    {alt.hs_code} — {alt.description}
                  </span>
                  {alt.violated_rule && (
                    <Badge variant="red" className="font-mono text-[10px]">
                      {alt.violated_rule}
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-slate-400">{alt.reason}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
