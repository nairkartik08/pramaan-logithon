"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Building2, Calendar, Lock, Network } from "lucide-react";

import { ImportEligibilityCard } from "@/components/tradegraph/import-eligibility-card";
import { MarketRouteTable } from "@/components/tradegraph/market-route-table";
import { RuleCitationCard } from "@/components/tradegraph/rule-citation-card";
import { TradeGraphCanvas } from "@/components/tradegraph/trade-graph-canvas";
import { WorkflowGateGuard } from "@/components/layout/workflow-gate-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import type {
  ExporterShipmentSummary,
  ExporterSummary,
  ExporterTradeGraphResponse,
  ImportEligibilityResponse,
  MarketRouteCompareResponse,
  RegisteredCountryItem,
  TradeGraphResponse,
} from "@/types/pramaan";

const SUPPORTED_MARKETS = [
  { code: "DE", label: "DE · Germany (EU)" },
  { code: "AE", label: "AE · UAE (CEPA)" },
  { code: "US", label: "US · United States (MFN)" },
  { code: "AU", label: "AU · Australia (ECTA)" },
  { code: "GB", label: "GB · United Kingdom" },
  { code: "SG", label: "SG · Singapore" },
  { code: "JP", label: "JP · Japan" },
];

function addDaysIso(baseDate: string, days: number): string {
  const dt = new Date(`${baseDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return baseDate;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export default function TradeGraphPage() {
  const { activeShipment, recentShipments, hsCandidates, hydrated, setActiveShipment } = useShipmentContext();

  const suggestedHs =
    hsCandidates[0]?.hs_code ?? activeShipment?.hs_code ?? "";
  const initialHs =
    (activeShipment?.hs_confirmed ? activeShipment.confirmed_hs8 : null) ??
    suggestedHs;
  const initialDest = (activeShipment?.destination_country ?? "").toUpperCase();
  const initialDate = activeShipment?.shipment_date ?? "";

  const [exporters, setExporters] = useState<ExporterSummary[]>([]);
  const [selectedExporterId, setSelectedExporterId] = useState<string>("EXP-TIRUPUR-01");
  const [shipments, setShipments] = useState<ExporterShipmentSummary[]>([]);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>("");

  const [hsCode, setHsCode] = useState(initialHs);
  const [destCountry, setDestCountry] = useState<string>(initialDest);
  const [shipmentDate, setShipmentDate] = useState(initialDate);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [graph, setGraph] = useState<TradeGraphResponse | null>(null);
  const [comparison, setComparison] =
    useState<MarketRouteCompareResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [liveGraph, setLiveGraph] = useState<ExporterTradeGraphResponse | null>(null);
  const [liveCompare, setLiveCompare] = useState<MarketRouteCompareResponse | null>(null);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [importEligibility, setImportEligibility] =
    useState<ImportEligibilityResponse | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importRefreshTick, setImportRefreshTick] = useState(0);
  const [forceImportRefresh, setForceImportRefresh] = useState(false);
  const [registeredCountries, setRegisteredCountries] = useState<RegisteredCountryItem[]>([]);
  const activeShipmentIdRef = useRef<string | undefined>(activeShipment?.shipment_id);
  useEffect(() => {
    activeShipmentIdRef.current = activeShipment?.shipment_id;
  }, [activeShipment?.shipment_id]);

  // Load exporters and dynamic country registry on mount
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
    api
      .listRegisteredCountries()
      .then((res) => {
        if (res.countries.length > 0) {
          setRegisteredCountries(res.countries);
        }
      })
      .catch(() => {
        // Fallback to SUPPORTED_MARKETS
      });
  }, []);

  // Load exporter-scoped shipments when logged-in exporter changes (only after hydration and if no activeShipment)
  useEffect(() => {
    if (!hydrated || !selectedExporterId) return;
    let cancelled = false;
    api
      .listExporterShipments(selectedExporterId)
      .then((res) => {
        if (cancelled) return;
        setShipments(res.shipments);
        // Never overwrite an active shipment hydrated from ShipmentContext
        if (activeShipmentIdRef.current) {
          return;
        }
        const first = res.shipments[0];
        if (first) {
          setSelectedShipmentId(first.shipment_id);
          if (first.hs_code) setHsCode(first.hs_code);
          if (first.destination_country) {
            setDestCountry(first.destination_country.toUpperCase());
          }
          if (first.shipment_date) setShipmentDate(first.shipment_date);
        } else {
          setSelectedShipmentId("");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setShipments([]);
        if (!activeShipmentIdRef.current) {
          setSelectedShipmentId("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedExporterId, hydrated]);

  // Sync with activeShipment and immediately invalidate stale graph/compliance state
  useEffect(() => {
    if (!hydrated) return;
    const nextHs =
      (activeShipment?.hs_confirmed ? activeShipment.confirmed_hs8 : null) ||
      hsCandidates[0]?.hs_code ||
      activeShipment?.hs_code ||
      "";
    setHsCode(nextHs);
    if (activeShipment?.destination_country) {
      setDestCountry(activeShipment.destination_country.toUpperCase());
    }
    if (activeShipment?.shipment_date) {
      setShipmentDate(activeShipment.shipment_date);
    }
    if (activeShipment?.shipment_id) {
      setSelectedShipmentId(activeShipment.shipment_id);
    }
    // Clear stale graph & compliance data whenever active shipment or destination changes
    setLiveGraph(null);
    setGraph(null);
    setImportEligibility(null);
    setForceImportRefresh(true);
  }, [
    hydrated,
    activeShipment?.shipment_id,
    activeShipment?.hs_confirmed,
    activeShipment?.confirmed_hs8,
    activeShipment?.hs_code,
    activeShipment?.destination_country,
    activeShipment?.shipment_date,
    activeShipment?.product_description,
    activeShipment?.fob_value,
    hsCandidates,
  ]);

  useEffect(() => {
    if (!hsCode || !destCountry || !shipmentDate) {
      setGraph(null);
      setComparison(null);
      setLiveGraph(null);
      setLiveCompare(null);
      setRouteError(null);
      setGraphError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setRouteError(null);
    setGraphError(null);
    setSelectedRuleId(null);

    const compareDestinations = Array.from(
      new Set(["DE", "AE", "US", destCountry.toUpperCase()])
    );
    const activeExporter = exporters.find((e) => e.exporter_id === selectedExporterId);
    const exporterCategory = activeShipment?.exporter_type ?? activeExporter?.exporter_category;
    const originCountry = activeShipment?.origin_country ?? "IN";
    const originCountryVerified = activeShipment?.origin_country_verified ?? true;
    const isExporterOwnedShipment = shipments.some((s) => s.shipment_id === selectedShipmentId);

    void Promise.all([
      selectedExporterId && (!selectedShipmentId || isExporterOwnedShipment)
        ? api.getExporterTradeGraph({
            exporterId: selectedExporterId,
            shipmentId: isExporterOwnedShipment ? selectedShipmentId : undefined,
            hsCode,
            destCountry,
            shipmentDate,
            originCountry,
            originCountryVerified,
          })
        : Promise.resolve(null),
      api.getTradeGraph(hsCode, destCountry, shipmentDate, {
        exporterCategory,
        originCountry,
        originCountryVerified,
        shipmentId: selectedShipmentId || activeShipment?.shipment_id,
      }),
      api.compareMarketRoutes(hsCode, shipmentDate, {
        exporterCategory,
        originCountry,
        originCountryVerified,
        destinations: compareDestinations,
      }),
    ])
      .then(([exporterGraphResp, graphResponse, comparisonResponse]) => {
        if (cancelled) return;
        setLiveGraph(exporterGraphResp);
        setLiveCompare(comparisonResponse);
        // When viewing a user-created activeShipment not in the 3 demo exporters, prefer graphResponse for exact HS/destination
        setGraph(
          isExporterOwnedShipment && exporterGraphResp
            ? (exporterGraphResp as unknown as TradeGraphResponse)
            : graphResponse
        );
        setComparison(comparisonResponse);
      })
      .catch((err) => {
        if (cancelled) return;
        setGraph(null);
        setComparison(null);
        setLiveGraph(null);
        setLiveCompare(null);
        const msg =
          err instanceof ApiError
            ? `API ${err.status}: ${err.detail}`
            : "Could not reach the MarketRoute service. Check that the backend server is running.";
        setRouteError(msg);
        setGraphError(msg);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    hsCode,
    destCountry,
    shipmentDate,
    selectedExporterId,
    selectedShipmentId,
    exporters,
    activeShipment?.exporter_type,
    activeShipment?.origin_country,
    activeShipment?.origin_country_verified,
    shipments,
  ]);

  // Live Destination-Country Import Eligibility check
  useEffect(() => {
    if (!hsCode || !destCountry || !shipmentDate) {
      setImportEligibility(null);
      setImportError(null);
      return;
    }
    let cancelled = false;
    setImportLoading(true);
    setImportError(null);

    api
      .getImportEligibility({
        destCountry,
        shipmentId: activeShipment?.hs_confirmed ? activeShipment.shipment_id : undefined,
        hsCode,
        productDescription: activeShipment?.product_description ?? undefined,
        originCountry: activeShipment?.origin_country ?? "IN",
        shipmentDate,
        forceRefresh: forceImportRefresh,
      })
      .then((res) => {
        if (!cancelled) {
          setImportEligibility(res);
          setForceImportRefresh(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setImportEligibility(null);
          setImportError(
            err instanceof ApiError
              ? `Import Eligibility ${err.status}: ${err.detail}`
              : "Failed to check destination-country import eligibility."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setImportLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    hsCode,
    destCountry,
    shipmentDate,
    activeShipment?.hs_confirmed,
    activeShipment?.shipment_id,
    activeShipment?.product_description,
    activeShipment?.origin_country,
    activeShipment?.source_documents?.length,
    importRefreshTick,
  ]);

  const hsNotConfirmed = !activeShipment?.hs_confirmed;

  const combinedShipments: ExporterShipmentSummary[] = [
    ...(activeShipment
      ? [{
          shipment_id: activeShipment.shipment_id,
          exporter_id: selectedExporterId,
          exporter_name: "Active Exporter",
          hs_code: (activeShipment.hs_confirmed ? activeShipment.confirmed_hs8 : activeShipment.hs_code) ?? hsCode,
          destination_country: activeShipment.destination_country ?? destCountry,
          shipment_date: activeShipment.shipment_date ?? shipmentDate,
          status: activeShipment.hs_confirmed ? "confirmed" : "draft",
        }]
      : []),
    ...recentShipments
      .filter((r) => r.shipment_id !== activeShipment?.shipment_id)
      .map((r) => ({
        shipment_id: r.shipment_id,
        exporter_id: selectedExporterId,
        exporter_name: "Saved Shipment",
        hs_code: (r.hs_confirmed ? r.confirmed_hs8 : r.hs_code) ?? "",
        destination_country: r.destination_country ?? "",
        shipment_date: r.shipment_date ?? "",
        status: r.hs_confirmed ? "confirmed" : "draft",
      })),
    ...shipments.filter(
      (s) =>
        s.shipment_id !== activeShipment?.shipment_id &&
        !recentShipments.some((r) => r.shipment_id === s.shipment_id)
    ),
  ];

  return (
    <WorkflowGateGuard stage="tradegraph">
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue" className="font-mono">
                Step 04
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
                  Confirm your 8-digit HS code in the HS Code Gate before
                  fetching shipment-specific rules.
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
          className="flex items-center gap-2.5 rounded-lg border border-[#1864FF]/30 bg-[#091020] px-4 py-3 text-xs text-[#93C5FD]"
        >
          <span>Loading live route and policy data...</span>
        </div>
      )}

      {(routeError || graphError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
          <span>{routeError || graphError}</span>
        </div>
      )}

      {!isLoading && !routeError && (!hsCode || !destCountry || !shipmentDate) && (
        <Card className="border-dashed bg-[#050912]">
          <CardContent className="p-5 text-xs text-slate-400">
            Confirm a shipment HS code and ensure the shipment destination and
            date are available before loading MarketRoute data.
          </CardContent>
        </Card>
      )}

      {/* React Flow TradeGraph + Citation Cards */}
      {graph && comparison && (
        <>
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
                excludedRules={graph.meta.excluded_rules}
                supersededRules={graph.meta.superseded_rules}
                conflictingPairs={graph.meta.conflicting_pairs}
                shipmentDate={shipmentDate}
                selectedRuleId={selectedRuleId}
                onSelectRule={setSelectedRuleId}
              />
            </div>
          </div>

          {/* Country-Based Scheme Applicability */}
          {graph.meta.country_scheme_applicability &&
            graph.meta.country_scheme_applicability.length > 0 && (
              <Card>
                <CardContent className="p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[#F8FAFC]">
                        Scheme Applicability in {destCountry} (Country Regulations)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Evaluated for HS {hsCode} under {destCountry} market regulations, FTA Rules of Origin, and exporter eligibility.
                      </p>
                    </div>
                    <Badge variant="outline" className="font-mono">
                      {hsNotConfirmed ? "Suggested HS Preview" : "Confirmed HS8"}
                    </Badge>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {graph.meta.country_scheme_applicability.map((item) => (
                      <div
                        key={item.scheme}
                        className="rounded-lg border border-border bg-[#020408] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#F8FAFC]">
                            {item.scheme}
                          </span>
                          <Badge
                            variant={item.applicable ? "emerald" : "amber"}
                            className="font-mono"
                          >
                            {item.applicable ? "Applicable" : "Not Applicable"}
                          </Badge>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-slate-400">
                          {item.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

          {/* Destination-Country Import Eligibility */}
          <ImportEligibilityCard
            data={importEligibility}
            isLoading={importLoading}
            error={importError}
            onSourcesChanged={() => {
              setForceImportRefresh(true);
              setImportRefreshTick((t) => t + 1);
            }}
            onRefresh={() => {
              setForceImportRefresh(true);
              setImportRefreshTick((t) => t + 1);
            }}
          />

          {/* MarketRoute Side-by-Side Comparison */}
          <MarketRouteTable
            comparison={liveCompare ?? comparison}
            selectedDest={destCountry}
            onSelectDest={(dest) => setDestCountry(dest)}
            uploadedDocTypes={(activeShipment?.source_documents ?? []).map((d) =>
              d.doc_type.replace(/_/g, " ")
            )}
          />
        </>
      )}
      </div>
    </WorkflowGateGuard>
  );
}
