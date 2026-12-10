"use client";

import React from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";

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
  BENEFITIQ_PRESETS,
  FORCIBLE_SCHEME_OPTIONS,
} from "@/lib/benefitiq-mock";
import { HS_PRESET_OPTIONS } from "@/lib/tradegraph-mock";
import type { WhatIfRequest } from "@/types/pramaan";

interface WhatIfControlsProps {
  params: WhatIfRequest;
  onChange: (next: WhatIfRequest) => void;
  onResetToBaseline: () => void;
  hasActiveBaseline: boolean;
}

export function WhatIfControls({
  params,
  onChange,
  onResetToBaseline,
  hasActiveBaseline,
}: WhatIfControlsProps) {
  const forcedList = params.forced_schemes ?? [];

  function toggleForcedScheme(code: string) {
    const exists = forcedList.includes(code);
    const updated = exists
      ? forcedList.filter((c) => c !== code)
      : [...forcedList, code];
    onChange({
      ...params,
      forced_schemes: updated.length > 0 ? updated : null,
    });
  }

  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#FF6B1A]" />
            <CardTitle>Live What-If Simulator Controls</CardTitle>
          </div>
          {hasActiveBaseline && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetToBaseline}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sync to Shipment Twin</span>
            </Button>
          )}
        </div>
        <CardDescription>
          FR-4.2: Vary HS code, destination, FOB value, quantity, shipment date,
          Advance Authorisation, or forced schemes to re-solve instantly.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5 lg:col-span-2">
            <label
              htmlFor="wi-hs"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              ITC-HS-8 Code
            </label>
            <select
              id="wi-hs"
              value={params.hs_code}
              onChange={(e) =>
                onChange({ ...params, hs_code: e.target.value, forced_schemes: null })
              }
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            >
              {HS_PRESET_OPTIONS.filter((o) => o.hs_code !== "99999999").map(
                (opt) => (
                  <option key={opt.hs_code} value={opt.hs_code}>
                    {opt.label}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-dest"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Destination
            </label>
            <select
              id="wi-dest"
              value={params.dest_country ?? "DE"}
              onChange={(e) =>
                onChange({ ...params, dest_country: e.target.value })
              }
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            >
              <option value="DE">DE · Germany</option>
              <option value="AE">AE · UAE</option>
              <option value="US">US · USA</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-fob"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              FOB Value (INR)
            </label>
            <input
              id="wi-fob"
              type="number"
              min={0}
              step={50000}
              value={params.fob_value_inr}
              onChange={(e) =>
                onChange({
                  ...params,
                  fob_value_inr: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-qty"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Quantity (Units)
            </label>
            <input
              id="wi-qty"
              type="number"
              min={1}
              step={100}
              value={params.quantity ?? 1}
              onChange={(e) =>
                onChange({
                  ...params,
                  quantity: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Date, Advance Authorisation & Forced Exclusion Toggles */}
        <div className="grid gap-4 rounded-xl border border-border bg-[#03060E]/85 p-4 lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-3">
            <label
              htmlFor="wi-date"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Shipment Date
            </label>
            <input
              id="wi-date"
              type="date"
              value={params.shipment_date ?? "2026-12-18"}
              onChange={(e) =>
                onChange({ ...params, shipment_date: e.target.value })
              }
              className="h-9 w-full rounded-lg border border-slate-700 bg-[#060B16] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center lg:col-span-4">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-[#060B16] px-3.5 py-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(params.use_advance_authorisation)}
                onChange={(e) =>
                  onChange({
                    ...params,
                    use_advance_authorisation: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#1864FF]"
              />
              <div>
                <span className="font-semibold text-white">
                  Advance Authorisation
                </span>
                <p className="text-[11px] text-slate-400">
                  Evaluates Special AA (610901D) &amp; blocks 610901B
                </p>
              </div>
            </label>
          </div>

          <div className="space-y-1.5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Force Schemes (Exclusion Stress-Test)
              </span>
              {forcedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...params, forced_schemes: null })}
                  className="font-mono text-[10px] text-blue-400 hover:text-blue-300"
                >
                  Clear Forced
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {FORCIBLE_SCHEME_OPTIONS.map((opt) => {
                const active = forcedList.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleForcedScheme(opt.code)}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition-all cursor-pointer ${
                      active
                        ? "border-[#FF6B1A] bg-[#FF6B1A]/20 text-orange-200"
                        : "border-slate-700 bg-[#060B16] text-slate-400 hover:border-slate-500 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Quick SRS Presets */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Badge variant="outline" className="font-mono text-[10px]">
            Scenarios
          </Badge>
          {BENEFITIQ_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                onChange({
                  shipment_id: params.shipment_id,
                  ...preset.params,
                })
              }
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
