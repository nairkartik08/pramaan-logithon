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
                isApproved ? "text-teal-400" : "text-slate-400"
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
          <code className="font-mono text-xs text-teal-300">
            {passport.rule_snapshot_id}
          </code>
          .
        </CardDescription>
      </CardHeader>

      <CardContent>
        {exportError && (
          <p role="alert" className="mb-3 text-xs text-red-300">
            {exportError}
          </p>
        )}
        {!isApproved || !impexExport ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-[#020408] px-6 py-10 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/30 bg-[#091020] text-amber-300">
              <Lock className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#F8FAFC]">
                Downloads Locked Pending Reviewer Approval
              </p>
              <p className="max-w-lg text-xs text-slate-400">
                {isExportLoading
                  ? "Loading the backend filing payload..."
                  : "Approve this shipment in Reviewer Sign-Off above to unlock"}{" "}
                <code className="font-mono text-slate-200">
                  {passport.shipment.shipment_id}_live_impex.json
                </code>{" "}
                and printable PDF export.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-300">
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
                    <Check className="h-3.5 w-3.5 text-teal-400" />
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

            <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-[#020408] p-4 font-mono text-xs leading-relaxed text-teal-200">
              {formattedJson}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
