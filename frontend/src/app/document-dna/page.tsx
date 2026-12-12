"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { DocumentComparisonTable } from "@/components/document-dna/document-comparison-table";
import { ReadinessGauge } from "@/components/document-dna/readiness-gauge";
import { ReconciliationPreview } from "@/components/document-dna/reconciliation-preview";
import { SHAPChart } from "@/components/document-dna/shap-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import {
  buildDocPairFromShipment,
  DOC_DNA_PRESETS,
  mockPredictHoldRisk,
  mockReconcileDocuments,
  mockRun8Checks,
  type ExtendedDocCheckResult,
} from "@/lib/doc-dna-mock";
import type {
  DocReconcileResponse,
  DocumentPayload,
  HoldRiskResponse,
} from "@/types/pramaan";

function toExtendedResult(
  base: DocReconcileResponse["after"]
): ExtendedDocCheckResult {
  const documentsScore = Math.max(
    0,
    100 - (base.high_severity_count * 20 + base.med_severity_count * 10)
  );
  const consistencyScore = Math.max(
    0,
    100 - (base.high_severity_count * 25 + base.med_severity_count * 10)
  );
  return {
    ...base,
    subScores: {
      compliance: 100,
      documents: documentsScore,
      consistency: consistencyScore,
      claims: 100,
    },
  };
}

export default function DocumentDnaPage() {
  const { activeShipment } = useShipmentContext();

  const [invoice, setInvoice] = useState<DocumentPayload>(
    () => buildDocPairFromShipment(activeShipment).invoice
  );
  const [packingList, setPackingList] = useState<DocumentPayload>(
    () => buildDocPairFromShipment(activeShipment).packingList
  );
  const [reconciliation, setReconciliation] =
    useState<DocReconcileResponse | null>(null);
  const [liveCheckResult, setLiveCheckResult] =
    useState<ExtendedDocCheckResult | null>(null);
  const [liveHoldRisk, setLiveHoldRisk] = useState<HoldRiskResponse | null>(
    null
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isPresetMode, setIsPresetMode] = useState<boolean>(() => !activeShipment);
  const [checkTrigger, setCheckTrigger] = useState(0);

  useEffect(() => {
    if (!activeShipment) return;
    const pair = buildDocPairFromShipment(activeShipment);
    setIsPresetMode(false);
    setInvoice(pair.invoice);
    setPackingList(pair.packingList);
    setReconciliation(null);
  }, [activeShipment?.shipment_id, activeShipment?.source_documents?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeInvoice = reconciliation ? reconciliation.draft_invoice : invoice;
  const activePackingList = reconciliation
    ? reconciliation.draft_packing_list
    : packingList;

  useEffect(() => {
    let cancelled = false;
    setIsChecking(true);
    setSyncError(null);

    const invQty = Math.max(1, Number(activeInvoice.quantity ?? 1));
    const pklQty = Number(activePackingList.quantity ?? invQty);
    const invWt = Math.max(1, Number(activeInvoice.net_weight_kg ?? 1));
    const pklWt = Number(activePackingList.net_weight_kg ?? invWt);
    const qtyMismatchRatio = Math.abs(invQty - pklQty) / invQty;
    const weightMismatchRatio = Math.abs(invWt - pklWt) / invWt;
    const missingOrigin = String(activeInvoice.origin_declaration ?? "").trim()
      ? 0
      : 1;
    const missingCifIns =
      String(activeInvoice.incoterm ?? "FOB").toUpperCase() === "CIF" &&
      !String(activeInvoice.insurance_ref ?? "").trim()
        ? 1
        : 0;

    Promise.all([
      api.checkDocuments(activeInvoice, activePackingList),
      api.predictHoldRisk({
        qty_mismatch_ratio: qtyMismatchRatio,
        weight_mismatch_ratio: weightMismatchRatio,
        missing_origin_decl: missingOrigin,
        missing_cif_insurance: missingCifIns,
      }),
    ])
      .then(([docRes, riskRes]) => {
        if (cancelled) return;
        setLiveCheckResult(toExtendedResult(docRes));
        setLiveHoldRisk(riskRes);
      })
      .catch((err) => {
        if (cancelled) return;
        setLiveCheckResult(null);
        setLiveHoldRisk(null);
        if (isPresetMode || !activeShipment) {
          setSyncError(
            err instanceof ApiError
              ? `Live check unavailable (${err.status}): showing local preset preview.`
              : "Live server unreachable: showing local preset preview."
          );
        } else {
          setSyncError(
            err instanceof ApiError
              ? `Document check failed (${err.status}): ${err.detail}`
              : "Live document check server is unreachable. Retry to run verification."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeInvoice, activePackingList, checkTrigger, isPresetMode, activeShipment]);

  const checkResult = useMemo(() => {
    if (liveCheckResult) return liveCheckResult;
    if (isPresetMode || !activeShipment) {
      return mockRun8Checks(activeInvoice, activePackingList);
    }
    return null;
  }, [liveCheckResult, isPresetMode, activeShipment, activeInvoice, activePackingList]);

  const holdRisk = useMemo(() => {
    if (liveHoldRisk) return liveHoldRisk;
    if (isPresetMode || !activeShipment) {
      return mockPredictHoldRisk(activeInvoice, activePackingList);
    }
    return null;
  }, [liveHoldRisk, isPresetMode, activeShipment, activeInvoice, activePackingList]);

  async function handleApplyFixes() {
    const fixes = {
      quantity: Number(invoice.quantity ?? 0),
      net_weight_kg: Number(invoice.net_weight_kg ?? 0),
      insurance_ref:
        String(invoice.incoterm ?? "").toUpperCase() === "CIF" &&
        !String(invoice.insurance_ref ?? "").trim()
          ? "DRAFT-MARITIME-POLICY-001"
          : undefined,
      generate_origin_declaration: true,
    };
    setSyncError(null);
    try {
      const res = await api.reconcileDocuments(invoice, packingList, fixes);
      setReconciliation(res);
      setLiveCheckResult(toExtendedResult(res.after));
    } catch (err) {
      if (isPresetMode || !activeShipment) {
        const fallback = mockReconcileDocuments(invoice, packingList, fixes);
        setReconciliation(fallback);
        setSyncError("Live server unreachable: preset fixes applied locally.");
      } else {
        setSyncError(
          err instanceof ApiError
            ? `Reconciliation failed (${err.status}): ${err.detail}`
            : "Live server unreachable: document reconciliation could not be saved."
        );
      }
    }
  }

  function handleResetDraft() {
    setReconciliation(null);
  }

  function handleUpdateInvoice(patch: Partial<DocumentPayload>) {
    setReconciliation(null);
    setInvoice((prev) => ({ ...prev, ...patch }));
  }

  function handleUpdatePackingList(patch: Partial<DocumentPayload>) {
    setReconciliation(null);
    setPackingList((prev) => ({ ...prev, ...patch }));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 05
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Document Check &amp; Risk Review
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Compare your Commercial Invoice against your Packing List, fix
            mismatches in a safe draft, and review customs hold risk indicators.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/rulepulse">
            <span>Continue to Policy Updates</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {/* SRS Demo Preset Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <span className="font-mono text-xs text-slate-400">
            Document Scenarios:
          </span>
          {DOC_DNA_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setIsPresetMode(true);
                setInvoice({ ...preset.invoice });
                setPackingList({ ...preset.packingList });
                setReconciliation(null);
              }}
            >
              {preset.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      {syncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-[#091020] px-4 py-2.5 text-xs text-amber-200"
        >
          <span>{syncError}</span>
          {!isPresetMode && activeShipment && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCheckTrigger((n) => n + 1)}
            >
              Retry Live Check
            </Button>
          )}
        </div>
      )}

      {isChecking && !syncError && (
        <div className="rounded-lg border border-border bg-[#050912] px-4 py-2 text-xs text-slate-400">
          Running live document cross-checks...
        </div>
      )}

      {checkResult && holdRisk ? (
        <>
          <ReadinessGauge
            result={checkResult}
            reconciled={Boolean(reconciliation)}
            onApplyFixes={handleApplyFixes}
            onResetDraft={handleResetDraft}
          />

          <ReconciliationPreview
            reconciliation={reconciliation}
            originalPackingList={packingList}
          />

          <div className="grid gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <DocumentComparisonTable
                invoice={activeInvoice}
                packingList={activePackingList}
                checkResult={checkResult}
                isDraft={Boolean(reconciliation)}
                onUpdateInvoice={handleUpdateInvoice}
                onUpdatePackingList={handleUpdatePackingList}
              />
            </div>
            <div className="xl:col-span-5">
              <SHAPChart holdRisk={holdRisk} />
            </div>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-400">
            {isChecking
              ? "Running deterministic Document DNA checks on the server..."
              : "Live document verification could not be completed. Click Retry Live Check above."}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
