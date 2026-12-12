"use client";

import React from "react";
import { HelpCircle, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { AttributeAnswers } from "@/lib/hs-mock";
import { cn } from "@/lib/utils";

interface DisambiguationQuestionsProps {
  disambiguationPrompt: string | null;
  escalateToExpert: boolean;
  escalationReason: string | null;
  attributes: AttributeAnswers;
  onAttributeChange: (next: AttributeAnswers) => void;
}

export function DisambiguationQuestions({
  disambiguationPrompt,
  escalateToExpert,
  escalationReason,
  attributes,
  onAttributeChange,
}: DisambiguationQuestionsProps) {
  return (
    <div className="space-y-4">
      {escalateToExpert && (
        <Card className="border-red-500/40 bg-red-500/8">
          <CardContent className="flex items-start gap-3 p-4">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="red" className="font-mono uppercase">
                  ESCALATE TO EXPERT
                </Badge>
                <span className="text-xs font-semibold text-red-200">
                  One-click auto-approval disabled
                </span>
              </div>
              <p className="text-xs leading-relaxed text-red-200/90">
                {escalationReason ??
                  "Low confidence or restricted/SCOMET trigger requires attribute disambiguation or Compliance Reviewer override."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Product Attribute Verification</CardTitle>
            </div>
            {disambiguationPrompt ? (
              <Badge variant="amber">Disambiguation Required</Badge>
            ) : (
              <Badge variant="outline">FR-2.1 Attributes</Badge>
            )}
          </div>
          <CardDescription>
            {disambiguationPrompt ??
              "Verify construction, material composition, and end-use attributes to disambiguate similar tariff headings (e.g., Chapters 61 vs. 62)."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Fabric / Product Construction (Chapter 61 vs. 62)
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() =>
                  onAttributeChange({
                    ...attributes,
                    construction:
                      attributes.construction === "knitted" ? "" : "knitted",
                  })
                }
                className={cn(
                  "rounded-xl border p-3 text-left transition-all cursor-pointer",
                  attributes.construction === "knitted"
                    ? "border-[#1864FF] bg-[#1864FF]/16 text-white"
                    : "border-border bg-[#03060E] text-slate-300 hover:border-slate-600"
                )}
              >
                <div className="font-mono text-xs font-semibold">
                  Knitted / Crocheted
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Chapter 61 (e.g. 61091000 / 61051000)
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  onAttributeChange({
                    ...attributes,
                    construction:
                      attributes.construction === "woven" ? "" : "woven",
                  })
                }
                className={cn(
                  "rounded-xl border p-3 text-left transition-all cursor-pointer",
                  attributes.construction === "woven"
                    ? "border-[#1864FF] bg-[#1864FF]/16 text-white"
                    : "border-border bg-[#03060E] text-slate-300 hover:border-slate-600"
                )}
              >
                <div className="font-mono text-xs font-semibold">
                  Woven / Not Knitted
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Chapter 62 (e.g. 62052000)
                </div>
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="attr-material"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                Primary Material
              </label>
              <input
                id="attr-material"
                type="text"
                value={attributes.material ?? ""}
                onChange={(e) =>
                  onAttributeChange({ ...attributes, material: e.target.value })
                }
                placeholder="e.g. 100% cotton"
                className="h-9 w-full rounded-lg border border-slate-700 bg-[#03060E] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="attr-use"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                End-Use / Category
              </label>
              <input
                id="attr-use"
                type="text"
                value={attributes.endUse ?? ""}
                onChange={(e) =>
                  onAttributeChange({ ...attributes, endUse: e.target.value })
                }
                placeholder="e.g. Apparel / Domestic / Produce"
                className="h-9 w-full rounded-lg border border-slate-700 bg-[#03060E] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
