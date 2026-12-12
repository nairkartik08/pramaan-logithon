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
import { AlertCircle, ArrowRight, Lock } from "lucide-react";

import { CalculationEngineOverlay } from "@/components/benefitiq/calculation-engine-overlay";
import { IncentiveBreakdown } from "@/components/benefitiq/incentive-breakdown";
import { IncentiveChart } from "@/components/benefitiq/incentive-chart";
import { SchemeEligibilityTable } from "@/components/benefitiq/scheme-eligibility-table";
import { WhatIfControls } from "@/components/benefitiq/what-if-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import type { BenefitIQSimulationOutput } from "@/lib/benefitiq-mock";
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
      hs_code: activeShipment?.confirmed_hs8 ?? "61091000",
      dest_country: activeShipment?.destination_country ?? "DE",
      fob_value_inr:
        activeShipment && activeShipment.fob_value_inr > 0
          ? activeShipment.fob_value_inr
          : 5000000,
      quantity:
        activeShipment && activeShipment.quantity > 0
          ? activeShipment.quantity
          : 5000,
      shipment_date: activeShipment?.shipment_date ?? new Date().toISOString().slice(0, 10),
      use_advance_authorisation:
        activeShipment?.input_sourcing?.toLowerCase().includes("aa") ?? false,
      forced_schemes: null,
      exporter_category: activeShipment?.exporter_type ?? null,
      input_sourcing: activeShipment?.input_sourcing ?? null,
      quantity_uqc: activeShipment?.unit ?? null,
    }),
    [activeShipment]
  );

  const [params, setParams] = useState<WhatIfRequest>(buildFromTwin);
  const [liveOutput, setLiveOutput] =
    useState<BenefitIQSimulationOutput | null>(null);
  const [baselineTotalInr, setBaselineTotalInr] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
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

  // Fetch authoritative baseline from /api/benefits/evaluate/{shipment_id}
  useEffect(() => {
    if (!activeShipment?.hs_confirmed || !activeShipment.shipment_id) {
      setBaselineTotalInr(null);
      return;
    }
    let cancelled = false;
    api
      .evaluateBenefits(activeShipment.shipment_id)
      .then((res) => {
        if (!cancelled) {
          setBaselineTotalInr(res.total_benefit_inr);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBaselineTotalInr(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeShipment?.shipment_id, activeShipment?.hs_confirmed]);

  const emptyOfflineSimulation = useMemo<BenefitIQSimulationOutput>(
    () => ({
      result: {
        shipment_id: params.shipment_id ?? "WHATIF-SIM",
        total_benefit_inr: 0,
        optimal_bundle: [],
        excluded_schemes: [],
        solver_status: isOffline ? "OFFLINE_ESTIMATE" : "PENDING",
        rule_snapshot_id: "unavailable",
        calculation_verification_status: "demo_estimate",
        verification_warnings: apiError ? [apiError] : [],
      },
      rawUncappedTotalInr: 0,
      capReductionInr: 0,
      infeasibilityReason: null,
      schemeDetails: [],
    }),
    [params.shipment_id, isOffline, apiError]
  );

  const simulation = liveOutput ?? emptyOfflineSimulation;

  const triggerCalculation = useCallback(
    async (reqParams: WhatIfRequest, showOverlay: boolean) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsLoading(true);
      setIsOffline(false);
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
        setVerifiedTotal(
          res.calculation_verification_status === "verified" ? res.total_benefit_inr : null
        );
        setApiDone(true);
      } catch (err) {
        setLiveOutput(null);
        setVerifiedTotal(null);
        if (err instanceof ApiError) {
          setApiError(`API ${err.status}: ${err.detail}`);
        } else {
          setIsOffline(true);
          setApiError(
            "OFFLINE_ESTIMATE: Backend BenefitIQ service is unreachable. Cannot verify incentive amounts."
          );
        }
        setApiDone(true);
      } finally {
        setIsLoading(false);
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

  // Keep live API results synced when user adjusts What-If controls (no silent mock fallback)
  useEffect(() => {
    if (overlayOpen) return;
    let cancelled = false;
    setIsLoading(true);
    setApiError(null);
    setIsOffline(false);
    api
      .whatIfBenefits(params)
      .then((res) => {
        if (!cancelled) {
          setLiveOutput(toSimulationOutput(res, params.fob_value_inr));
          setVerifiedTotal(
            res.calculation_verification_status === "verified" ? res.total_benefit_inr : null
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLiveOutput(null);
          setVerifiedTotal(null);
          if (err instanceof ApiError) {
            setApiError(`API ${err.status}: ${err.detail}`);
          } else {
            setIsOffline(true);
            setApiError(
              "OFFLINE_ESTIMATE: Backend BenefitIQ service is unreachable. Cannot verify incentive amounts."
            );
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params, overlayOpen]);

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  return (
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
              Step 04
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
          <Link href="/document-dna">
            <span>Continue to Document Check</span>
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

      {isLoading && (
        <div
          role="status"
          className="rounded-lg border border-[#1864FF]/30 bg-[#091020] px-4 py-3 text-xs text-[#93C5FD]"
        >
          Calculating optimal scheme bundle from BenefitIQ backend...
        </div>
      )}

      {(apiError || isOffline) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-[#091020] px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
          <span>{apiError}</span>
        </div>
      )}

      <div
        key={`reveal-top-${revealKey}`}
        className={revealKey > 0 ? "animate-pramaan-reveal" : undefined}
      >
        <IncentiveBreakdown
          simulation={simulation}
          baselineTotalInr={baselineTotalInr}
          fobValueInr={params.fob_value_inr}
          revealKey={revealKey}
          isOfflineEstimate={isOffline}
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

      <WhatIfControls
        params={params}
        onChange={setParams}
        onResetToBaseline={() => setParams(buildFromTwin())}
        hasActiveBaseline={Boolean(activeShipment?.hs_confirmed)}
      />
    </div>
  );
}

export default function BenefitIQPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-400">Loading Incentive Calculator...</div>}>
      <BenefitIQContent />
    </Suspense>
  );
}
