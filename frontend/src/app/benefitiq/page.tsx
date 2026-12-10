"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";

import { IncentiveBreakdown } from "@/components/benefitiq/incentive-breakdown";
import { IncentiveChart } from "@/components/benefitiq/incentive-chart";
import { SchemeEligibilityTable } from "@/components/benefitiq/scheme-eligibility-table";
import { WhatIfControls } from "@/components/benefitiq/what-if-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { mockRunBenefitIQ } from "@/lib/benefitiq-mock";
import type { WhatIfRequest } from "@/types/pramaan";

export default function BenefitIQPage() {
  const { activeShipment } = useShipmentContext();

  const buildFromTwin = (): WhatIfRequest => ({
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
    shipment_date: activeShipment?.shipment_date ?? "2026-12-18",
    use_advance_authorisation:
      activeShipment?.input_sourcing?.toLowerCase().includes("aa") ?? false,
    forced_schemes: null,
  });

  const [params, setParams] = useState<WhatIfRequest>(buildFromTwin);

  useEffect(() => {
    setParams(buildFromTwin());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeShipment?.shipment_id,
    activeShipment?.confirmed_hs8,
    activeShipment?.destination_country,
    activeShipment?.fob_value_inr,
    activeShipment?.quantity,
    activeShipment?.shipment_date,
  ]);

  const simulation = useMemo(() => mockRunBenefitIQ(params), [params]);

  const baselineResult = useMemo(() => {
    if (!activeShipment?.hs_confirmed || !activeShipment.confirmed_hs8) {
      return null;
    }
    return mockRunBenefitIQ({
      shipment_id: activeShipment.shipment_id,
      hs_code: activeShipment.confirmed_hs8,
      dest_country: activeShipment.destination_country,
      fob_value_inr: activeShipment.fob_value_inr,
      quantity: activeShipment.quantity,
      shipment_date: activeShipment.shipment_date,
      use_advance_authorisation:
        activeShipment.input_sourcing?.toLowerCase().includes("aa") ?? false,
      forced_schemes: null,
    }).result.total_benefit_inr;
  }, [activeShipment]);

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace 04
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Mock CP-SAT Solver
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            BenefitIQ &amp; What-If Simulator
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Deterministic incentive optimization enforcing statutory per-unit
            caps, temporal rule windows, Advance Authorisation overrides, and
            RoSCTL vs. RoDTEP mutual exclusions.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/document-dna">
            <span>Proceed to Document DNA</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {hsNotConfirmed && (
        <Card className="border-amber-500/35 bg-amber-500/8">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="text-sm font-semibold text-amber-200">
                  HS Confirmation Gate Pending on Active Shipment
                </p>
                <p className="text-xs text-amber-200/80">
                  Running interactive What-If preview below. Confirm an 8-digit
                  HS code in HS Intelligence to lock the official shipment
                  baseline.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">Go to HS Intelligence</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <WhatIfControls
        params={params}
        onChange={setParams}
        onResetToBaseline={() => setParams(buildFromTwin())}
        hasActiveBaseline={Boolean(activeShipment?.hs_confirmed)}
      />

      <IncentiveBreakdown
        simulation={simulation}
        baselineTotalInr={baselineResult}
        fobValueInr={params.fob_value_inr}
      />

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <IncentiveChart simulation={simulation} />
        </div>
        <div className="xl:col-span-7">
          <SchemeEligibilityTable result={simulation.result} />
        </div>
      </div>
    </div>
  );
}
