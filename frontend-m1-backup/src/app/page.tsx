"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BellRing,
  Calculator,
  FileCheck2,
  FileUp,
  GitBranch,
  ScanSearch,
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
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { formatInr } from "@/lib/utils";

const WORKSPACES = [
  {
    step: "01",
    href: "/intake",
    title: "Smart Intake",
    description:
      "Parse natural-language shipment descriptions or upload Commercial Invoice / Packing List PDFs into a Shipment Twin with slot-filling.",
    icon: FileUp,
    endpoint: "POST /api/v1/intake/parse",
  },
  {
    step: "02",
    href: "/hs-intelligence",
    title: "HS Intelligence",
    description:
      "BM25 ITC-HS retrieval, knit vs. woven disambiguation, SCOMET escalation gating, and mandatory human HS confirmation.",
    icon: ScanSearch,
    endpoint: "POST /api/v1/hs/classify & /confirm",
  },
  {
    step: "03",
    href: "/tradegraph",
    title: "TradeGraph & MarketRoute",
    description:
      "Interactive temporal policy graph (valid_from/valid_to filtering) and factual DE vs. AE vs. US market comparison.",
    icon: GitBranch,
    endpoint: "GET /api/v1/marketroute/graph & /compare",
  },
  {
    step: "04",
    href: "/benefitiq",
    title: "BenefitIQ Simulator",
    description:
      "Google OR-Tools CP-SAT constraint solver enforcing per-unit caps and statutory mutual exclusions with What-If testing.",
    icon: Calculator,
    endpoint: "POST /api/v1/benefitiq/evaluate & /whatif",
  },
  {
    step: "05",
    href: "/document-dna",
    title: "Document DNA & Risk",
    description:
      "Eight deterministic Invoice vs. Packing List cross-checks, 35/25/25/15 Readiness Score, one-click draft fixes, and experimental SHAP risk.",
    icon: FileCheck2,
    endpoint: "POST /api/v1/documents/check & /reconcile",
  },
  {
    step: "06",
    href: "/rulepulse",
    title: "RulePulse",
    description:
      "Simulate DGFT/CBIC regulatory updates, diff rule versions, and inspect open-shipment rupee deltas while pinning closed snapshots.",
    icon: BellRing,
    endpoint: "POST /api/v1/rulepulse/simulate",
  },
  {
    step: "07",
    href: "/passport",
    title: "Export Readiness Passport",
    description:
      "Unified assessment assembly, CHA/Reviewer approval gate, and gated Live IMPEX JSON & Passport PDF export.",
    icon: Award,
    endpoint: "GET /api/v1/passport/{id} & /approve",
  },
];

export default function HomePage() {
  const { activeShipment, missingFields, backendHealth } =
    useShipmentContext();

  return (
    <div className="space-y-6">
      {/* Hero / Cockpit Status Banner */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="emerald">
                <ShieldCheck className="h-3 w-3" />
                PRAMAAN Cockpit
              </Badge>
              <Badge variant="outline">Three Brains, One Rule</Badge>
            </div>
            <CardTitle className="text-2xl font-bold text-slate-900">
              AI-Powered Export Compliance &amp; Incentive Intelligence
            </CardTitle>
            <CardDescription className="max-w-2xl">
              Deterministic rule evaluation, temporal policy graph traversal,
              OR-Tools CP-SAT incentive optimization, and pre-filing Document DNA
              reconciliation.
            </CardDescription>
          </div>

          <Button asChild size="lg">
            <Link href="/intake">
              <span>Start Shipment Intake</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </CardHeader>

        <CardContent className="grid gap-4 border-t border-border pt-5 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">Active Twin</p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {activeShipment ? activeShipment.shipment_id : "None selected"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">HS Gate Status</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {activeShipment?.hs_confirmed && activeShipment.confirmed_hs8
                ? `Confirmed (${activeShipment.confirmed_hs8})`
                : "Awaiting Confirmation"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">
              Shipment Value &amp; Route
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {activeShipment
                ? `${formatInr(activeShipment.fob_value_inr)} · IN → ${
                    activeShipment.destination_country
                  }`
                : "—"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-500">
              Mandatory Slots / API
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {activeShipment
                ? `${missingFields.length} missing slot(s)`
                : "Ready"}{" "}
              ·{" "}
              <span
                className={
                  backendHealth === "online"
                    ? "text-emerald-700"
                    : backendHealth === "offline"
                    ? "text-red-600"
                    : "text-amber-700"
                }
              >
                {backendHealth.toUpperCase()}
              </span>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Workspace Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {WORKSPACES.map((ws) => {
          const Icon = ws.icon;
          return (
            <Card
              key={ws.href}
              className="flex flex-col justify-between transition-shadow hover:shadow-md"
            >
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    STEP {ws.step}
                  </span>
                </div>
                <CardTitle>{ws.title}</CardTitle>
                <CardDescription className="leading-relaxed">
                  {ws.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2 border-t border-border pt-4">
                <code className="truncate font-mono text-[11px] text-slate-500">
                  {ws.endpoint}
                </code>
                <Button asChild size="sm" variant="outline">
                  <Link href={ws.href}>
                    <span>Open</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
