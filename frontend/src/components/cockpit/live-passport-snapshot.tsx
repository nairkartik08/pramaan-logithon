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
          "Could not reach the verification server to load the readiness summary."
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
            <ShieldCheck className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
            <CardTitle>Shipment Readiness Summary</CardTitle>
          </div>
          <CardDescription>
            Combined overview of estimated export incentives, document check
            score, advisory hold risk, and approval status.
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
              <span>Updating...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Summary</span>
            </>
          )}
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {isPreview && (
          <div className="rounded-lg border border-border bg-[#091020] px-4 py-3 text-xs text-slate-300">
            You are viewing a sample shipment (
            <code className="font-mono text-[#FF6B1A]">{activeShipment?.shipment_id}</code>).
            To generate a saved readiness summary, create a shipment in{" "}
            <Link href="/intake" className="underline">
              Shipment Intake
            </Link>{" "}
            and confirm its HS code.
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
            <span>{error}</span>
          </div>
        )}

        {livePassport ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-[#020408] p-4">
              <p className="font-mono text-xs text-slate-500">
                Estimated Incentives
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-teal-300 tabular-nums">
                {formatInr(livePassport.benefit_iq.total_benefit_inr)}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                {livePassport.benefit_iq.optimal_bundle.length} eligible scheme(s)
              </p>
            </div>

            <div className="rounded-lg border border-border bg-[#020408] p-4">
              <p className="font-mono text-xs text-slate-500">
                Document Check Score
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums">
                {livePassport.document_dna.readiness_score} / 100
              </p>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {livePassport.document_dna.status}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-[#020408] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-xs text-slate-500">
                  Customs Hold Risk
                </p>
                <Badge variant="amber" className="px-1.5 py-0 text-xs">
                  <FlaskConical className="h-3 w-3" strokeWidth={1.5} />
                  Advisory
                </Badge>
              </div>
              <p className="mt-1.5 font-mono text-xl font-semibold text-amber-300 tabular-nums">
                {(livePassport.hold_risk.hold_probability * 100).toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Advisory risk indicator only
              </p>
            </div>

            <div className="rounded-lg border border-border bg-[#020408] p-4">
              <p className="font-mono text-xs text-slate-500">
                Approval &amp; Rule Version
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Badge
                  variant={
                    livePassport.approval_status === "approved"
                      ? "emerald"
                      : "amber"
                  }
                  className="font-mono"
                >
                  <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
                  {livePassport.approval_status}
                </Badge>
              </div>
              <p className="mt-1.5 truncate font-mono text-xs text-slate-400">
                Rule: {livePassport.rule_snapshot_id}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-[#020408] px-4 py-4 text-xs text-slate-400">
            No readiness summary loaded yet. Once a shipment&apos;s HS code is
            confirmed and live sync is connected, click{" "}
            <strong className="text-slate-200">Refresh Summary</strong> to view
            the full assessment.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
