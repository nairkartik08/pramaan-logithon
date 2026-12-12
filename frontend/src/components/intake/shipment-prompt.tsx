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

interface ShipmentPromptProps {
  prompt: string;
  shipmentDate: string;
  isResuming?: boolean;
  onPromptChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onParse: () => void;
  onClear?: () => void;
  canSubmit: boolean;
  isParsing: boolean;
}

export function ShipmentPrompt({
  prompt,
  shipmentDate,
  isResuming = false,
  onPromptChange,
  onDateChange,
  onParse,
  onClear,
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
          {onClear && prompt.trim().length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isParsing}
              onClick={onClear}
              className="h-7 px-2 text-xs text-slate-400 hover:text-slate-100"
            >
              Clear Text
            </Button>
          )}
        </div>
        <CardDescription>
          Describe your shipment in English, Hindi or Marathi, or upload your
          commercial invoice and packing list to automatically extract shipment
          details. Shipment description is optional.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="intake-prompt"
              className="flex items-center gap-2 font-mono text-xs text-slate-400"
            >
              <span>Shipment Description</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                Optional
              </Badge>
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              {prompt.length} / 1000
            </span>
          </div>
          <textarea
            id="intake-prompt"
            rows={4}
            maxLength={1000}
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
              Optional for Draft creation. Required before final approval.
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
              {isParsing
                ? isResuming
                  ? "Updating Shipment Fields..."
                  : "Extracting Shipment Fields..."
                : isResuming
                ? "Update / Re-extract Shipment Fields"
                : "Generate Shipment Fields"}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
