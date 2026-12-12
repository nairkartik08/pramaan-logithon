"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Lock } from "lucide-react";

import { CalculationEngineOverlay } from "@/components/benefitiq/calculation-engine-overlay";
import { IncentiveBreakdown } from "@/components/benefitiq/incentive-breakdown";
import { IncentiveChart } from "@/components/benefitiq/incentive-chart";
import { SchemeEligibilityTable } from "@/components/benefitiq/scheme-eligibility-table";
import { WhatIfControls } from "@/components/benefitiq/what-if-controls";
import { WorkflowGateGuard } from "@/components/layout/workflow-gate-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import { type BenefitIQSimulationOutput } from "@/lib/benefitiq-mock";
import type { BenefitIQResult, WhatIfRequest } from "@/types/pramaan";

function toSimulationOutput(
  result: BenefitIQResult,
  fobValueInr: number
): BenefitIQSimulationOutput {
  const rawUncappedTotalInr = result.optimal_bundle.reduce(
    (sum, s) => sum + Math.round(fobValueInr * (s.rate_pct / 100)),
    0
  );
  const capReductionInr = Math.max(
    0,
    rawUncappedTotalInr - result.total_benefit_inr
  );
  const isInfeasible = result.solver_status === "INFEASIBLE";
  const allSchemes = [...result.optimal_bundle, ...result.excluded_schemes];
  const schemeDetails = allSchemes.map((s) => ({
    scheme: s.scheme,
    code: s.code,
    rawUncappedInr: Math.round(fobValueInr * (s.rate_pct / 100)),
    cappedPotentialInr: s.amount_inr,
    selected: s.eligible,
  }));
  return {
    result,
    rawUncappedTotalInr: isInfeasible ? 0 : rawUncappedTotalInr,
    capReductionInr: isInfeasible ? 0 : capReductionInr,
    infeasibilityReason: isInfeasible
      ? "Selected scheme combination violates statutory mutual exclusion constraints."
      : null,
    schemeDetails,
  };
}

function BenefitIQContent() {
  const { activeShipment } = useShipmentContext();
  const searchParams = useSearchParams();
  const autoRunParam = searchParams.get("run") === "1";

  const buildFromTwin = useCallback(
    (): WhatIfRequest => ({
      shipment_id: activeShipment?.shipment_id ?? "WHATIF-SIM",
      hs_code: activeShipment
        ? activeShipment.confirmed_hs8 ?? activeShipment.hs_code ?? ""
        : "61091000",
      dest_country: activeShipment?.destination_country || "DE",
      fob_value_inr: activeShipment ? activeShipment.fob_value_inr : 5000000,
      quantity: activeShipment ? activeShipment.quantity : 5000,
      shipment_date:
        activeShipment?.shipment_date ??
        new Date().toISOString().slice(0, 10),
      use_advance_authorisation:
        activeShipment?.input_sourcing?.toLowerCase().includes("aa") ?? false,
      forced_schemes: null,
    }),
    [activeShipment]
  );

  const [params, setParams] = useState<WhatIfRequest>(buildFromTwin);
  const [liveOutput, setLiveOutput] =
    useState<BenefitIQSimulationOutput | null>(null);
  const [baselineResult, setBaselineResult] = useState<number | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [apiDone, setApiDone] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [verifiedTotal, setVerifiedTotal] = useState<number | null>(null);
  const [revealKey, setRevealKey] = useState(0);

  const inFlightRef = useRef(false);
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    setParams(buildFromTwin());
  }, [buildFromTwin]);

  const simulation = liveOutput;

  const triggerCalculation = useCallback(
    async (reqParams: WhatIfRequest, showOverlay: boolean) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setApiDone(false);
      setApiError(null);
      setVerifiedTotal(null);
      if (showOverlay) {
        setOverlayOpen(true);
      }

      try {
        const res = await api.whatIfBenefits(reqParams);
        const output = toSimulationOutput(res, reqParams.fob_value_inr);
        setLiveOutput(output);
        setVerifiedTotal(res.total_benefit_inr);
        setApiDone(true);
      } catch (err) {
        if (err instanceof ApiError) {
          setApiError(err.detail);
        } else {
          setApiError(
            "Incentive calculation service is unreachable. Verify backend connectivity and retry."
          );
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    []
  );

  // Trigger cinematic calculation on entry via "Continue to Incentive Calculator" (?run=1)
  useEffect(() => {
    if (autoRunParam && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      triggerCalculation(params, true);
    }
  }, [autoRunParam, params, triggerCalculation]);

  // Keep live API results synced cleanly when user adjusts What-If controls
  useEffect(() => {
    if (overlayOpen) return;
    if (!params.hs_code) {
      setLiveOutput(null);
      return;
    }
    let cancelled = false;
    setApiError(null);
    api
      .whatIfBenefits(params)
      .then((res) => {
        if (!cancelled) {
          setLiveOutput(toSimulationOutput(res, params.fob_value_inr));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLiveOutput(null);
          setApiError(
            err instanceof ApiError
              ? err.detail
              : "Could not calculate export incentives from backend."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [params, overlayOpen]);

  // Fetch authoritative confirmed shipment baseline from backend
  useEffect(() => {
    if (!activeShipment?.hs_confirmed || !activeShipment.confirmed_hs8) {
      setBaselineResult(null);
      return;
    }
    let cancelled = false;
    api
      .evaluateBenefits(activeShipment.shipment_id)
      .then((res) => {
        if (!cancelled) {
          setBaselineResult(res.total_benefit_inr);
        }
      })
      .catch(() => {
        if (!cancelled) setBaselineResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeShipment?.shipment_id,
    activeShipment?.hs_confirmed,
    activeShipment?.confirmed_hs8,
    activeShipment?.fob_value_inr,
    activeShipment?.quantity,
    activeShipment?.shipment_date,
    activeShipment?.destination_country,
  ]);

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  return (
    <WorkflowGateGuard stage="benefitiq">
      <div className="space-y-6">
        <CalculationEngineOverlay
        open={overlayOpen}
        shipmentId={params.shipment_id ?? "WHATIF-SIM"}
        exporterName={activeShipment?.exporter_name ?? "PRAMAAN Exporter"}
        destination={params.dest_country ?? "DE"}
        hsCode={params.hs_code}
        fobValueInr={params.fob_value_inr}
        quantity={params.quantity ?? 1}
        apiDone={apiDone}
        verifiedTotalInr={verifiedTotal}
        error={apiError}
        onComplete={() => {
          setOverlayOpen(false);
          setRevealKey((k) => k + 1);
        }}
        onRetry={() => triggerCalculation(params, true)}
        onDismissError={() => {
          setOverlayOpen(false);
          setApiError(null);
        }}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 05
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Incentive Calculator
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Calculate eligible export incentives (RoSCTL, RoDTEP, and Duty
            Drawback) with automatic per-unit cap limits and scheme exclusion
            rules applied.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/rulepulse">
            <span>Continue to Policy Updates</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {hsNotConfirmed && (
        <Card className="border-amber-500/30 bg-[#091020]">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Lock className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
              <div>
                <p className="text-sm font-medium text-amber-200">
                  HS Code Not Confirmed Yet
                </p>
                <p className="text-xs text-slate-400">
                  Previewing an interactive estimate below. Confirm your 8-digit
                  HS code in the HS Code Gate to lock your shipment baseline.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">Confirm HS Code</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {apiError && (
        <Card className="border-red-500/35 bg-red-950/25">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-red-200">
            <span>{apiError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void triggerCalculation(params, false)}
            >
              Retry Calculation
            </Button>
          </CardContent>
        </Card>
      )}

      {simulation ? (
        <>
          <div
            key={`reveal-top-${revealKey}`}
            className={revealKey > 0 ? "animate-pramaan-reveal" : undefined}
          >
            <IncentiveBreakdown
              simulation={simulation}
              baselineTotalInr={baselineResult}
              fobValueInr={params.fob_value_inr}
              revealKey={revealKey}
            />
          </div>

          <div
            key={`reveal-grid-${revealKey}`}
            style={revealKey > 0 ? { animationDelay: "120ms" } : undefined}
            className={`grid gap-6 xl:grid-cols-12 ${
              revealKey > 0 ? "animate-pramaan-reveal" : ""
            }`}
          >
            <div className="xl:col-span-5">
              <IncentiveChart simulation={simulation} />
            </div>
            <div className="xl:col-span-7">
              <SchemeEligibilityTable result={simulation.result} />
            </div>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-400">
            {!params.hs_code
              ? "Confirm or select an 8-digit HS code to compute eligible incentives."
              : apiError
              ? "Waiting for live solver retry..."
              : "Computing incentive optimization from backend BenefitIQ engine..."}
          </CardContent>
        </Card>
      )}

      <WhatIfControls
        params={params}
        onChange={setParams}
        onResetToBaseline={() => setParams(buildFromTwin())}
        hasActiveBaseline={Boolean(activeShipment?.hs_confirmed)}
      />
      </div>
    </WorkflowGateGuard>
  );
}

export default function BenefitIQPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-400">Loading Incentive Calculator...</div>}>
      <BenefitIQContent />
    </Suspense>
  );
}
