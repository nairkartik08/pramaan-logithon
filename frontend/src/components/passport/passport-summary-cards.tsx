"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FileCheck2,
  FlaskConical,
  IndianRupee,
  Lock,
  ShieldAlert,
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
import { formatInr } from "@/lib/utils";
import type { PassportResponse } from "@/types/pramaan";

interface PassportSummaryCardsProps {
  passport: PassportResponse;
}

export function PassportSummaryCards({ passport }: PassportSummaryCardsProps) {
  const { shipment, benefit_iq, document_dna, hold_risk } = passport;
  const isApproved = passport.approval_status === "approved";
  const isEscalated = passport.approval_status === "escalated";
  const isHsReady = shipment.hs_confirmed && Boolean(shipment.confirmed_hs8);

  return (
    <div className="space-y-6">
      {/* HS Confirmation Gate Alert if active shipment lacks confirmed HS8 */}
      {!isHsReady && (
        <Card className="border-amber-500/45 bg-amber-950/20">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-amber-200">
                  Mandatory HS8 Confirmation Gate Pending
                </p>
                <p className="text-xs text-amber-200/80">
                  Shipment{" "}
                  <code className="font-mono">{shipment.shipment_id}</code> has
                  not received human HS8 confirmation yet. Backend passport
                  assembly enforces{" "}
                  <code className="font-mono">hs_confirmed = true</code>.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">
                Confirm HS8 in HS Intelligence
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Passport Identity Banner */}
      <Card className="border-[#1864FF]/40 bg-gradient-to-br from-[#060E1F] via-[#060B16] to-[#08131A]">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Award className="h-4 w-4 text-[#FF6B1A]" />
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Unified Export Readiness Passport
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {passport.assessment_id}
                </Badge>
              </div>
              <CardTitle className="text-xl text-white">
                {shipment.exporter_name}
              </CardTitle>
              <CardDescription className="font-mono text-xs text-slate-300">
                {shipment.shipment_id} · HS{" "}
                {shipment.confirmed_hs8 ?? shipment.hs_code ?? "Unconfirmed"} ·{" "}
                {shipment.origin_country} → {shipment.destination_country} ·{" "}
                {shipment.incoterm} · FOB {formatInr(shipment.fob_value_inr)}
              </CardDescription>
            </div>

            <div className="flex flex-col items-start gap-2 sm:items-end">
              <Badge
                variant={
                  isApproved ? "emerald" : isEscalated ? "red" : "amber"
                }
                className="px-3 py-1 font-mono text-xs uppercase"
              >
                {isApproved ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : isEscalated ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Status: {passport.approval_status}
              </Badge>
              <span className="font-mono text-[11px] text-teal-300">
                Pinned Snapshot: {passport.rule_snapshot_id}
              </span>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* 3 Authoritative Pillar Summary Cards */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Pillar 1: BenefitIQ Optimal Bundle */}
        <Card className="border-slate-700/70">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-teal-400" />
                <CardTitle className="text-base">BenefitIQ Stack</CardTitle>
              </div>
              <Badge variant="emerald" className="font-mono text-[10px]">
                {benefit_iq.solver_status}
              </Badge>
            </div>
            <p className="font-mono text-2xl font-bold text-white">
              {formatInr(benefit_iq.total_benefit_inr)}
            </p>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {benefit_iq.optimal_bundle.length === 0 ? (
              <p className="text-slate-400">
                No eligible scheme allocations in current bundle.
              </p>
            ) : (
              benefit_iq.optimal_bundle.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center justify-between rounded-lg border border-border bg-[#03060E] px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-slate-200">
                      {item.scheme}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400">
                      Code {item.code} · {item.rate_pct}%
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-teal-300">
                    {formatInr(item.amount_inr)}
                  </span>
                </div>
              ))
            )}
            {benefit_iq.excluded_schemes.length > 0 && (
              <p className="pt-1 font-mono text-[10px] text-slate-400">
                Excluded ({benefit_iq.excluded_schemes.length}):{" "}
                {benefit_iq.excluded_schemes.map((s) => s.scheme).join(", ")}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Pillar 2: Document DNA Validation */}
        <Card className="border-slate-700/70">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-blue-400" />
                <CardTitle className="text-base">Document DNA</CardTitle>
              </div>
              <Badge
                variant={
                  document_dna.status === "READY FOR APPROVAL"
                    ? "emerald"
                    : "amber"
                }
                className="font-mono text-[10px]"
              >
                {document_dna.status}
              </Badge>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-white">
                {document_dna.readiness_score}
              </span>
              <span className="font-mono text-xs text-slate-400">
                / 100 · {document_dna.checks_run} deterministic checks
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-border bg-[#03060E] p-2.5">
                <p className="font-mono text-[10px] uppercase text-slate-400">
                  HIGH Findings
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-bold ${
                    document_dna.high_severity_count > 0
                      ? "text-red-300"
                      : "text-teal-300"
                  }`}
                >
                  {document_dna.high_severity_count}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#03060E] p-2.5">
                <p className="font-mono text-[10px] uppercase text-slate-400">
                  MED Findings
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-bold ${
                    document_dna.med_severity_count > 0
                      ? "text-amber-300"
                      : "text-teal-300"
                  }`}
                >
                  {document_dna.med_severity_count}
                </p>
              </div>
            </div>

            {document_dna.findings.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-teal-500/25 bg-teal-950/20 px-3 py-2 text-teal-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
                <span>All Invoice vs. Packing List checks passed.</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {document_dna.findings.slice(0, 2).map((f) => (
                  <div
                    key={f.check}
                    className="rounded-lg border border-amber-500/30 bg-amber-950/15 px-3 py-2 text-[11px] text-amber-200"
                  >
                    <span className="font-mono font-bold">[{f.severity}]</span>{" "}
                    {f.message}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pillar 3: Experimental Synthetic Hold Risk */}
        <Card className="border-slate-700/70">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#FF6B1A]" />
                <CardTitle className="text-base">Customs Hold Risk</CardTitle>
              </div>
              <Badge variant="orange" className="font-mono text-[10px]">
                Experimental Synthetic
              </Badge>
            </div>
            <p className="font-mono text-2xl font-bold text-white">
              {(hold_risk.hold_probability * 100).toFixed(1)}%
            </p>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <p className="rounded-lg border border-orange-500/25 bg-orange-950/15 px-2.5 py-2 text-[11px] text-orange-200/90">
              {hold_risk.disclaimer}
            </p>
            <div className="space-y-1.5">
              {hold_risk.shap_drivers.slice(0, 3).map((d) => (
                <div
                  key={d.feature}
                  className="flex items-center justify-between rounded-lg border border-border bg-[#03060E] px-2.5 py-1.5 font-mono text-[11px]"
                >
                  <span className="text-slate-300">{d.feature}</span>
                  <span
                    className={
                      d.shap_value > 0 ? "text-amber-300" : "text-teal-300"
                    }
                  >
                    {d.shap_value >= 0 ? "+" : ""}
                    {d.shap_value.toFixed(3)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
