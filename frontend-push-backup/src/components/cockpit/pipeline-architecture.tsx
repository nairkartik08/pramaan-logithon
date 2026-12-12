"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BellRing,
  Calculator,
  CheckCircle2,
  FileCheck2,
  FileUp,
  GitBranch,
  Lock,
  ScanSearch,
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
import { useShipmentContext } from "@/hooks/use-shipment-context";
import type { PassportResponse } from "@/types/pramaan";

interface PipelineArchitectureProps {
  livePassport: PassportResponse | null;
}

export function PipelineArchitecture({
  livePassport,
}: PipelineArchitectureProps) {
  const { activeShipment, missingFields, sessionAlerts } = useShipmentContext();
  const hsConfirmed = Boolean(
    activeShipment?.hs_confirmed && activeShipment?.confirmed_hs8
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-blue-400">
            Request-to-Passport Pipeline
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-xl font-bold tracking-tight text-white sm:text-2xl">
            Workspace Execution Stages
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Sequential intake &amp; HS gate → Parallel specialist engines →
          RulePulse &amp; CHA approval
        </p>
      </div>

      {/* Stage 1: Sequential Intake + Human HS Gate */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-slate-700/70">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/12 text-[#FF6B1A]">
                  <FileUp className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 01 · Sequential
                  </p>
                  <CardTitle className="text-base">Smart Intake</CardTitle>
                </div>
              </div>
              {activeShipment ? (
                missingFields.length > 0 ? (
                  <Badge variant="amber">
                    {missingFields.length} slot(s) pending
                  </Badge>
                ) : (
                  <Badge variant="emerald">Twin Ready</Badge>
                )
              ) : (
                <Badge variant="outline">Start Here</Badge>
              )}
            </div>
            <CardDescription>
              Parse natural-language descriptions or Invoice/Packing List PDFs
              into a validated Shipment Twin and fill mandatory compliance
              slots.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="font-mono text-[11px] text-slate-400">
              POST /api/v1/intake/parse
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/intake">
                <span>Open Intake</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card
          className={
            hsConfirmed ? "border-teal-500/35" : "border-amber-500/35"
          }
        >
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/12 text-blue-400">
                  <ScanSearch className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 02 · Mandatory Human Gate
                  </p>
                  <CardTitle className="text-base">HS Intelligence</CardTitle>
                </div>
              </div>
              {hsConfirmed ? (
                <Badge variant="emerald" className="font-mono">
                  <CheckCircle2 className="h-3 w-3" />
                  HS {activeShipment?.confirmed_hs8}
                </Badge>
              ) : (
                <Badge variant="amber">
                  <Lock className="h-3 w-3" />
                  Gate Locked
                </Badge>
              )}
            </div>
            <CardDescription>
              BM25 retrieval over the ITC-HS-8 catalog, knit vs. woven
              disambiguation, SCOMET escalation checks, and mandatory human
              confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="font-mono text-[11px] text-slate-400">
              POST /api/v1/hs/classify &amp; /confirm
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">
                <span>Confirm HS</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Stage 2: Parallel Specialist Engines */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/12 text-teal-300">
                  <GitBranch className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 03 · Parallel
                  </p>
                  <CardTitle className="text-base">
                    TradeGraph &amp; MarketRoute
                  </CardTitle>
                </div>
              </div>
              <Badge variant={hsConfirmed ? "blue" : "amber"}>
                {hsConfirmed ? "Unlocked" : "Needs HS"}
              </Badge>
            </div>
            <CardDescription>
              Temporal NetworkX graph filtering (`valid_from`..`valid_to`) and
              side-by-side DE / AE / US regulatory comparisons.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="truncate font-mono text-[11px] text-slate-400">
              GET /marketroute/graph &amp; /compare
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/tradegraph">
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/12 text-blue-300">
                  <Calculator className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 04 · Parallel
                  </p>
                  <CardTitle className="text-base">
                    BenefitIQ Simulator
                  </CardTitle>
                </div>
              </div>
              <Badge variant={hsConfirmed ? "blue" : "amber"}>
                {hsConfirmed ? "Unlocked" : "Needs HS"}
              </Badge>
            </div>
            <CardDescription>
              Google OR-Tools CP-SAT solver enforcing per-unit caps and mutual
              exclusions with isolated What-If overrides.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="truncate font-mono text-[11px] text-slate-400">
              POST /benefitiq/evaluate &amp; /whatif
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/benefitiq">
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/12 text-[#FF6B1A]">
                  <FileCheck2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 05 · Parallel
                  </p>
                  <CardTitle className="text-base">
                    Document DNA &amp; Risk
                  </CardTitle>
                </div>
              </div>
              <Badge variant="emerald">Ready</Badge>
            </div>
            <CardDescription>
              Eight deterministic Invoice vs. Packing List cross-checks,
              35/25/25/15 Readiness Score, draft fixes, and experimental SHAP.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="truncate font-mono text-[11px] text-slate-400">
              POST /documents/check &amp; /reconcile
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/document-dna">
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Stage 3: RulePulse & Export Readiness Passport */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/12 text-amber-300">
                  <BellRing className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 06 · Monitor
                  </p>
                  <CardTitle className="text-base">
                    RulePulse Circular Simulator
                  </CardTitle>
                </div>
              </div>
              <Badge variant="outline" className="font-mono">
                {sessionAlerts.length} session alert(s)
              </Badge>
            </div>
            <CardDescription>
              Simulate DGFT/CBIC notification updates, inspect old-vs-new rule
              diffs, and compute open-shipment rupee deltas without altering
              historical snapshots.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="font-mono text-[11px] text-slate-400">
              POST /api/v1/rulepulse/simulate
            </code>
            <Button asChild size="sm" variant="outline">
              <Link href="/rulepulse">
                <span>Simulate Rule</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-blue-500/30 bg-[radial-gradient(60%_100%_at_100%_100%,rgba(24,100,255,0.12),transparent_70%),#060B16]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/40 bg-[#1864FF]/20 text-blue-300">
                  <Award className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                    Stage 07 · Approval &amp; Export Gate
                  </p>
                  <CardTitle className="text-base">
                    Export Readiness Passport
                  </CardTitle>
                </div>
              </div>
              {livePassport ? (
                <Badge
                  variant={
                    livePassport.approval_status === "approved"
                      ? "emerald"
                      : "amber"
                  }
                  className="font-mono uppercase"
                >
                  {livePassport.approval_status}
                </Badge>
              ) : (
                <Badge variant={hsConfirmed ? "blue" : "amber"}>
                  {hsConfirmed ? "Ready to Assemble" : "Needs HS"}
                </Badge>
              )}
            </div>
            <CardDescription>
              Compile unified Passport snapshot, capture CHA / Reviewer
              APPROVE or ESCALATE sign-off, and unlock Live IMPEX JSON &amp; PDF
              exports.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <code className="font-mono text-[11px] text-slate-400">
              GET /passport/{"{id}"} &amp; POST /approve
            </code>
            <Button asChild size="sm" variant="cobalt">
              <Link href="/passport">
                <span>Open Passport</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
