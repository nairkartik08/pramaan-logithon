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
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>Adjust Shipment Parameters</CardTitle>
          </div>
          {hasActiveBaseline && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetToBaseline}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Reset to Shipment</span>
            </Button>
          )}
        </div>
        <CardDescription>
          Change HS code, destination, FOB value, quantity, shipment date, or
          scheme options to test different payout scenarios.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5 lg:col-span-2">
            <label
              htmlFor="wi-hs"
              className="block font-mono text-xs text-slate-400"
            >
              ITC-HS-8 Code
            </label>
            <input
              id="wi-hs"
              type="text"
              inputMode="numeric"
              maxLength={8}
              list="wi-hs-presets"
              value={params.hs_code}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                onChange({ ...params, hs_code: digits, forced_schemes: null });
              }}
              placeholder="8-digit HS code (e.g. 52094200)"
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
            />
            <datalist id="wi-hs-presets">
              {HS_PRESET_OPTIONS.filter((o) => o.hs_code !== "99999999").map(
                (opt) => (
                  <option key={opt.hs_code} value={opt.hs_code}>
                    {opt.label}
                  </option>
                )
              )}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-dest"
              className="block font-mono text-xs text-slate-400"
            >
              Destination (ISO-2)
            </label>
            <input
              id="wi-dest"
              type="text"
              maxLength={2}
              list="wi-dest-presets"
              value={params.dest_country ?? "DE"}
              onChange={(e) =>
                onChange({
                  ...params,
                  dest_country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2),
                })
              }
              placeholder="DE, AE, US, AU..."
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs uppercase text-slate-100 focus:border-[#60A5FA] focus:outline-none"
            />
            <datalist id="wi-dest-presets">
              <option value="DE">DE · Germany</option>
              <option value="AE">AE · UAE</option>
              <option value="US">US · USA</option>
              <option value="AU">AU · Australia</option>
              <option value="GB">GB · UK</option>
              <option value="SG">SG · Singapore</option>
              <option value="JP">JP · Japan</option>
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-fob"
              className="block font-mono text-xs text-slate-400"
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
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 tabular-nums focus:border-[#60A5FA] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wi-qty"
              className="block font-mono text-xs text-slate-400"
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
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 tabular-nums focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>

        {/* Date, Advance Authorisation & Forced Exclusion Toggles */}
        <div className="grid gap-4 rounded-lg border border-border bg-[#020408] p-4 lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-3">
            <label
              htmlFor="wi-date"
              className="block font-mono text-xs text-slate-400"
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
              className="h-9 w-full rounded-lg border border-border bg-[#050912] px-3 font-mono text-xs text-slate-100 tabular-nums focus:border-[#60A5FA] focus:outline-none"
            />
          </div>

          <div className="flex items-center lg:col-span-4">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-[#050912] px-3.5 py-2.5 text-xs text-slate-200">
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
                <span className="font-medium text-[#F8FAFC]">
                  Advance Authorisation
                </span>
                <p className="text-xs text-slate-400">
                  Claims Special AA (replaces standard RoSCTL &amp; Drawback)
                </p>
              </div>
            </label>
          </div>

          <div className="space-y-1.5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-400">
                Test Specific Schemes Together
              </span>
              {forcedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...params, forced_schemes: null })}
                  className="font-mono text-xs text-[#60A5FA] hover:text-slate-200"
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
                    className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-[color,background-color,border-color] duration-150 cursor-pointer ${
                      active
                        ? "border-[#FF6B1A] bg-[#091020] text-orange-300"
                        : "border-border bg-[#050912] text-slate-400 hover:border-slate-600 hover:text-slate-200"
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
          <Badge variant="outline" className="font-mono">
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
