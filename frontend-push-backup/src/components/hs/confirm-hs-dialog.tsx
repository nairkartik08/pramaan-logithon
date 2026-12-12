"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { UserRole } from "@/types/pramaan";

interface ConfirmHSDialogProps {
  selectedHs: string;
  confirmedHs: string | null;
  hsConfirmed: boolean;
  escalateToExpert: boolean;
  userRole: UserRole;
  onConfirm: (params: {
    hsCode: string;
    confirmedBy: string;
    override: boolean;
  }) => void;
}

export function ConfirmHSDialog({
  selectedHs,
  confirmedHs,
  hsConfirmed,
  escalateToExpert,
  userRole,
  onConfirm,
}: ConfirmHSDialogProps) {
  const [confirmedBy, setConfirmedBy] = useState<string>(userRole);
  const [manualOverride, setManualOverride] = useState(false);

  const isReviewer = userRole === "Compliance Reviewer";
  const blockedByEscalation = escalateToExpert && !(manualOverride && isReviewer);

  function handleConfirm() {
    if (!selectedHs || blockedByEscalation) return;
    onConfirm({
      hsCode: selectedHs,
      confirmedBy: confirmedBy.trim() || userRole,
      override: escalateToExpert && manualOverride,
    });
  }

  return (
    <Card
      className={
        hsConfirmed
          ? "border-teal-500/40 bg-teal-500/[0.05]"
          : "border-blue-500/35 bg-[#060B16]"
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            <CardTitle>Mandatory Human HS Confirmation Gate</CardTitle>
          </div>
          {hsConfirmed && confirmedHs ? (
            <Badge variant="emerald" className="font-mono">
              <CheckCircle2 className="h-3 w-3" />
              Confirmed: {confirmedHs}
            </Badge>
          ) : (
            <Badge variant="amber">
              <Lock className="h-3 w-3" />
              Downstream Gated
            </Badge>
          )}
        </div>
        <CardDescription>
          TradeGraph, BenefitIQ CP-SAT, and Export Readiness Passport remain
          paused until a human actor explicitly locks the 8-digit ITC-HS code.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-[#03060E] p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Selected ITC-HS-8 Code
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-white">
              {selectedHs || "None selected"}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="confirmed-by-input"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Confirming Actor (Audit Log)
            </label>
            <input
              id="confirmed-by-input"
              type="text"
              value={confirmedBy}
              onChange={(e) => setConfirmedBy(e.target.value)}
              placeholder="e.g. exporter / senior_cha"
              className="h-10 w-full rounded-lg border border-slate-700 bg-[#03060E] px-3 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>
        </div>

        {escalateToExpert && (
          <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/8 p-3.5 text-xs text-amber-200">
            <p className="font-semibold">
              Escalation Gate Active — Standard Confirmation Disabled
            </p>
            <p className="text-amber-200/80">
              Resolve the product attribute prompt above to raise confidence, or
              switch Persona Role (top header) to{" "}
              <strong className="text-white">Compliance Reviewer</strong> and
              authorize an explicit override.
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
            disabled={!selectedHs || blockedByEscalation}
            onClick={handleConfirm}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {hsConfirmed && confirmedHs === selectedHs
                ? "HS Code Confirmed"
                : `Confirm HS ${selectedHs || "Code"}`}
            </span>
          </Button>

          {hsConfirmed && (
            <Button asChild variant="default">
              <Link href="/tradegraph">
                <span>Proceed to TradeGraph &amp; MarketRoute</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
