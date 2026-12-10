"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { ApprovalGatePanel } from "@/components/passport/approval-gate-panel";
import { LiveImpexExportPanel } from "@/components/passport/live-impex-export-panel";
import { PassportSummaryCards } from "@/components/passport/passport-summary-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import {
  mockApprovePassport,
  mockAssemblePassport,
  PASSPORT_SCENARIO_PRESETS,
  type PassportAuditEntry,
  type PassportScenarioPreset,
} from "@/lib/passport-mock";
import type { PassportApprovalRequest, PassportResponse } from "@/types/pramaan";

export default function PassportPage() {
  const { activeShipment, userRole, updateActiveShipmentFields } =
    useShipmentContext();

  const [selectedPresetId, setSelectedPresetId] = useState<string>(() =>
    activeShipment ? "active-twin" : PASSPORT_SCENARIO_PRESETS[0].id
  );
  const [passportState, setPassportState] = useState<{
    passport: PassportResponse;
    auditLog: PassportAuditEntry[];
  }>(() => {
    if (activeShipment) {
      const assembled = mockAssemblePassport(activeShipment);
      return {
        passport: assembled.passport,
        auditLog: [assembled.initialAudit],
      };
    }
    const preset = PASSPORT_SCENARIO_PRESETS[0];
    const assembled = mockAssemblePassport(preset.shipment, {
      invoice: preset.invoice,
      packingList: preset.packingList,
    });
    return {
      passport: assembled.passport,
      auditLog: [assembled.initialAudit],
    };
  });

  useEffect(() => {
    if (!activeShipment) return;
    setSelectedPresetId("active-twin");
    const assembled = mockAssemblePassport(activeShipment);
    setPassportState({
      passport: assembled.passport,
      auditLog: [assembled.initialAudit],
    });
  }, [activeShipment?.shipment_id]); // eslint-disable-line react-hooks/exhaustive-deps

  function loadFromPreset(preset: PassportScenarioPreset) {
    setSelectedPresetId(preset.id);
    const assembled = mockAssemblePassport(preset.shipment, {
      invoice: preset.invoice,
      packingList: preset.packingList,
    });
    setPassportState({
      passport: assembled.passport,
      auditLog: [assembled.initialAudit],
    });
  }

  function loadFromActiveTwin() {
    if (!activeShipment) return;
    setSelectedPresetId("active-twin");
    const assembled = mockAssemblePassport(activeShipment);
    setPassportState({
      passport: assembled.passport,
      auditLog: [assembled.initialAudit],
    });
  }

  function handleReassemble() {
    if (selectedPresetId === "active-twin" && activeShipment) {
      loadFromActiveTwin();
      return;
    }
    const preset =
      PASSPORT_SCENARIO_PRESETS.find((p) => p.id === selectedPresetId) ??
      PASSPORT_SCENARIO_PRESETS[0];
    loadFromPreset(preset);
  }

  function handleDecision(req: PassportApprovalRequest) {
    const { passport: updated, auditEntry } = mockApprovePassport(
      passportState.passport,
      req
    );
    setPassportState((prev) => ({
      passport: updated,
      auditLog: [auditEntry, ...prev.auditLog],
    }));

    if (
      activeShipment &&
      activeShipment.shipment_id === updated.shipment.shipment_id
    ) {
      updateActiveShipmentFields({
        status: updated.approval_status === "approved" ? "approved" : "escalated",
      });
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace 07
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Mock Mode
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Export Readiness Passport
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Unified assessment combining confirmed HS8, BenefitIQ optimal stack,
            Document DNA readiness score, and experimental hold-risk telemetry
            behind a mandatory CHA approval gate for Live IMPEX JSON and PDF
            export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href="/cockpit">
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Cockpit</span>
            </Link>
          </Button>
          <Button variant="cobalt" size="sm" onClick={handleReassemble}>
            <RefreshCw className="h-4 w-4" />
            <span>Re-Assemble Passport</span>
          </Button>
        </div>
      </div>

      {/* Twin / Preset Switcher */}
      <Card className="border-slate-700/70 bg-[#050912]">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Passport Source
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {activeShipment && (
              <Button
                type="button"
                size="sm"
                variant={
                  selectedPresetId === "active-twin" ? "cobalt" : "outline"
                }
                onClick={loadFromActiveTwin}
              >
                Active Twin: {activeShipment.shipment_id}
              </Button>
            )}
            {PASSPORT_SCENARIO_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={selectedPresetId === preset.id ? "cobalt" : "outline"}
                onClick={() => loadFromPreset(preset)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <PassportSummaryCards passport={passportState.passport} />

      <ApprovalGatePanel
        passport={passportState.passport}
        defaultActor={`${userRole} Reviewer`}
        auditLog={passportState.auditLog}
        onDecision={handleDecision}
      />

      <LiveImpexExportPanel passport={passportState.passport} />
    </div>
  );
}
