"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Calendar, Lock, Network } from "lucide-react";

import { MarketRouteTable } from "@/components/tradegraph/market-route-table";
import { RuleCitationCard } from "@/components/tradegraph/rule-citation-card";
import { TradeGraphCanvas } from "@/components/tradegraph/trade-graph-canvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api } from "@/lib/api";
import {
  buildMockMarketRouteCompare,
  buildMockTradeGraph,
  HS_PRESET_OPTIONS,
  type ExtendedTradeGraphResponse,
} from "@/lib/tradegraph-mock";
import type {
  ExporterShipmentSummary,
  ExporterSummary,
  ExporterTradeGraphResponse,
  MarketRouteCompareResponse,
} from "@/types/pramaan";

const EXTRA_HS_OPTIONS = [
  ...HS_PRESET_OPTIONS,
  { hs_code: "52094200", label: "52094200 · Denim Fabric (RoDTEP)" },
  { hs_code: "10063012", label: "10063012 · Basmati Rice (RoDTEP)" },
  { hs_code: "09041130", label: "09041130 · Black Pepper Garbled (RoDTEP)" },
];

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

  const [exporters, setExporters] = useState<ExporterSummary[]>([]);
  const [selectedExporterId, setSelectedExporterId] = useState<string>("EXP-TIRUPUR-01");
  const [shipments, setShipments] = useState<ExporterShipmentSummary[]>([]);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>("");

  const [hsCode, setHsCode] = useState(initialHs);
  const [destCountry, setDestCountry] = useState<"DE" | "AE" | "US">(initialDest);
  const [shipmentDate, setShipmentDate] = useState(initialDate);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  const [liveGraph, setLiveGraph] = useState<ExporterTradeGraphResponse | null>(null);
  const [liveCompare, setLiveCompare] = useState<MarketRouteCompareResponse | null>(null);
  const [graphError, setGraphError] = useState<string | null>(null);

  // Load exporters on mount
  useEffect(() => {
    api
      .listExporters()
      .then((res) => {
        if (res.exporters.length > 0) {
          setExporters(res.exporters);
        }
      })
      .catch(() => {
        // Offline fallback handled below
      });
  }, []);

  // Load exporter-scoped shipments when logged-in exporter changes
  useEffect(() => {
    if (!selectedExporterId) return;
    api
      .listExporterShipments(selectedExporterId)
      .then((res) => {
        setShipments(res.shipments);
        const first = res.shipments[0];
        if (first) {
          setSelectedShipmentId(first.shipment_id);
          if (first.hs_code) setHsCode(first.hs_code);
          if (
            first.destination_country === "DE" ||
            first.destination_country === "AE" ||
            first.destination_country === "US"
          ) {
            setDestCountry(first.destination_country);
          }
          if (first.shipment_date) setShipmentDate(first.shipment_date);
        } else {
          setSelectedShipmentId("");
        }
      })
      .catch(() => {
        setShipments([]);
        setSelectedShipmentId("");
      });
  }, [selectedExporterId]);

  // Sync with activeShipment from HS Intelligence if set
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

  // Fetch dynamic exporter- and shipment-scoped subgraph from centralized backend graph
  useEffect(() => {
    let cancelled = false;
    setGraphError(null);
    api
      .getExporterTradeGraph({
        exporterId: selectedExporterId,
        shipmentId: selectedShipmentId || null,
        hsCode,
        destCountry,
        shipmentDate,
      })
      .then((res) => {
        if (!cancelled) setLiveGraph(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setLiveGraph(null);
          setGraphError(err instanceof Error ? err.message : null);
        }
      });

    api
      .compareMarketRoutes(hsCode, shipmentDate)
      .then((res) => {
        if (!cancelled) setLiveCompare(res);
      })
      .catch(() => {
        if (!cancelled) setLiveCompare(null);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedExporterId, selectedShipmentId, hsCode, destCountry, shipmentDate]);

  const fallbackGraph = useMemo(
    () => buildMockTradeGraph(hsCode, destCountry, shipmentDate),
    [hsCode, destCountry, shipmentDate]
  );

  const graph = useMemo<ExtendedTradeGraphResponse>(() => {
    if (!liveGraph) return fallbackGraph;
    return {
      nodes: liveGraph.nodes.map((n) => ({
        id: n.id,
        type: n.type as ExtendedTradeGraphResponse["nodes"][number]["type"],
        position: n.position,
        data: {
          label: String(n.data.label ?? n.id),
          sublabel: n.data.sublabel ? String(n.data.sublabel) : undefined,
          status: (n.data.status as "active" | "expired" | undefined) ?? undefined,
          rule_id: n.data.rule_id ? String(n.data.rule_id) : undefined,
          rate_pct: typeof n.data.rate_pct === "number" ? n.data.rate_pct : undefined,
          notification_no: n.data.notification_no
            ? String(n.data.notification_no)
            : undefined,
        },
      })),
      edges: liveGraph.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        edgeType: (e.label === "EXPIRED_FOR"
          ? "EXPIRED"
          : e.label) as ExtendedTradeGraphResponse["edges"][number]["edgeType"],
        animated: e.label === "ELIGIBLE_FOR" || e.label === "APPLIES_IN",
      })),
      meta: {
        hs_code: liveGraph.meta.hs_code,
        dest_country: liveGraph.meta.dest_country,
        shipment_date: liveGraph.meta.shipment_date,
        rule_snapshot_id: liveGraph.meta.rule_snapshot_id,
        active_rules: liveGraph.meta.active_rules,
        expired_rules: liveGraph.meta.expired_rules,
      },
    };
  }, [liveGraph, fallbackGraph]);

  const comparison = useMemo(
    () => liveCompare ?? buildMockMarketRouteCompare(hsCode, shipmentDate),
    [liveCompare, hsCode, shipmentDate]
  );

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 03
            </Badge>
            {liveGraph ? (
              <Badge variant="emerald" className="font-mono">
                <Network className="h-3 w-3" />
                Shared Graph · {liveGraph.meta.shared_graph_stats.total_central_nodes} nodes
              </Badge>
            ) : (
              <Badge variant="outline" className="font-mono">
                Local Preview
              </Badge>
            )}
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Export Rules &amp; Market Comparison
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Centralized shared knowledge graph with dynamically filtered
            exporter- and shipment-specific policy views.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/benefitiq?run=1">
            <span>Continue to Incentive Calculator</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {hsNotConfirmed && !liveGraph && (
        <Card className="border-amber-500/30 bg-[#091020]">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Lock className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
              <div>
                <p className="text-sm font-medium text-amber-200">
                  HS Code Not Confirmed Yet
                </p>
                <p className="text-xs text-slate-400">
                  Showing sample rules below. Confirm your 8-digit HS code in
                  the HS Code Gate to lock rules for this shipment.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">Confirm HS Code</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Exporter, Shipment & Corridor Control Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-4 p-5">
          <div className="flex flex-wrap items-end gap-4">
            {exporters.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="tg-exporter-select"
                  className="flex items-center gap-1.5 font-mono text-xs text-slate-400"
                >
                  <Building2 className="h-3.5 w-3.5 text-purple-400" strokeWidth={1.5} />
                  <span>Logged-in Exporter</span>
                </label>
                <select
                  id="tg-exporter-select"
                  value={selectedExporterId}
                  onChange={(e) => {
                    setSelectedExporterId(e.target.value);
                    setSelectedRuleId(null);
                  }}
                  className="h-9 rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                >
                  {exporters.map((exp) => (
                    <option key={exp.exporter_id} value={exp.exporter_id}>
                      {exp.exporter_name} ({exp.exporter_category})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {shipments.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="tg-shipment-select"
                  className="block font-mono text-xs text-slate-400"
                >
                  Exporter Shipment
                </label>
                <select
                  id="tg-shipment-select"
                  value={selectedShipmentId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedShipmentId(id);
                    const found = shipments.find((s) => s.shipment_id === id);
                    if (found?.hs_code) setHsCode(found.hs_code);
                    if (
                      found?.destination_country === "DE" ||
                      found?.destination_country === "AE" ||
                      found?.destination_country === "US"
                    ) {
                      setDestCountry(found.destination_country);
                    }
                    if (found?.shipment_date) setShipmentDate(found.shipment_date);
                  }}
                  className="h-9 rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                >
                  {shipments.map((s) => (
                    <option key={s.shipment_id} value={s.shipment_id}>
                      {s.shipment_id} ({s.hs_code} → {s.destination_country})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="tg-hs-select"
                className="block font-mono text-xs text-slate-400"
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
                className="h-9 rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
              >
                {EXTRA_HS_OPTIONS.map((opt) => (
                  <option key={opt.hs_code} value={opt.hs_code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="tg-dest-select"
                className="block font-mono text-xs text-slate-400"
              >
                Destination Market
              </label>
              <select
                id="tg-dest-select"
                value={destCountry}
                onChange={(e) =>
                  setDestCountry(e.target.value as "DE" | "AE" | "US")
                }
                className="h-9 rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
              >
                <option value="DE">DE · Germany (EU)</option>
                <option value="AE">AE · UAE (CEPA)</option>
                <option value="US">US · United States (MFN)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="tg-date-input"
                className="flex items-center gap-1.5 font-mono text-xs text-slate-400"
              >
                <Calendar className="h-3.5 w-3.5 text-[#FF6B1A]" strokeWidth={1.5} />
                <span>Shipment Date (Expiry Cliff)</span>
              </label>
              <input
                id="tg-date-input"
                type="date"
                value={shipmentDate}
                onChange={(e) => setShipmentDate(e.target.value)}
                className="h-9 rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 tabular-nums focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-500">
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

      {graphError && (
        <p className="font-mono text-xs text-amber-300">
          Backend graph notice: {graphError} (showing local preview)
        </p>
      )}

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
