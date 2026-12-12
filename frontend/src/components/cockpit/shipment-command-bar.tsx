"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  const router = useRouter();
  const {
    activeShipment,
    missingFields,
    extractionSource,
    setActiveShipment,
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
          "Could not reach the verification server. Check that the backend service is running."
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
  }

  function handleClear() {
    setLookupError(null);
    onPassportLoaded(null);
    clearWorkspaceSession();
  }

  function handleNewShipment() {
    handleClear();
    router.push("/intake");
  }

  return (
    <Card>
      <CardHeader className="gap-4 border-b border-border pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Cockpit
            </Badge>
            {isSamplePreview && (
              <Badge variant="orange" className="font-mono">
                Sample Shipment
              </Badge>
            )}
          </div>
          <CardTitle className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Export Readiness Cockpit
          </CardTitle>
          <CardDescription className="max-w-2xl text-slate-400">
            Create a shipment record, confirm its HS code, review eligible
            incentives and documents, and prepare your filing for approval.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" size="lg" onClick={handleNewShipment}>
            <span>New Shipment</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
          {activeShipment && (
            <Button
              variant="outline"
              size="lg"
              onClick={handleClear}
              title="Clear active shipment"
            >
              <Trash2 className="h-4 w-4 text-slate-400" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Load Existing Shipment or Sample */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={handleLookupShipment}
            className="flex flex-1 flex-wrap items-center gap-2"
          >
            <div className="relative min-w-60 flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" strokeWidth={1.5} />
              <input
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="Enter shipment ID (e.g. SHP-...)"
                aria-label="Load shipment by ID"
                className="h-9 w-full rounded-lg border border-border bg-[#020408] pl-9 pr-4 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#60A5FA] focus:outline-none"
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
                  <span>Load Shipment</span>
                </>
              )}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-500">
              Try a sample:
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
          <div className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
            <span>{lookupError}</span>
          </div>
        )}

        {/* Active Shipment Summary Grid */}
        {activeShipment ? (
          <div className="grid gap-4 rounded-lg border border-border bg-[#020408] p-4 sm:grid-cols-2 xl:grid-cols-5">
            <div>
              <p className="font-mono text-xs text-slate-500">
                Shipment
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-[#F8FAFC] tabular-nums">
                {activeShipment.shipment_id}
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {activeShipment.exporter_name}
              </p>
            </div>

            <div>
              <p className="font-mono text-xs text-slate-500">
                HS Code
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                {activeShipment.hs_confirmed && activeShipment.confirmed_hs8 ? (
                  <Badge variant="emerald" className="font-mono">
                    <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
                    {activeShipment.confirmed_hs8}
                  </Badge>
                ) : (
                  <Badge variant="amber">Needs Confirmation</Badge>
                )}
              </div>
              <p className="mt-1 truncate text-xs text-slate-400">
                {activeShipment.product_description}
              </p>
            </div>

            <div>
              <p className="font-mono text-xs text-slate-500">
                Route &amp; Terms
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-[#60A5FA]">
                {activeShipment.origin_country} →{" "}
                {activeShipment.destination_country} · {activeShipment.incoterm}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                Date: {activeShipment.shipment_date}
              </p>
            </div>

            <div>
              <p className="font-mono text-xs text-slate-500">
                Value &amp; Quantity
              </p>
              <p className="mt-1 font-mono text-sm font-medium text-[#F8FAFC] tabular-nums">
                {formatInr(activeShipment.fob_value_inr)}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                {activeShipment.quantity.toLocaleString("en-IN")}{" "}
                {activeShipment.unit} · {activeShipment.net_weight_kg} kg net
              </p>
            </div>

            <div>
              <p className="font-mono text-xs text-slate-500">
                Compliance Profile
              </p>
              <p className="mt-1 text-sm font-medium text-[#F8FAFC]">
                {missingFields.length === 0 ? (
                  <span className="text-teal-300">Complete</span>
                ) : (
                  <span className="text-amber-300">
                    {missingFields.length} detail(s) needed
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                {missingFields.length === 0
                  ? "All required exporter fields filled"
                  : `Missing: ${missingFields.join(", ")}`}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-dashed border-border bg-[#020408] px-5 py-4">
            <div className="flex items-center gap-3">
              <Package className="h-5 w-5 text-slate-500" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  No active shipment selected
                </p>
                <p className="text-xs text-slate-400">
                  Start a new shipment, load an existing ID above, or try one of
                  the sample shipments.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/intake">Start Shipment Intake</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
