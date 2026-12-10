"use client";

import React, { useMemo, useState } from "react";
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
import { mockBuildLiveImpexPayload } from "@/lib/passport-mock";
import type { PassportResponse } from "@/types/pramaan";

interface LiveImpexExportPanelProps {
  passport: PassportResponse;
}

export function LiveImpexExportPanel({ passport }: LiveImpexExportPanelProps) {
  const [copied, setCopied] = useState(false);

  const isApproved = passport.approval_status === "approved";

  const impexExport = useMemo(() => {
    if (!isApproved) return null;
    return mockBuildLiveImpexPayload(passport);
  }, [isApproved, passport]);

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

  function handlePrintPassport() {
    window.print();
  }

  return (
    <Card
      className={
        isApproved
          ? "border-teal-500/40 bg-[#051217]"
          : "border-slate-700/70 bg-[#060B16]"
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson
              className={`h-4 w-4 ${
                isApproved ? "text-teal-400" : "text-slate-400"
              }`}
            />
            <CardTitle>Live IMPEX JSON &amp; Passport PDF Export</CardTitle>
          </div>
          <Badge
            variant={isApproved ? "emerald" : "amber"}
            className="font-mono text-[10px]"
          >
            {isApproved ? (
              <>
                <ShieldCheck className="h-3 w-3" />
                Unlocked
              </>
            ) : (
              <>
                <Lock className="h-3 w-3" />
                Gated · 403 Until Approved
              </>
            )}
          </Badge>
        </div>
        <CardDescription>
          Generates canonical ICEGATE / Live IMPEX statement payload and
          printable Export Readiness Passport certificate pinned to{" "}
          <code className="font-mono text-xs text-teal-300">
            {passport.rule_snapshot_id}
          </code>
          .
        </CardDescription>
      </CardHeader>

      <CardContent>
        {!isApproved || !impexExport ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-700 bg-[#03060E]/80 px-6 py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-300">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">
                Export Is Gated Pending Human Approval
              </p>
              <p className="max-w-lg text-xs text-slate-400">
                Approve this assessment in the Human Reviewer Approval Gate above
                to unlock{" "}
                <code className="font-mono text-slate-200">
                  {passport.shipment.shipment_id}_live_impex.json
                </code>{" "}
                and Passport PDF printing.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-300">
                <Badge variant="outline" className="font-mono text-[10px]">
                  scheme_code: {impexExport.payload.scheme_code}
                </Badge>
                <Badge variant="outline" className="font-mono text-[10px]">
                  dbk_sr_no: {impexExport.payload.dbk_sr_no ?? "null"}
                </Badge>
                <Badge variant="outline" className="font-mono text-[10px]">
                  sw_info_type: {impexExport.payload.sw_info_type}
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
                  onClick={handlePrintPassport}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save Passport PDF</span>
                </Button>
              </div>
            </div>

            <pre className="max-h-96 overflow-auto rounded-xl border border-slate-800 bg-[#020409] p-4 font-mono text-xs leading-relaxed text-teal-200">
              {formattedJson}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
