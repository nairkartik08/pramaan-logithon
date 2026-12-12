"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldX,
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
import { api, ApiError } from "@/lib/api";
import type {
  ExtractedTariffRecord,
  ImportEligibilityResponse,
  SourceStatusItem,
} from "@/types/pramaan";

interface ImportEligibilityCardProps {
  data: ImportEligibilityResponse | null;
  isLoading: boolean;
  error: string | null;
  onSourcesChanged: () => void;
  onRefresh?: () => void;
}

export function ImportEligibilityCard({
  data,
  isLoading,
  error,
  onSourcesChanged,
  onRefresh,
}: ImportEligibilityCardProps) {
  const [sources, setSources] = useState<SourceStatusItem[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourceMsg, setSourceMsg] = useState<string | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [records, setRecords] = useState<ExtractedTariffRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);

  const destCountry = data?.destination_country;
  const hsCode = data?.indian_hs_code;

  useEffect(() => {
    if (!destCountry) return;
    let cancelled = false;
    setSourcesLoading(true);
    api
      .getImportEligibilitySources(destCountry, true)
      .then((res) => {
        if (!cancelled) setSources(res.sources ?? []);
      })
      .catch(() => {
        if (!cancelled) setSources([]);
      })
      .finally(() => {
        if (!cancelled) setSourcesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [destCountry]);

  async function handleRefreshOfficialSources() {
    if (!destCountry) return;
    setSourcesLoading(true);
    setSourceMsg(null);
    try {
      const res = await api.refreshImportEligibilitySources(destCountry);
      setSources(res.sources ?? []);
      setSourceMsg("Official source access & retrieval status refreshed.");
      onSourcesChanged();
    } catch (err) {
      setSourceMsg(
        err instanceof ApiError ? `Refresh failed: ${err.detail}` : "Source refresh failed."
      );
    } finally {
      setSourcesLoading(false);
    }
  }

  async function handleToggleRecords() {
    if (!destCountry) return;
    if (recordsOpen) {
      setRecordsOpen(false);
      return;
    }
    setRecordsOpen(true);
    setRecordsLoading(true);
    try {
      const res = await api.getImportEligibilityRecords(destCountry, hsCode, 25);
      setRecords(res.records ?? []);
    } catch {
      setRecords([]);
    } finally {
      setRecordsLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#60A5FA]" strokeWidth={1.5} />
            <CardTitle>Destination-Country Import Eligibility</CardTitle>
          </div>
          {data && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  data.eligibility_status === "ALLOWED"
                    ? "emerald"
                    : data.eligibility_status === "PROHIBITED"
                    ? "red"
                    : "amber"
                }
                className="font-mono"
              >
                {data.eligibility_status === "ALLOWED" && (
                  <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
                )}
                {data.eligibility_status === "PROHIBITED" && (
                  <ShieldX className="h-3 w-3" strokeWidth={1.5} />
                )}
                {(data.eligibility_status === "RESTRICTED" ||
                  data.eligibility_status === "NEEDS_REVIEW") && (
                  <ShieldAlert className="h-3 w-3" strokeWidth={1.5} />
                )}
                <span>{data.eligibility_status}</span>
              </Badge>
              <Badge variant="outline" className="font-mono">
                {data.trust_status ?? data.verification_status}
              </Badge>
              {data.eligibility_decision && (
                <Badge
                  variant={
                    data.eligibility_decision === "APPROVED"
                      ? "emerald"
                      : data.eligibility_decision === "REJECTED"
                      ? "red"
                      : "amber"
                  }
                  className="font-mono"
                >
                  {data.eligibility_decision}
                </Badge>
              )}
              {data.verification_summary && (
                <Badge
                  variant={
                    data.verification_summary.status === "VERIFIED"
                      ? "emerald"
                      : data.verification_summary.status === "PARTIALLY_VERIFIED"
                      ? "blue"
                      : "outline"
                  }
                  className="font-mono"
                >
                  {data.verification_summary.status} ({data.verification_summary.matched_checks}/{data.verification_summary.total_checks})
                </Badge>
              )}
              {onRefresh && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={onRefresh}
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Refresh</span>
                </Button>
              )}
            </div>
          )}
        </div>
        <CardDescription>
          Live official source check for destination import admissibility (distinct from Indian export incentives).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {isLoading && (
          <div
            role="status"
            className="rounded-lg border border-[#1864FF]/30 bg-[#091020] px-4 py-3 text-[#93C5FD]"
          >
            Checking live destination-country tariff &amp; import eligibility...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
            <span>{error}</span>
          </div>
        )}

        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">Destination</p>
                <p className="mt-1 font-medium text-[#F8FAFC]">{data.country_name}</p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">Indian HS8 → Dest Tariff</p>
                <p className="mt-1 font-mono text-[#F8FAFC]">
                  {data.indian_hs_code} → {data.dest_tariff_code ?? "Unmapped"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">Origin / Shipment Date</p>
                <p className="mt-1 font-mono text-[#F8FAFC]">
                  {data.origin_country} · {data.shipment_date}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">Product Description</p>
                <p className="mt-1 truncate text-slate-200" title={data.product_description}>
                  {data.product_description || data.dest_tariff_description || "—"}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-[#020408] p-3.5">
              <p className="font-medium text-[#F8FAFC]">{data.reason}</p>
              <p className="mt-1 leading-relaxed text-slate-400">{data.explanation}</p>
              {data.superseded_note && (
                <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                  {data.superseded_note}
                </p>
              )}
              {data.last_retrieved_at && (
                <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                  Last retrieved: {data.last_retrieved_at}
                </p>
              )}
            </div>

            {data.tariff_details && (
              <div className="grid gap-3 rounded-lg border border-border bg-[#020408] p-3.5 sm:grid-cols-3">
                <div>
                  <p className="font-mono text-[11px] text-slate-500">Standard Customs Duty</p>
                  <p className="mt-0.5 font-mono text-slate-100">
                    {data.tariff_details.standard_duty_rate ?? "—"} ({data.tariff_details.duty_basis ?? "Ad valorem"})
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[11px] text-slate-500">Preferential / FTA</p>
                  <p className="mt-0.5 text-slate-200">
                    {data.tariff_details.preferential_duty_rate ?? data.tariff_details.trade_agreement ?? "MFN"}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[11px] text-slate-500">Import VAT / Tax</p>
                  <p className="mt-0.5 text-slate-200">
                    {data.tariff_details.vat_or_import_tax ?? "—"}
                  </p>
                </div>
              </div>
            )}

            {data.required_permissions_and_certifications.length > 0 && (
              <div className="rounded-lg border border-border bg-[#020408] p-3.5">
                <p className="font-mono text-[11px] text-slate-400">
                  Required Permissions &amp; Certifications
                </p>
                <ul className="mt-1.5 space-y-1 text-slate-200">
                  {data.required_permissions_and_certifications.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            )}

            {data.citations.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[11px] text-slate-400">
                  Official Citations &amp; Notifications
                </p>
                {data.citations.map((c) => (
                  <div
                    key={`${c.document_id}-${c.notification_no}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-[#020408] p-3"
                  >
                    <div>
                      <p className="font-medium text-slate-100">
                        {c.document_title} · <span className="font-mono text-[#60A5FA]">{c.notification_no}</span>
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {c.issuing_authority} · Section/Page: {c.page_or_section} · Effective: {c.effective_from ?? "N/A"} → {c.effective_to ?? "Open"} · {c.verification_status}
                      </p>
                    </div>
                    {c.source_url && (
                      <a
                        href={c.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#60A5FA] hover:text-slate-200"
                      >
                        <span>Source</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {data.rules_checks && data.rules_checks.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] text-slate-400">
                    Rules Engine Evaluation Checks
                  </p>
                  {data.verification_summary && (
                    <span className="font-mono text-[11px] text-[#60A5FA]">
                      {data.verification_summary.label}
                    </span>
                  )}
                </div>
                {data.verification_summary && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#1864FF] transition-all"
                      style={{
                        width: `${Math.round(
                          (data.verification_summary.matched_checks /
                            Math.max(1, data.verification_summary.total_checks)) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                )}
                <div className="grid gap-2 md:grid-cols-2">
                  {data.rules_checks.map((chk) => (
                    <div
                      key={chk.rule}
                      className="rounded-lg border border-border bg-[#020408] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-100">{chk.rule}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {chk.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{chk.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.rag_clauses && data.rag_clauses.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-mono text-[11px] text-slate-400">
                  RAG-Retrieved Regulatory &amp; Tariff Clauses
                </p>
                <div className="space-y-2">
                  {data.rag_clauses.map((cl) => (
                    <div
                      key={cl.chunk_id}
                      className="rounded-lg border border-border bg-[#020408] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-slate-100">
                          {cl.document_name} · Page {cl.page_number}
                          {cl.hs_code ? ` · HTS ${cl.hs_code}` : ""}
                        </span>
                        <Badge variant="amber" className="font-mono text-[10px]">
                          {cl.verification_status}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-3 font-mono text-[11px] text-slate-400">
                        {cl.clause_excerpt}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.official_sources_checked.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-mono text-[11px] text-slate-400">
                  Official Sources Checked
                </p>
                <div className="grid gap-2 md:grid-cols-2">
                  {data.official_sources_checked.map((s) => (
                    <div
                      key={s.name}
                      className="rounded-lg border border-border bg-[#020408] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[#60A5FA] hover:underline"
                        >
                          {s.name}
                        </a>
                        <Badge variant={s.accessed_live ? "emerald" : "amber"} className="font-mono">
                          {s.accessed_live ? `HTTP ${s.http_status}` : "Unavailable"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{s.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">{data.disclaimer}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={sourcesLoading}
                    onClick={handleRefreshOfficialSources}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${sourcesLoading ? "animate-spin" : ""}`} />
                    <span>Refresh Official Sources</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={recordsLoading}
                    onClick={handleToggleRecords}
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>{recordsOpen ? "Hide Extracted Records" : "View Extracted Records"}</span>
                  </Button>
                </div>
              </div>

              {sourceMsg && (
                <p className="font-mono text-xs text-amber-300">{sourceMsg}</p>
              )}

              {sources.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] text-slate-400">
                    Automatic Source Ingestion & Verification Status
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-border bg-[#020408]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-border bg-[#050912] font-mono text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Source Name</th>
                          <th className="px-3 py-2">Issuing Authority</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Access Status</th>
                          <th className="px-3 py-2">Data Retrieval</th>
                          <th className="px-3 py-2">Last Retrieved</th>
                          <th className="px-3 py-2 text-right">Records</th>
                          <th className="px-3 py-2">Verification</th>
                          <th className="px-3 py-2">Error Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-slate-200">
                        {sources.map((src) => (
                          <tr key={`${src.source_name}-${src.source_type}`}>
                            <td className="px-3 py-2 font-medium">
                              {src.url ? (
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                                >
                                  <span>{src.source_name}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              ) : (
                                src.source_name
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-400">{src.issuing_authority}</td>
                            <td className="px-3 py-2 font-mono text-slate-400">{src.source_type}</td>
                            <td className="px-3 py-2 font-mono">
                              <Badge
                                variant={
                                  src.access_status.includes("ACCESS_DENIED") ||
                                  src.access_status === "UNREACHABLE"
                                    ? "red"
                                    : src.access_status === "LOCAL_STORAGE" ||
                                      src.access_status.startsWith("HTTP 200")
                                    ? "emerald"
                                    : "outline"
                                }
                                className="font-mono"
                              >
                                {src.access_status}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-300">
                              {src.data_retrieval_status}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-400">
                              {src.last_successful_retrieval
                                ? src.last_successful_retrieval.slice(0, 19).replace("T", " ")
                                : "—"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {src.records_extracted}
                            </td>
                            <td className="px-3 py-2 font-mono">
                              <Badge
                                variant={
                                  src.verification_status === "VERIFIED"
                                    ? "emerald"
                                    : src.verification_status === "SOURCE_UNAVAILABLE"
                                    ? "red"
                                    : "amber"
                                }
                                className="font-mono"
                              >
                                {src.verification_status}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 text-red-300">
                              {src.error_details ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {recordsOpen && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] text-slate-400">
                    Extracted Tariff Records ({records.length} shown for {data.destination_country}
                    {data.indian_hs_code ? ` · HS ${data.indian_hs_code}` : ""})
                  </p>
                  {recordsLoading ? (
                    <p className="font-mono text-xs text-slate-400">Loading extracted records...</p>
                  ) : records.length === 0 ? (
                    <p className="font-mono text-xs text-slate-400">
                      No structured tariff records found in local database for this HS code.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-auto rounded-lg border border-border bg-[#020408]">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-border bg-[#050912] font-mono text-slate-400">
                          <tr>
                            <th className="px-3 py-2">Dest Tariff</th>
                            <th className="px-3 py-2">Description</th>
                            <th className="px-3 py-2">Duty / Unit</th>
                            <th className="px-3 py-2">Source PDF & Page</th>
                            <th className="px-3 py-2">Effective</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-slate-200">
                          {records.map((r) => (
                            <tr key={r.id}>
                              <td className="px-3 py-2 font-mono text-[#60A5FA]">
                                {r.dest_tariff_formatted || r.dest_tariff_code}
                              </td>
                              <td className="px-3 py-2">
                                <div>{r.description}</div>
                                {r.arabic_description && (
                                  <div dir="rtl" className="mt-0.5 text-[10px] text-slate-400">
                                    {r.arabic_description}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono">
                                {r.duty_rate} · {r.unit}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-400">
                                {r.source_document} (p.{r.page_number})
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-400">
                                {r.effective_from ?? "—"} → {r.effective_to ?? "Open"}
                              </td>
                              <td className="px-3 py-2 font-mono">
                                <Badge
                                  variant={
                                    r.verification_status === "VERIFIED"
                                      ? "emerald"
                                      : r.verification_status === "SUPERSEDED"
                                      ? "outline"
                                      : "amber"
                                  }
                                  className="font-mono"
                                >
                                  {r.verification_status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
