"use client";

import React, { useState } from "react";
import { HelpCircle, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { AttributeAnswers, HSAttributeQuestion } from "@/types/pramaan";

interface DisambiguationQuestionsProps {
  disambiguationPrompt: string | null;
  questions: HSAttributeQuestion[];
  escalateToExpert: boolean;
  escalationReason: string | null;
  attributes: AttributeAnswers;
  onAttributeChange: (next: AttributeAnswers) => void;
  onSave: () => Promise<void>;
}

export function DisambiguationQuestions({
  disambiguationPrompt,
  questions,
  escalateToExpert,
  escalationReason,
  attributes,
  onAttributeChange,
  onSave,
}: DisambiguationQuestionsProps) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function saveAnswers() {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save attributes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {escalateToExpert && (
        <Card className="border-red-500/35 bg-[#091020]">
          <CardContent className="flex items-start gap-3 p-4">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
            <div className="space-y-1">
              <Badge variant="red" className="font-mono">HUMAN REVIEW REQUIRED</Badge>
              <p className="text-xs leading-relaxed text-slate-300">
                {escalationReason ?? "Review the product details and verify the tariff classification."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {questions.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[#FF6B1A]" />
                <CardTitle>Product Attribute Verification</CardTitle>
              </div>
              <Badge variant="amber">Clarification Needed</Badge>
            </div>
            <CardDescription>
              {disambiguationPrompt ?? "Provide only the product details still missing from the saved shipment."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {questions.map((question) => (
              <label key={question.field} className="block space-y-1.5">
                <span className="block font-mono text-xs text-slate-300">{question.label}</span>
                <span className="block text-xs text-slate-400">{question.question}</span>
                {question.options.length > 0 ? (
                  <select
                    value={attributes[question.field] ?? ""}
                    onChange={(event) => onAttributeChange({ ...attributes, [question.field]: event.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  >
                    <option value="">Choose an answer</option>
                    {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : (
                  <input
                    value={attributes[question.field] ?? ""}
                    onChange={(event) => onAttributeChange({ ...attributes, [question.field]: event.target.value })}
                    maxLength={120}
                    className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  />
                )}
              </label>
            ))}
            {saveError && <p role="alert" className="text-xs text-red-300">{saveError}</p>}
            <Button type="button" size="sm" disabled={saving || questions.some((item) => !attributes[item.field]?.trim())} onClick={() => void saveAnswers()}>
              {saving ? "Saving attributes..." : "Save Attributes to Shipment"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
