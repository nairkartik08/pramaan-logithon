"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  RefreshCw,
  ShieldCheck,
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
import { formatInr } from "@/lib/utils";
import type { PassportResponse } from "@/types/pramaan";

interface LivePassportSnapshotProps {
  livePassport: PassportResponse | null;
  onPassportLoaded: (passport: PassportResponse | null) => void;
}

export function LivePassportSnapshot({
  livePassport,
  onPassportLoaded,
}: LivePassportSnapshotProps) {
  const { activeShipment } = useShipmentContext();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPreview = activeShipment?.shipment_id.startsWith("PREVIEW-") ?? false;
  const canAssemble =
    Boolean(activeShipment?.hs_confirmed) && Boolean(activeShipment) && !isPreview;

  async function handleAssemble() {
    if (!activeShipment) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPassport(activeShipment.shipment_id);
      onPassportLoaded(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`Backend returned ${err.status}: ${err.detail}`);
      } else {
        setError(
          "Could not reach FastAPI backend to assemble Passport snapshot."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            <CardTitle>Live Backend Passport Snapshot</CardTitle>
          </div>
          <CardDescription>
            Reads authoritative BenefitIQ, Document DNA, and experimental
            hold-risk outputs directly from{" "}
            <code className="font-mono text-xs text-blue-300">
              GET /api/v1/passport/{"{shipment_id}"}
            </code>
            .
          </CardDescription>
        </div>

        <Button
          size="sm"
          variant="cobalt"
          disabled={!canAssemble || loading}
          onClick={() => void handleAssemble()}
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Assembling...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Fetch Live Snapshot</span>
            </>
          )}
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {isPreview && (
          <div className="rounded-xl border border-orange-500/30 bg-orange-500/8 px-4 py-3 text-xs text-orange-200">
            Active twin is a UI-only preview (
            <code className="font-mono">{activeShipment?.shipment_id}</code>).
            To assemble a live Passport from FastAPI, create a real shipment in{" "}
            <Link href="/intake" className="underline">
              Smart Intake
            </Link>{" "}
            and confirm its HS code.
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {livePassport ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-[#03060E] p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                CP-SAT Legal Benefit
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-teal-300">
                {formatInr(livePassport.benefit_iq.total_benefit_inr)}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                Solver: {livePassport.benefit_iq.solver_status} ·{" "}
                {livePassport.benefit_iq.optimal_bundle.length} scheme(s)
              </p>
            </div>

            <div className="rounded-xl border border-border bg-[#03060E] p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Document DNA Readiness
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-white">
                {livePassport.document_dna.readiness_score} / 100
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {livePassport.document_dna.status}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-[#03060E] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Hold-Risk Indicator
                </p>
                <Badge variant="amber" className="px-1.5 py-0 text-[10px]">
                  <FlaskConical className="h-2.5 w-2.5" />
                  Synthetic
                </Badge>
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-amber-300">
                {(livePassport.hold_risk.hold_probability * 100).toFixed(1)}%
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Experimental synthetic model only
              </p>
            </div>

            <div className="rounded-xl border border-border bg-[#03060E] p-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Approval &amp; Snapshot
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Badge
                  variant={
                    livePassport.approval_status === "approved"
                      ? "emerald"
                      : "amber"
                  }
                  className="font-mono uppercase"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {livePassport.approval_status}
                </Badge>
              </div>
              <p className="mt-1.5 truncate font-mono text-xs text-slate-400">
                Rule: {livePassport.rule_snapshot_id}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-[#03060E]/70 px-4 py-4 text-xs text-slate-400">
            No live Passport snapshot loaded yet. Once an HS-confirmed shipment
            is active and the FastAPI backend is connected, click{" "}
            <strong className="text-slate-200">Fetch Live Snapshot</strong> to
            inspect authoritative backend results.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
