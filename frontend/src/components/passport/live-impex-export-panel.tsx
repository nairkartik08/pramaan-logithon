"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileJson,
  Lock,
  Printer,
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
import { api, ApiError } from "@/lib/api";
import { mockBuildLiveImpexPayload } from "@/lib/passport-mock";
import type {
  LiveImpexExportResponse,
  PassportResponse,
} from "@/types/pramaan";

interface LiveImpexExportPanelProps {
  passport: PassportResponse;
  backendMode: boolean;
}

export function LiveImpexExportPanel({
  passport,
  backendMode,
}: LiveImpexExportPanelProps) {
  const [copied, setCopied] = useState(false);
  const [backendExport, setBackendExport] =
    useState<LiveImpexExportResponse | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExportLoading, setIsExportLoading] = useState(false);

  const isApproved = passport.approval_status === "approved";

  useEffect(() => {
    if (!backendMode || !isApproved) {
      setBackendExport(null);
      setExportError(null);
      return;
    }

    let cancelled = false;
    setIsExportLoading(true);
    setExportError(null);
    void api
      .exportPassportJson(passport.shipment.shipment_id)
      .then((response) => {
        if (!cancelled) setBackendExport(response);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setExportError(
            error instanceof ApiError
              ? `API ${error.status}: ${error.detail}`
              : "Could not load the approved filing payload."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsExportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [backendMode, isApproved, passport.shipment.shipment_id]);

  const impexExport = useMemo(() => {
    if (!isApproved) return null;
    if (backendMode) return backendExport;
    return mockBuildLiveImpexPayload(passport);
  }, [backendExport, backendMode, isApproved, passport]);

  const [showRawJson, setShowRawJson] = useState(false);
  const formattedJson = useMemo(() => {
    if (!impexExport) return "";
    return JSON.stringify(impexExport.payload, null, 2);
  }, [impexExport]);

  async function handleCopyJson() {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  function handleDownloadJson() {
    if (!formattedJson) return;
    const blob = new Blob([formattedJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${passport.shipment.shipment_id}_live_impex.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handlePrintPassport() {
    if (backendMode) {
      try {
        const pdf = await api.exportPassportPdf(passport.shipment.shipment_id);
        const url = URL.createObjectURL(pdf);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${passport.shipment.shipment_id}_passport.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      } catch (error) {
        setExportError(
          error instanceof ApiError
            ? `API ${error.status}: ${error.detail}`
            : "Could not download the approved passport PDF."
        );
      }
      return;
    }
    window.print();
  }

  return (
    <Card
      className={
        isApproved
          ? "border-teal-500/30"
          : ""
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson
              strokeWidth={1.5}
              className={`h-4 w-4 ${
                isApproved ? "text-teal-700" : "text-slate-600"
              }`}
            />
            <CardTitle>Filing Export (JSON &amp; Printable Report)</CardTitle>
          </div>
          <Badge
            variant={isApproved ? "emerald" : "amber"}
            className="font-mono"
          >
            {isApproved ? (
              <>
                <ShieldCheck className="h-3 w-3" strokeWidth={1.5} />
                Ready to Download
              </>
            ) : (
              <>
                <Lock className="h-3 w-3" strokeWidth={1.5} />
                Locked Until Approved
              </>
            )}
          </Badge>
        </div>
        <CardDescription>
          Generates the ICEGATE-ready filing JSON and printable readiness report
          using rule version{" "}
          <code className="text-sm text-teal-800">
            {passport.rule_snapshot_id}
          </code>
          .
        </CardDescription>
      </CardHeader>

      <CardContent>
        {exportError && (
          <p role="alert" className="mb-3 text-xs text-red-800">
            {exportError}
          </p>
        )}
        {!isApproved || !impexExport ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-white px-6 py-10 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/30 bg-slate-50 text-amber-900">
              <Lock className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#111827]">
                Downloads Locked Pending Reviewer Approval
              </p>
              <p className="max-w-lg text-sm text-slate-600">
                {isExportLoading
                  ? "Loading the backend filing payload..."
                  : "Approve this shipment in Reviewer Sign-Off above to unlock"}{" "}
                <code className="font-mono text-slate-700">
                  {passport.shipment.shipment_id}_live_impex.json
                </code>{" "}
                and printable PDF export.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <Badge variant="outline" className="font-mono">
                  Scheme: {impexExport.payload.scheme_code}
                </Badge>
                <Badge variant="outline" className="font-mono">
                  Drawback Ref: {impexExport.payload.dbk_sr_no ?? "None"}
                </Badge>
                <Badge variant="outline" className="font-mono">
                  Filing Type: {impexExport.payload.sw_info_type}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyJson()}
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-teal-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? "Copied" : "Copy JSON"}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="cobalt"
                  onClick={handleDownloadJson}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Live IMPEX JSON</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="emerald"
                  disabled={isExportLoading}
                  onClick={() => void handlePrintPassport()}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>
                    {backendMode
                      ? "Download Passport PDF"
                      : "Print / Save Passport PDF"}
                  </span>
                </Button>
              </div>
            </div>

            {/* Structured Filing Summary */}
            <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-4 text-sm">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-muted-foreground">Shipment ID</div>
                  <div className="font-mono font-medium">{passport.shipment.shipment_id}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Assessment ID</div>
                  <div className="font-mono font-medium">{passport.assessment_id}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Rule Snapshot</div>
                  <div className="font-mono font-medium">{passport.rule_snapshot_id}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Approved By</div>
                  <div className="font-medium">
                    {passport.approved_by || "Reviewer"}
                    {passport.approved_at ? ` · ${passport.approved_at.slice(0, 10)}` : ""}
                  </div>
                </div>
              </div>

              {Array.isArray((impexExport.payload as Record<string, unknown>).statement_table) && (
                <div className="w-full max-w-full overflow-x-auto rounded border border-border bg-card">
                  <table className="w-full min-w-[620px] text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                        <th className="p-2">Scheme</th>
                        <th className="p-2">Code</th>
                        <th className="p-2">Rate</th>
                        <th className="p-2 text-right">Benefit (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((impexExport.payload as Record<string, unknown>).statement_table as Array<Record<string, unknown>>).map((row, idx) => (
                        <tr key={idx} className="border-b border-border/60">
                          <td className="p-2 font-medium">{String(row.scheme || "")}</td>
                          <td className="p-2 font-mono">{String(row.code || "")}</td>
                          <td className="p-2 font-mono">{String(row.rate_pct ?? 0)}%</td>
                          <td className="p-2 font-mono text-right">₹{Number(row.amount_inr ?? 0).toLocaleString("en-IN")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {Array.isArray((impexExport.payload as Record<string, unknown>).esanchit_docs) && (
                <div className="w-full max-w-full overflow-x-auto rounded border border-border bg-card">
                  <table className="w-full min-w-[520px] text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                        <th className="p-2">e-Sanchit Document</th>
                        <th className="p-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((impexExport.payload as Record<string, unknown>).esanchit_docs as string[]).map((doc, idx) => (
                        <tr key={idx} className="border-b border-border/60">
                          <td className="p-2">{doc}</td>
                          <td className="p-2 text-right font-mono text-teal-800">READY</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="text-xs font-medium text-primary underline cursor-pointer"
                >
                  {showRawJson ? "Hide Raw JSON Payload" : "View Raw JSON Payload"}
                </button>
                {showRawJson && (
                  <pre className="mt-2 max-h-96 overflow-auto rounded-lg border border-border bg-white p-4 text-sm leading-relaxed text-teal-900">
                    {formattedJson}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}



