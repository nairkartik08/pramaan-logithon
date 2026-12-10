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
          <p className="font-mono text-xs text-[#60A5FA]">
            7-Step Export Workflow
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[#F8FAFC]">
            Workspace Guide
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Complete steps 1 and 2 first, then review rules, incentives, documents,
          and final sign-off.
        </p>
      </div>

      {/* Step 1 & 2: Setup & HS Code Confirmation */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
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
              {activeShipment ? (
                missingFields.length > 0 ? (
                  <Badge variant="amber">
                    {missingFields.length} detail(s) needed
                  </Badge>
                ) : (
                  <Badge variant="emerald">Ready</Badge>
                )
              ) : (
                <Badge variant="outline">Start Here</Badge>
              )}
            </div>
            <CardDescription>
              Describe your shipment or upload your Commercial Invoice and
              Packing List to extract exporter and product details.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Extracts quantities, values &amp; compliance details
            </span>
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
            hsConfirmed ? "border-teal-500/30" : "border-amber-500/30"
          }
        >
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <ScanSearch className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 02 · Required Gate
                  </p>
                  <CardTitle className="text-base">HS Code Gate</CardTitle>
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
                  Needs Confirmation
                </Badge>
              )}
            </div>
            <CardDescription>
              Review suggested 8-digit ITC-HS codes, answer fabric or product
              questions, and confirm your code before running checks.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              Unlocks rules, incentives &amp; export filing
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">
                <span>Confirm HS</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Steps 3, 4 & 5: Rules, Incentives & Document Checks */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <GitBranch className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 03 · Compliance
                  </p>
                  <CardTitle className="text-base">
                    Rules &amp; Markets
                  </CardTitle>
                </div>
              </div>
              <Badge variant={hsConfirmed ? "blue" : "amber"}>
                {hsConfirmed ? "Ready" : "Needs HS"}
              </Badge>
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
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <Calculator className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 04 · Incentives
                  </p>
                  <CardTitle className="text-base">
                    Incentive Calculator
                  </CardTitle>
                </div>
              </div>
              <Badge variant={hsConfirmed ? "blue" : "amber"}>
                {hsConfirmed ? "Ready" : "Needs HS"}
              </Badge>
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

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-[#091020] text-slate-300">
                  <FileCheck2 className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    Step 05 · Verification
                  </p>
                  <CardTitle className="text-base">
                    Document Check
                  </CardTitle>
                </div>
              </div>
              <Badge variant="emerald">Ready</Badge>
            </div>
            <CardDescription>
              Cross-check your Commercial Invoice against your Packing List,
              fix mismatches in a safe draft, and review hold risk.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-border pt-4">
            <span className="text-xs text-slate-400">
              8 pairwise checks &amp; draft fixes
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href="/document-dna">
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Steps 6 & 7: Policy Updates & Final Approval */}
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
                <Badge variant={hsConfirmed ? "blue" : "amber"}>
                  {hsConfirmed ? "Ready for Review" : "Needs HS"}
                </Badge>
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
