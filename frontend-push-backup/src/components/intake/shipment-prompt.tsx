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
  isParsing: boolean;
}

export function ShipmentPrompt({
  prompt,
  shipmentDate,
  onPromptChange,
  onDateChange,
  onSelectPreset,
  onParse,
  isParsing,
}: ShipmentPromptProps) {
  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#FF6B1A]" />
            <CardTitle>Natural-Language Shipment Prompt</CardTitle>
          </div>
          <Badge variant="orange" className="font-mono">
            FR-1.1 · UI Mock Mode
          </Badge>
        </div>
        <CardDescription>
          Describe goods, origin/destination, quantity, FOB value, Incoterm, and
          payment term in plain English, or load a seeded SRS demo scenario.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="intake-prompt"
            className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
          >
            Shipment Description
          </label>
          <textarea
            id="intake-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder='e.g. "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18"'
            className="w-full rounded-xl border border-slate-700/80 bg-[#03060E] px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="intake-date"
              className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
            >
              Target Shipment Date
            </label>
            <input
              id="intake-date"
              type="date"
              value={shipmentDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="h-10 rounded-xl border border-slate-700/80 bg-[#03060E] px-3.5 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <Button
            type="button"
            variant="cobalt"
            size="lg"
            disabled={isParsing || !prompt.trim()}
            onClick={onParse}
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {isParsing ? "Extracting Twin..." : "Parse into Shipment Twin"}
            </span>
          </Button>
        </div>

        {/* Seeded SRS Scenario Presets */}
        <div className="border-t border-border pt-4">
          <p className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Seeded SRS Demo Scenarios (UI Preview)
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SAMPLE_INTAKE_SCENARIOS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="group rounded-xl border border-slate-800 bg-[#03060E]/80 p-3 text-left transition-all hover:border-[#60A5FA]/60 hover:bg-[#081022]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white group-hover:text-blue-300">
                    {preset.title}
                  </span>
                  <span className="rounded-full border border-slate-700 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {preset.tag}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-[11px] text-slate-400">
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
