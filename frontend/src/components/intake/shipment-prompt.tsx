"use client";

import React from "react";
import { Sparkles, Terminal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  SAMPLE_INTAKE_SCENARIOS,
  type IntakeScenarioPreset,
} from "@/lib/intake-mock";

interface ShipmentPromptProps {
  prompt: string;
  shipmentDate: string;
  onPromptChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onSelectPreset: (preset: IntakeScenarioPreset) => void;
  onParse: () => void;
  canSubmit: boolean;
  isParsing: boolean;
}

export function ShipmentPrompt({
  prompt,
  shipmentDate,
  onPromptChange,
  onDateChange,
  onSelectPreset,
  onParse,
  canSubmit,
  isParsing,
}: ShipmentPromptProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#FF6B1A]" />
            <CardTitle>Describe Your Shipment</CardTitle>
          </div>
        </div>
        <CardDescription>
          Enter product details, origin and destination, quantity, FOB value,
          Incoterms, and payment terms in plain text, or choose a sample below.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="intake-prompt"
            className="block font-mono text-xs text-slate-400"
          >
            Shipment Description
          </label>
          <textarea
            id="intake-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder='e.g. "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18"'
            className="w-full rounded-lg border border-border bg-[#020408] px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-[#60A5FA] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="intake-date"
              className="block font-mono text-xs text-slate-400"
            >
              Target Shipment Date
            </label>
            <input
              id="intake-date"
              type="date"
              value={shipmentDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="h-10 rounded-lg border border-border bg-[#020408] px-3.5 font-mono text-xs text-slate-100 tabular-nums focus:border-[#60A5FA] focus:outline-none"
            />
            <p className="max-w-52 text-xs text-slate-500">
              Required if no shipment date is included above. This selection
              takes precedence.
            </p>
          </div>

          <Button
            type="button"
            variant="cobalt"
            size="lg"
            disabled={isParsing || !canSubmit}
            onClick={onParse}
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {isParsing ? "Extracting Details..." : "Create Shipment Record"}
            </span>
          </Button>
        </div>

        {/* Sample Scenarios */}
        <div className="border-t border-border pt-4">
          <p className="mb-2.5 font-mono text-xs text-slate-400">
            Sample Shipments
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SAMPLE_INTAKE_SCENARIOS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="group cursor-pointer rounded-lg border border-border bg-[#020408] p-3 text-left transition-[color,background-color,border-color] duration-150 hover:border-slate-600 hover:bg-[#091020]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#F8FAFC] group-hover:text-[#60A5FA]">
                    {preset.title}
                  </span>
                  <span className="rounded-md border border-border px-2 py-0.5 font-mono text-xs text-slate-400">
                    {preset.tag}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                  {preset.notes}
                </p>
              </button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
