"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Loader2,
  Package,
  Search,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import { SAMPLE_PREVIEW_TWINS } from "@/lib/cockpit-data";
import { formatInr } from "@/lib/utils";
import type { PassportResponse } from "@/types/pramaan";

interface ShipmentCommandBarProps {
  onPassportLoaded: (passport: PassportResponse | null) => void;
}

export function ShipmentCommandBar({
  onPassportLoaded,
}: ShipmentCommandBarProps) {
  const {
    activeShipment,
    missingFields,
    extractionSource,
    setActiveShipment,
    updateActiveShipmentFields,
    clearWorkspaceSession,
  } = useShipmentContext();

  const [lookupId, setLookupId] = useState("");
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const isSamplePreview =
    activeShipment?.shipment_id.startsWith("PREVIEW-") ?? false;

  async function handleLookupShipment(e: React.FormEvent) {
    e.preventDefault();
    const targetId = lookupId.trim();
    if (!targetId) return;

    setLoadingLookup(true);
    setLookupError(null);
    try {
      const passport = await api.getPassport(targetId);
      setActiveShipment(passport.shipment);
      onPassportLoaded(passport);
      setLookupId("");
    } catch (err) {
      if (err instanceof ApiError) {
        setLookupError(`API ${err.status}: ${err.detail}`);
      } else {
        setLookupError(
          "Could not reach FastAPI backend. Ensure uvicorn is running on localhost:8000."
        );
      }
    } finally {
      setLoadingLookup(false);
    }
  }

  function handleLoadPreview(index: number) {
    const sample = SAMPLE_PREVIEW_TWINS[index];
    if (!sample) return;
    setLookupError(null);
    onPassportLoaded(null);
    setActiveShipment(sample.twin);
    updateActiveShipmentFields({});
  }

  function handleClear() {
    setLookupError(null);
    onPassportLoaded(null);
    clearWorkspaceSession();
  }

  return (
    <Card className="border-slate-700/60 bg-[radial-gradient(65%_120%_at_90%_0%,rgba(24,100,255,0.16),transparent_65%),#060B16]">
      <CardHeader className="gap-4 border-b border-border pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono uppercase">
              Control Tower
            </Badge>
            <Badge variant="outline" className="font-mono">
              Three Brains, One Rule
            </Badge>
            {isSamplePreview && (
              <Badge variant="orange" className="font-mono">
                UI Sample Preview (Not in SQLite)
              </Badge>
            )}
          </div>
          <CardTitle className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Export Readiness Cockpit
          </CardTitle>
          <CardDescription className="max-w-2xl text-slate-300">
            Orchestrate Shipment Twin intake, mandatory human HS confirmation,
            parallel TradeGraph + BenefitIQ + Document DNA execution, and gated
            Live IMPEX handoff.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild size="lg">
            <Link href="/intake">
              <span>New Intake</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          {activeShipment && (
            <Button
              variant="outline"
              size="lg"
              onClick={handleClear}
              title="Clear active session twin"
            >
              <Trash2 className="h-4 w-4 text-slate-400" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Load Existing Backend Shipment or Preview */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={handleLookupShipment}
            className="flex flex-1 flex-wrap items-center gap-2"
          >
            <div className="relative min-w-[230px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="Load confirmed shipment ID (e.g. SHP-...)"
                aria-label="Load confirmed shipment by ID"
                className="h-9 w-full rounded-full border border-slate-700/80 bg-[#03060E] pl-9 pr-4 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
              />
            </div>
            <Button
              type="submit"
              variant="cobalt"
              size="sm"
              disabled={loadingLookup || !lookupId.trim()}
            >
              {loadingLookup ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading...</span>
                </>
              ) : (
                <>
                  <Database className="h-3.5 w-3.5" />
                  <span>Fetch from API</span>
                </>
              )}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              UI Preview:
            </span>
            {SAMPLE_PREVIEW_TWINS.map((sample, idx) => (
              <Button
                key={sample.twin.shipment_id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleLoadPreview(idx)}
              >
                {sample.label}
              </Button>
            ))}
          </div>
        </div>

        {lookupError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{lookupError}</span>
          </div>
        )}

        {/* Active Shipment Twin Telemetry Grid */}
        {activeShipment ? (
          <div className="grid gap-3 rounded-xl border border-border bg-[#03060E]/90 p-4 sm:grid-cols-2 xl:grid-cols-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Shipment Twin
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-white">
                {activeShipment.shipment_id}
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {activeShipment.exporter_name}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                HS Confirmation Gate
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                {activeShipment.hs_confirmed && activeShipment.confirmed_hs8 ? (
                  <Badge variant="emerald" className="font-mono">
                    <CheckCircle2 className="h-3 w-3" />
                    {activeShipment.confirmed_hs8}
                  </Badge>
                ) : (
                  <Badge variant="amber">Pending Confirmation</Badge>
                )}
              </div>
              <p className="mt-1 truncate text-xs text-slate-400">
                {activeShipment.product_description}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Corridor &amp; Date
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-blue-300">
                {activeShipment.origin_country} →{" "}
                {activeShipment.destination_country} · {activeShipment.incoterm}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                Date: {activeShipment.shipment_date}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Commercial Volume
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-white">
                {formatInr(activeShipment.fob_value_inr)}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {activeShipment.quantity.toLocaleString("en-IN")}{" "}
                {activeShipment.unit} · {activeShipment.net_weight_kg} kg net
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Mandatory Slots &amp; Source
              </p>
              <p className="mt-1 text-sm font-semibold text-white">
                {missingFields.length === 0 ? (
                  <span className="text-teal-300">All 4 slots populated</span>
                ) : (
                  <span className="text-amber-300">
                    {missingFields.length} missing ({missingFields.join(", ")})
                  </span>
                )}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                Source: {extractionSource ?? (isSamplePreview ? "ui_preview" : "session")}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-slate-700/80 bg-[#03060E]/60 px-5 py-4">
            <div className="flex items-center gap-3">
              <Package className="h-5 w-5 text-slate-500" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  No active Shipment Twin in session
                </p>
                <p className="text-xs text-slate-400">
                  Start in Smart Intake to parse a prompt/PDF, fetch a confirmed
                  ID above, or load a UI preview twin.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/intake">Go to Smart Intake</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
