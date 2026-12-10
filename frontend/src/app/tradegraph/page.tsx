"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Lock } from "lucide-react";

import { MarketRouteTable } from "@/components/tradegraph/market-route-table";
import { RuleCitationCard } from "@/components/tradegraph/rule-citation-card";
import { TradeGraphCanvas } from "@/components/tradegraph/trade-graph-canvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import {
  buildMockMarketRouteCompare,
  buildMockTradeGraph,
  HS_PRESET_OPTIONS,
} from "@/lib/tradegraph-mock";

export default function TradeGraphPage() {
  const { activeShipment } = useShipmentContext();

  const initialHs = activeShipment?.confirmed_hs8 ?? "61091000";
  const initialDest = (
    activeShipment?.destination_country === "AE" ||
    activeShipment?.destination_country === "US"
      ? activeShipment.destination_country
      : "DE"
  ) as "DE" | "AE" | "US";
  const initialDate = activeShipment?.shipment_date ?? "2026-12-18";

  const [hsCode, setHsCode] = useState(initialHs);
  const [destCountry, setDestCountry] = useState<"DE" | "AE" | "US">(
    initialDest
  );
  const [shipmentDate, setShipmentDate] = useState(initialDate);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  useEffect(() => {
    if (activeShipment?.confirmed_hs8) {
      setHsCode(activeShipment.confirmed_hs8);
    }
    if (
      activeShipment?.destination_country === "DE" ||
      activeShipment?.destination_country === "AE" ||
      activeShipment?.destination_country === "US"
    ) {
      setDestCountry(activeShipment.destination_country);
    }
    if (activeShipment?.shipment_date) {
      setShipmentDate(activeShipment.shipment_date);
    }
  }, [
    activeShipment?.shipment_id,
    activeShipment?.confirmed_hs8,
    activeShipment?.destination_country,
    activeShipment?.shipment_date,
  ]);

  const graph = useMemo(
    () => buildMockTradeGraph(hsCode, destCountry, shipmentDate),
    [hsCode, destCountry, shipmentDate]
  );

  const comparison = useMemo(
    () => buildMockMarketRouteCompare(hsCode, shipmentDate),
    [hsCode, shipmentDate]
  );

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace 03
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Temporal Graph Mock
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            TradeGraph &amp; MarketRoute
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Traverse the temporal policy graph filtered against{" "}
            <code className="font-mono text-xs text-slate-200">
              shipment_date
            </code>
            , inspect verified statutory citations, and compare DE, AE, and US
            destination obligations side-by-side.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/benefitiq">
            <span>Proceed to BenefitIQ</span>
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
                  Previewing seeded TradeGraph data below. Confirm an 8-digit HS
                  code in HS Intelligence to lock your shipment assessment.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">Go to HS Intelligence</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Temporal & Corridor Control Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-4 p-5">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="tg-hs-select"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                ITC-HS-8 Tariff Line
              </label>
              <select
                id="tg-hs-select"
                value={hsCode}
                onChange={(e) => {
                  setHsCode(e.target.value);
                  setSelectedRuleId(null);
                }}
                className="h-10 rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              >
                {HS_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.hs_code} value={opt.hs_code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="tg-dest-select"
                className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                Destination Market
              </label>
              <select
                id="tg-dest-select"
                value={destCountry}
                onChange={(e) =>
                  setDestCountry(e.target.value as "DE" | "AE" | "US")
                }
                className="h-10 rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              >
                <option value="DE">DE · Germany (EU)</option>
                <option value="AE">AE · UAE (CEPA)</option>
                <option value="US">US · United States (MFN)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="tg-date-input"
                className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-slate-400"
              >
                <Calendar className="h-3 w-3 text-[#FF6B1A]" />
                <span>Shipment Date (Expiry Cliff)</span>
              </label>
              <input
                id="tg-date-input"
                type="date"
                value={shipmentDate}
                onChange={(e) => setShipmentDate(e.target.value)}
                className="h-10 rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Policy Window Test:
            </span>
            <Button
              type="button"
              size="sm"
              variant={shipmentDate === "2026-12-18" ? "cobalt" : "outline"}
              onClick={() => setShipmentDate("2026-12-18")}
            >
              2026-12-18 (Active)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={shipmentDate === "2027-01-05" ? "destructive" : "outline"}
              onClick={() => setShipmentDate("2027-01-05")}
            >
              2027-01-05 (Post-Expiry)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* React Flow TradeGraph + Citation Cards */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <TradeGraphCanvas
            graph={graph}
            selectedRuleId={selectedRuleId}
            onSelectRule={setSelectedRuleId}
          />
        </div>
        <div className="xl:col-span-5">
          <RuleCitationCard
            activeRules={graph.meta.active_rules}
            expiredRules={graph.meta.expired_rules}
            shipmentDate={shipmentDate}
            selectedRuleId={selectedRuleId}
            onSelectRule={setSelectedRuleId}
          />
        </div>
      </div>

      {/* MarketRoute Side-by-Side Comparison */}
      <MarketRouteTable
        comparison={comparison}
        selectedDest={destCountry}
        onSelectDest={setDestCountry}
      />
    </div>
  );
}
