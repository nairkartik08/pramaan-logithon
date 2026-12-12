"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Lock } from "lucide-react";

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
import type { WorkflowStageInfo } from "@/types/pramaan";

interface WorkflowGateGuardProps {
  stage: "document_dna" | "hs_intelligence" | "tradegraph" | "benefitiq" | "passport";
  allowNoShipment?: boolean;
  children: React.ReactNode;
}

function stageReturnRoute(
  stage: WorkflowGateGuardProps["stage"],
  stages?: Record<string, WorkflowStageInfo>
): { href: string; label: string } {
  if (stage === "document_dna") {
    return { href: "/intake", label: "Return to Step 01 · Shipment Intake" };
  }
  if (stages && stages.document_dna && !stages.document_dna.unlocked) {
    return { href: "/intake", label: "Return to Step 01 · Shipment Intake" };
  }
  if (stage === "hs_intelligence") {
    return { href: "/document-dna", label: "Return to Step 02 · Document Check" };
  }
  if (stages && stages.hs_intelligence && !stages.hs_intelligence.unlocked) {
    return { href: "/document-dna", label: "Return to Step 02 · Document Check" };
  }
  if (stages && stages.passport && !stages.tradegraph?.unlocked) {
    return { href: "/hs-intelligence", label: "Return to Step 03 · HS Code Gate" };
  }
  return { href: "/hs-intelligence", label: "Return to Step 03 · HS Code Gate" };
}

export function WorkflowGateGuard({
  stage,
  allowNoShipment = true,
  children,
}: WorkflowGateGuardProps) {
  const { activeShipment, workflowGate } = useShipmentContext();

  const isPersistedShipment = Boolean(
    activeShipment &&
      !activeShipment.shipment_id.startsWith("PREVIEW-") &&
      !activeShipment.shipment_id.startsWith("SHP-PASSPORT-")
  );

  if (!activeShipment) {
    if (allowNoShipment) return <>{children}</>;
    return (
      <Card className="border-amber-500/35 bg-[#050912]">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" strokeWidth={1.5} />
            <Badge variant="amber" className="font-mono">
              Locked
            </Badge>
          </div>
          <CardTitle>Complete Shipment Intake First</CardTitle>
          <CardDescription>
            Create or select a shipment and pass Document Check before opening this stage.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="cobalt" size="sm">
            <Link href="/intake">
              <ArrowLeft className="h-4 w-4" />
              <span>Go to Step 01 · Shipment Intake</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!isPersistedShipment) {
    return <>{children}</>;
  }

  const stageInfo = workflowGate?.stages?.[stage];
  if (stageInfo && stageInfo.unlocked) {
    return <>{children}</>;
  }

  // Fallback checks if workflowGate is still hydrating from backend
  if (!workflowGate) {
    if (stage === "hs_intelligence" && activeShipment.doc_dna_passed && !activeShipment.doc_dna_stale) {
      return <>{children}</>;
    }
    if (
      (stage === "tradegraph" || stage === "benefitiq" || stage === "passport") &&
      activeShipment.doc_dna_passed &&
      !activeShipment.doc_dna_stale &&
      activeShipment.hs_confirmed
    ) {
      return <>{children}</>;
    }
  }

  const returnTarget = stageReturnRoute(stage, workflowGate?.stages);
  const reasons =
    stageInfo?.blocking_reasons && stageInfo.blocking_reasons.length > 0
      ? stageInfo.blocking_reasons
      : [
          stage === "document_dna"
            ? "Complete all required shipment fields and upload all 8 mandatory documents in Shipment Intake."
            : stage === "hs_intelligence"
            ? "Resolve Document Check discrepancies to unlock HS Verification & Classification."
            : "Confirm the 8-digit ITC-HS classification after passing Document Check.",
        ];

  return (
    <Card className="border-amber-500/40 bg-[#050912]">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" strokeWidth={1.5} />
            <Badge variant="amber" className="font-mono">
              Stage Locked
            </Badge>
            {workflowGate?.workflow_state && (
              <Badge variant="outline" className="font-mono text-[11px]">
                State: {workflowGate.workflow_state}
              </Badge>
            )}
          </div>
          <span className="font-mono text-xs text-slate-400">
            {activeShipment.shipment_id} (rev {activeShipment.shipment_revision ?? 1})
          </span>
        </div>
        <CardTitle className="text-lg text-[#F8FAFC]">
          Prerequisites Not Satisfied for {stageInfo?.label ?? stage.replace("_", " ")}
        </CardTitle>
        <CardDescription>
          PRAMAAN enforces a strict document-first workflow so incomplete or mismatched shipment data cannot advance downstream.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-amber-500/30 bg-[#091020] p-4 space-y-2">
          <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Required Before Continuing</span>
          </p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-200">
            {reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="cobalt" size="sm">
            <Link href={returnTarget.href}>
              <ArrowLeft className="h-4 w-4" />
              <span>{returnTarget.label}</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/cockpit">View Workflow Overview</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
