"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, Lock, ShieldCheck, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { AuthRole } from "@/types/pramaan";

interface ConfirmHSDialogProps {
  selectedHs: string;
  confirmedHs: string | null;
  hsConfirmed: boolean;
  escalateToExpert: boolean;
  authRole: AuthRole | null;
  authUsername: string | null;
  isConfirming?: boolean;
  onConfirm: (params: {
    hsCode: string;
    confirmedBy: string;
    override: boolean;
  }) => void;
  onCheckRodtep?: () => void;
  rodtepLoading?: boolean;
}

export function ConfirmHSDialog({
  selectedHs,
  confirmedHs,
  hsConfirmed,
  escalateToExpert,
  authRole,
  authUsername,
  isConfirming = false,
  onConfirm,
  onCheckRodtep,
  rodtepLoading = false,
}: ConfirmHSDialogProps) {
  const [confirmedBy, setConfirmedBy] = useState<string>(authUsername ?? "");
  const [manualOverride, setManualOverride] = useState(false);

  const isReviewer = authRole === "Compliance Reviewer";
  const isAuthenticated = Boolean(authUsername);
  const blockedByEscalation = escalateToExpert && !(manualOverride && isReviewer);

  function handleConfirm() {
    if (!selectedHs || blockedByEscalation) return;
    onConfirm({
      hsCode: selectedHs,
      confirmedBy: confirmedBy.trim() || authUsername || "",
      override: escalateToExpert && manualOverride,
    });
  }

  return (
    <Card
      className={
        hsConfirmed
          ? "border-teal-500/30"
          : "border-[#1864FF]/35"
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            <CardTitle>Confirm HS Code</CardTitle>
          </div>
          {hsConfirmed && confirmedHs ? (
            <Badge variant="emerald" className="font-mono">
              <CheckCircle2 className="h-3 w-3" />
              Confirmed: {confirmedHs}
            </Badge>
          ) : (
            <Badge variant="amber">
              <Lock className="h-3 w-3" />
              Confirmation Required
            </Badge>
          )}
        </div>
        <CardDescription>
          Rules, incentive calculations, and export filings stay paused until
          you confirm the 8-digit ITC-HS code.
          <span className="mt-1 block">
            Final HS classification requires human approval.
          </span>
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-500">
              Selected ITC-HS-8 Code
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-[#F8FAFC] tabular-nums">
              {selectedHs || "None selected"}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="confirmed-by-input"
              className="block font-mono text-xs text-slate-400"
            >
              Confirmed By (Name or Role)
            </label>
            <input
              id="confirmed-by-input"
              type="text"
              value={confirmedBy}
              onChange={(e) => setConfirmedBy(e.target.value)}
              placeholder="e.g. Exporter / Senior CHA"
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>

        {escalateToExpert && (
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-[#091020] p-3.5 text-xs text-amber-200">
            <p className="font-semibold">
              Escalation Gate Active — Standard Confirmation Disabled
            </p>
            <p className="text-amber-200/80">
              Resolve and save the requested product attributes, or ask an authenticated
              Compliance Reviewer to authorize an audited override.{" "}
            </p>
            {isReviewer && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-white">
                <input
                  type="checkbox"
                  checked={manualOverride}
                  onChange={(e) => setManualOverride(e.target.checked)}
                  className="h-4 w-4 accent-[#FF6B1A]"
                />
                <span>
                  I authorize explicit Compliance Reviewer HS override for audit
                  logging
                </span>
              </label>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button
            type="button"
            variant="cobalt"
            size="lg"
            disabled={!isAuthenticated || !selectedHs || blockedByEscalation || isConfirming}
            onClick={handleConfirm}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {isConfirming
                ? "Saving HS Confirmation..."
                : hsConfirmed && confirmedHs === selectedHs
                ? "HS Code Confirmed"
                : `Confirm HS ${selectedHs || "Code"}`}
            </span>
          </Button>

          {hsConfirmed && confirmedHs === selectedHs && onCheckRodtep && (
            <Button
              type="button"
              variant="outline"
              disabled={rodtepLoading}
              onClick={onCheckRodtep}
            >
              {rodtepLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-[#FF6B1A]" />
              )}
              <span>Check RoDTEP Eligibility</span>
            </Button>
          )}

          {hsConfirmed && (
            <Button asChild variant="default">
              <Link href="/tradegraph">
                <span>Continue to Rules &amp; Markets</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
