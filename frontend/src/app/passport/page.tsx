"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { ApprovalGatePanel } from "@/components/passport/approval-gate-panel";
import { LiveImpexExportPanel } from "@/components/passport/live-impex-export-panel";
import { PassportSummaryCards } from "@/components/passport/passport-summary-cards";
import { WorkflowGateGuard } from "@/components/layout/workflow-gate-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import {
  mockApprovePassport,
  mockAssemblePassport,
  PASSPORT_SCENARIO_PRESETS,
  type PassportAuditEntry,
  type PassportScenarioPreset,
} from "@/lib/passport-mock";
import type { PassportApprovalRequest, PassportResponse } from "@/types/pramaan";

export default function PassportPage() {
  const {
    activeShipment,
    authUser,
    ingestShipmentRecord,
  } = useShipmentContext();

  const [selectedPresetId, setSelectedPresetId] = useState<string>(() =>
    activeShipment ? "active-twin" : PASSPORT_SCENARIO_PRESETS[0].id
  );
  const [passportState, setPassportState] = useState<{
    passport: PassportResponse;
    auditLog: PassportAuditEntry[];
  } | null>(() => {
    if (
      activeShipment &&
      !activeShipment.shipment_id.startsWith("SHP-PASSPORT-") &&
      !activeShipment.shipment_id.startsWith("PREVIEW-")
    ) {
      return null;
    }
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
  const [isLoadingPassport, setIsLoadingPassport] = useState(false);
  const [passportError, setPassportError] = useState<string | null>(null);
  const [loadedBackendAssessment, setLoadedBackendAssessment] = useState(false);

  const isPersistedActiveShipment = Boolean(
    activeShipment &&
      !activeShipment.shipment_id.startsWith("SHP-PASSPORT-") &&
      !activeShipment.shipment_id.startsWith("PREVIEW-")
  );

  useEffect(() => {
    if (!activeShipment) return;
    setSelectedPresetId("active-twin");
    if (
      activeShipment.shipment_id.startsWith("SHP-PASSPORT-") ||
      activeShipment.shipment_id.startsWith("PREVIEW-")
    ) {
      const assembled = mockAssemblePassport(activeShipment);
      setLoadedBackendAssessment(false);
      setPassportState({
        passport: assembled.passport,
        auditLog: [assembled.initialAudit],
      });
      return;
    }

    let cancelled = false;
    setIsLoadingPassport(true);
    setPassportError(null);
    void api
      .getPassport(activeShipment.shipment_id)
      .then((passport) => {
        if (cancelled) return;
        setPassportState({
          passport,
          auditLog: passport.audit_log ?? [],
        });
        setLoadedBackendAssessment(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPassportState(null);
        setPassportError(
          error instanceof ApiError
            ? `API ${error.status}: ${error.detail}`
            : "Could not load the persisted approval assessment."
        );
        setLoadedBackendAssessment(false);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPassport(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeShipment?.shipment_id]); // eslint-disable-line react-hooks/exhaustive-deps

  function loadFromPreset(preset: PassportScenarioPreset) {
    setSelectedPresetId(preset.id);
    setLoadedBackendAssessment(false);
    const assembled = mockAssemblePassport(preset.shipment, {
      invoice: preset.invoice,
      packingList: preset.packingList,
    });
    setPassportState({
      passport: assembled.passport,
      auditLog: [assembled.initialAudit],
    });
  }

  async function loadFromActiveTwin() {
    if (!activeShipment) return;
    setSelectedPresetId("active-twin");
    if (!isPersistedActiveShipment) {
      const assembled = mockAssemblePassport(activeShipment);
      setPassportState({
        passport: assembled.passport,
        auditLog: [assembled.initialAudit],
      });
      setLoadedBackendAssessment(false);
      return;
    }

    setIsLoadingPassport(true);
    setPassportError(null);
    try {
      const passport = await api.getPassport(activeShipment.shipment_id);
      setPassportState({ passport, auditLog: passport.audit_log ?? [] });
      setLoadedBackendAssessment(true);
    } catch (error) {
      setPassportState(null);
      setLoadedBackendAssessment(false);
      setPassportError(
        error instanceof ApiError
          ? `API ${error.status}: ${error.detail}`
          : "Could not load the persisted approval assessment."
      );
    } finally {
      setIsLoadingPassport(false);
    }
  }

  async function handleReassemble() {
    if (selectedPresetId === "active-twin" && activeShipment) {
      await loadFromActiveTwin();
      return;
    }
    const preset =
      PASSPORT_SCENARIO_PRESETS.find((p) => p.id === selectedPresetId) ??
      PASSPORT_SCENARIO_PRESETS[0];
    loadFromPreset(preset);
  }

  async function handleDecision(req: PassportApprovalRequest) {
    if (
      selectedPresetId === "active-twin" &&
      isPersistedActiveShipment &&
      activeShipment
    ) {
      const updated = await api.approvePassport(
        activeShipment.shipment_id,
        req
      );
      setPassportState({
        passport: updated,
        auditLog: updated.audit_log ?? [],
      });
      setLoadedBackendAssessment(true);
      if (authUser?.role !== "Compliance Reviewer") {
        const persistedRecord = await api.getOwnedShipment(
          activeShipment.shipment_id
        );
        ingestShipmentRecord(persistedRecord);
      }
      return;
    }

    if (selectedPresetId === "active-twin" && isPersistedActiveShipment) {
      throw new Error(
        "Persisted shipments require backend verification before approval."
      );
    }
    if (!passportState) {
      throw new Error("No assessment loaded.");
    }

    const { passport: updated, auditEntry } = mockApprovePassport(
      passportState.passport,
      req
    );
    setPassportState((prev) => ({
      passport: updated,
      auditLog: [auditEntry, ...(prev?.auditLog ?? [])],
    }));
  }

  return (
    <WorkflowGateGuard stage="benefitiq">
      <div className="space-y-6">
        {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 07
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Approval &amp; Filing Export
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Review the complete shipment assessment, record reviewer sign-off,
            and download your export filing JSON or printable report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href="/cockpit">
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Cockpit</span>
            </Link>
          </Button>
          <Button
            variant="cobalt"
            size="sm"
            disabled={isLoadingPassport}
            onClick={() => void handleReassemble()}
          >
            <RefreshCw className="h-4 w-4" />
            <span>Refresh Summary</span>
          </Button>
        </div>
      </div>

      {/* Twin / Preset Switcher */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <span className="font-mono text-xs text-slate-400">
            Shipment Source
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {activeShipment && (
              <Button
                type="button"
                size="sm"
                variant={
                  selectedPresetId === "active-twin" ? "cobalt" : "outline"
                }
                onClick={() => void loadFromActiveTwin()}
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

      {isLoadingPassport && (
        <p role="status" className="text-sm text-slate-400">
          Loading the persisted shipment assessment...
        </p>
      )}
      {passportError && (
        <p role="alert" className="text-sm text-red-300">
          {passportError}
        </p>
      )}

      {passportState &&
      (selectedPresetId !== "active-twin" ||
        !isPersistedActiveShipment ||
        loadedBackendAssessment) ? (
        <>
          <PassportSummaryCards passport={passportState.passport} />
          <ApprovalGatePanel
            passport={passportState.passport}
            defaultActor={authUser?.username ?? "Compliance Reviewer"}
            canReview={authUser?.role === "Compliance Reviewer"}
            auditLog={passportState.auditLog}
            onDecision={handleDecision}
          />
          <LiveImpexExportPanel
            passport={passportState.passport}
            backendMode={
              selectedPresetId === "active-twin" && isPersistedActiveShipment
            }
          />
        </>
      ) : (
        <Card>
          <CardContent className="py-8 text-center text-sm text-slate-400">
            {passportError
              ? "The persisted assessment could not be loaded. Retry before making a decision."
              : "Loading the backend assessment; sample data cannot approve this shipment."}
          </CardContent>
        </Card>
      )}
      </div>
    </WorkflowGateGuard>
  );
}
