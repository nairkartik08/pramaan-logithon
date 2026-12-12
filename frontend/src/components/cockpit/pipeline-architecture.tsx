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
import type { PassportResponse, WorkflowStageInfo } from "@/types/pramaan";

interface PipelineArchitectureProps {
  livePassport: PassportResponse | null;
}

function StageStatusBadge({
  info,
  fallback,
}: {
  info?: WorkflowStageInfo;
  fallback: { label: string; variant: "emerald" | "amber" | "blue" | "red" | "outline" };
}) {
  if (!info) {
    return (
      <Badge variant={fallback.variant} className="font-mono">
        {fallback.label}
      </Badge>
    );
  }
  const map: Record<
    WorkflowStageInfo["status"],
    { label: string; variant: "emerald" | "amber" | "blue" | "red" | "outline" }
  > = {
    not_started: { label: "Not Started", variant: "outline" },
    in_progress: { label: "In Progress", variant: "blue" },
    completed: { label: "Completed", variant: "emerald" },
    locked: { label: "Locked", variant: "amber" },
    correction_required: { label: "Correction Required", variant: "red" },
    review_required: { label: "Review Required", variant: "amber" },
    stale: { label: "Stale · Revalidate", variant: "amber" },
  };
  const cfg = map[info.status] ?? fallback;
  return (
    <Badge variant={cfg.variant} className="font-mono">
      {info.status === "completed" && <CheckCircle2 className="h-3 w-3" />}
      {info.status === "locked" && <Lock className="h-3 w-3" />}
      <span>{cfg.label}</span>
    </Badge>
  );
}

export function PipelineArchitecture({
  livePassport,
}: PipelineArchitectureProps) {
  const { activeShipment, missingFields, workflowGate, sessionAlerts } =
    useShipmentContext();
  const stages = workflowGate?.stages;
  const hsConfirmed = Boolean(
    activeShipment?.hs_confirmed && activeShipment?.confirmed_hs8
  );
  const docPassed = Boolean(
    stages?.document_dna?.status === "completed" ||
      (activeShipment?.doc_dna_passed && !activeShipment?.doc_dna_stale)
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-[#60A5FA]">
            7-Step Document-First Export Workflow
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[#F8FAFC]">
            Workspace Guide
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Complete Step 01 (Intake), Step 02 (Document Check), and Step 03 (HS
          Code Gate) sequentially before downstream rules and export filing.
        </p>
      </div>

      {/* Step 01, Step 02 & Step 03: Intake -> Document DNA -> HS Gate */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <FileUp className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 01 · Start Here
                  </p>
                  <CardTitle className="text-base">Shipment Intake</CardTitle>
                </div>
              </div>
              <StageStatusBadge
                info={stages?.intake}
                fallback={
                  activeShipment
                    ? missingFields.length > 0
                      ? { label: `${missingFields.length} needed`, variant: "amber" }
                      : { label: "In Progress", variant: "blue" }
                    : { label: "Not Started", variant: "outline" }
                }
              />
            </div>
            <CardDescription>
              Upload your Commercial Invoice &amp; Packing List (shipment text
              optional), extract fields, and complete mandatory exporter
              details.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Both mandatory docs + required fields
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/intake">
                <span>Open Intake</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className={docPassed ? "border-teal-500/30" : "border-amber-500/30"}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <FileCheck2 className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 02 · Mandatory Validation
                  </p>
                  <CardTitle className="text-base">Document Check</CardTitle>
                </div>
              </div>
              <StageStatusBadge
                info={stages?.document_dna}
                fallback={{ label: "Locked", variant: "amber" }}
              />
            </div>
            <CardDescription>
              3-way cross-check across Commercial Invoice, Packing List, and
              Shipment Twin. Blocking mismatches halt progression.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Unlocks Step 03 HS Intelligence
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/document-dna">
                <span>Open Check</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className={hsConfirmed ? "border-teal-500/30" : "border-amber-500/30"}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <ScanSearch className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 03 · Tariff Gate
                  </p>
                  <CardTitle className="text-base">HS Code Gate</CardTitle>
                </div>
              </div>
              <StageStatusBadge
                info={stages?.hs_intelligence}
                fallback={
                  hsConfirmed
                    ? { label: `HS ${activeShipment?.confirmed_hs8}`, variant: "emerald" }
                    : { label: "Locked", variant: "amber" }
                }
              />
            </div>
            <CardDescription>
              Verifies HS codes already declared on your documents or classifies
              pending items against ITC-HS before confirming.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Unlocks Rules, Benefits &amp; Export
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">
                <span>Verify / Confirm HS</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Steps 04 & 05: Rules & Incentives */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <GitBranch className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 04 · Compliance
                  </p>
                  <CardTitle className="text-base">
                    Rules &amp; Markets
                  </CardTitle>
                </div>
              </div>
              <StageStatusBadge
                info={stages?.tradegraph}
                fallback={
                  hsConfirmed
                    ? { label: "Ready", variant: "blue" }
                    : { label: "Locked", variant: "amber" }
                }
              />
            </div>
            <CardDescription>
              Check active export policies for your shipment date and compare
              Germany, UAE, and US market requirements.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Active rules &amp; required documents
            </span>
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <Calculator className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 05 · Incentives
                  </p>
                  <CardTitle className="text-base">
                    Incentive Calculator
                  </CardTitle>
                </div>
              </div>
              <StageStatusBadge
                info={stages?.benefitiq}
                fallback={
                  hsConfirmed
                    ? { label: "Ready", variant: "blue" }
                    : { label: "Locked", variant: "amber" }
                }
              />
            </div>
            <CardDescription>
              Calculate eligible RoSCTL, RoDTEP, and Duty Drawback payouts with
              per-unit caps and scheme rules applied.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Optimal scheme stack &amp; what-if testing
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/benefitiq">
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Steps 06 & 07: Policy Updates & Final Approval */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <BellRing className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 06 · Alerts
                  </p>
                  <CardTitle className="text-base">
                    Policy Updates
                  </CardTitle>
                </div>
              </div>
              <Badge variant="outline" className="font-mono">
                {sessionAlerts.length} alert(s)
              </Badge>
            </div>
            <CardDescription>
              Preview how new DGFT or CBIC rate circulars change payouts on open
              shipments while leaving approved filings untouched.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Circular impact on open shipments
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/rulepulse">
                <span>Check Updates</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-[#60A5FA]">
                  <Award className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 07 · Sign-Off &amp; Export
                  </p>
                  <CardTitle className="text-base">
                    Approval &amp; Export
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
                  className="font-mono"
                >
                  {livePassport.approval_status}
                </Badge>
              ) : (
                <StageStatusBadge
                  info={stages?.passport}
                  fallback={
                    hsConfirmed
                      ? { label: "Ready for Review", variant: "blue" }
                      : { label: "Locked", variant: "amber" }
                  }
                />
              )}
            </div>
            <CardDescription>
              Review the complete readiness summary, record reviewer approval,
              and download your export filing JSON or printable report.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Reviewer sign-off &amp; filing download
            </span>
            <Button asChild size="sm" variant="cobalt">
              <Link href="/passport">
                <span>Open Export</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
