"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Lock,
  RefreshCw,
} from "lucide-react";

import { DocumentComparisonTable } from "@/components/document-dna/document-comparison-table";
import { ReadinessGauge } from "@/components/document-dna/readiness-gauge";
import { ReconciliationPreview } from "@/components/document-dna/reconciliation-preview";
import { SHAPChart } from "@/components/document-dna/shap-chart";
import { WorkflowGateGuard } from "@/components/layout/workflow-gate-guard";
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
  const {
    activeShipment,
    workflowGate,
    replaceActiveShipmentDocument,
    refreshActiveShipment,
  } = useShipmentContext();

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
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const [replacingDoc, setReplacingDoc] = useState<
    "commercial_invoice" | "packing_list" | null
  >(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isPresetMode, setIsPresetMode] = useState<boolean>(() => !activeShipment);
  const [hasManualEdits, setHasManualEdits] = useState(false);
  const [checkTrigger, setCheckTrigger] = useState(0);
  const invReplaceRef = useRef<HTMLInputElement | null>(null);
  const pklReplaceRef = useRef<HTMLInputElement | null>(null);

  const hasPersistedPair = Boolean(
    activeShipment &&
      (activeShipment.source_documents ?? []).some(
        (d) =>
          d.is_active !== false &&
          (d.doc_type === "commercial_invoice" || d.doc_type === "packing_list")
      )
  );

  useEffect(() => {
    if (!activeShipment) return;
    const pair = buildDocPairFromShipment(activeShipment);
    setIsPresetMode(false);
    setHasManualEdits(false);
    setInvoice(pair.invoice);
    setPackingList(pair.packingList);
    setReconciliation(null);
  }, [
    activeShipment?.shipment_id,
    activeShipment?.shipment_revision,
    activeShipment?.source_documents?.length,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeInvoice = reconciliation ? reconciliation.draft_invoice : invoice;
  const activePackingList = reconciliation
    ? reconciliation.draft_packing_list
    : packingList;

  const usePersistedEndpoint = Boolean(
    activeShipment &&
      hasPersistedPair &&
      !isPresetMode &&
      !hasManualEdits &&
      !reconciliation
  );

  // 1. Analyze persisted shipment documents once per shipment/document/HS state
  useEffect(() => {
    if (!usePersistedEndpoint || !activeShipment) return;

    let cancelled = false;
    setIsChecking(true);
    setSyncError(null);

    api
      .analyzeShipmentDocuments(activeShipment.shipment_id)
      .then((docRes) => {
        if (cancelled) return;
        const nextInvoice =
          (docRes.invoice_extracted as DocumentPayload | null | undefined) ??
          invoice;
        const nextPackingList =
          (docRes.packing_list_extracted as DocumentPayload | null | undefined) ??
          packingList;

        if (docRes.invoice_extracted) {
          setInvoice(nextInvoice);
        }
        if (docRes.packing_list_extracted) {
          setPackingList(nextPackingList);
        }
        setLiveCheckResult(toExtendedResult(docRes));
        setLiveHoldRisk(
          docRes.hold_risk ?? mockPredictHoldRisk(nextInvoice, nextPackingList)
        );
        if (
          docRes.workflow_gate &&
          (docRes.workflow_gate.doc_dna_passed !== activeShipment.doc_dna_passed ||
            docRes.workflow_gate.workflow_state !== activeShipment.workflow_state)
        ) {
          void refreshActiveShipment();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLiveCheckResult(null);
        setLiveHoldRisk(null);
        setSyncError(
          err instanceof ApiError
            ? `Document check failed (${err.status}): ${err.detail}`
            : "Live document check server is unreachable. Retry to run verification."
        );
      })
      .finally(() => {
        if (!cancelled) setIsChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    usePersistedEndpoint,
    activeShipment?.shipment_id,
    activeShipment?.shipment_revision,
    activeShipment?.confirmed_hs8,
    activeShipment?.hs_confirmed,
    activeShipment?.source_documents?.length,
    checkTrigger,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2. Re-check ad-hoc preset, draft-edited, or non-persisted document pairs
  useEffect(() => {
    if (usePersistedEndpoint) return;

    let cancelled = false;
    setIsChecking(true);
    setSyncError(null);

    const invQty = Math.max(1, Number(activeInvoice.quantity ?? 1));
    const pklQty = Number(activePackingList.quantity ?? invQty);
    const invWt = Math.max(1, Number(activeInvoice.net_weight_kg ?? 1));
    const pklWt = Number(activePackingList.net_weight_kg ?? invWt);
    const qtyMismatchRatio = Math.abs(invQty - pklQty) / invQty;
    const weightMismatchRatio = Math.abs(invWt - pklWt) / invWt;
    const missingOrigin = String(
      activeInvoice.origin_declaration ?? activeInvoice.country_of_origin ?? ""
    ).trim()
      ? 0
      : 1;
    const missingCifIns =
      String(activeInvoice.incoterm ?? "FOB").toUpperCase() === "CIF" &&
      !String(activeInvoice.insurance_ref ?? "").trim() &&
      !Number(activeInvoice.insurance_charges ?? 0)
        ? 1
        : 0;

    Promise.all([
      api.checkDocuments(
        activeInvoice,
        activePackingList,
        isPresetMode ? null : activeShipment?.shipment_id
      ),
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
  }, [
    usePersistedEndpoint,
    activeInvoice,
    activePackingList,
    checkTrigger,
    isPresetMode,
    activeShipment?.shipment_id,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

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
      quantity: Number(invoice.quantity ?? 0) || undefined,
      net_weight_kg: Number(invoice.net_weight_kg ?? 0) || undefined,
      gross_weight_kg: Number(invoice.gross_weight_kg ?? 0) || undefined,
      hs_code: invoice.hs_code ? String(invoice.hs_code) : undefined,
      uqc: invoice.uqc ? String(invoice.uqc) : undefined,
      exporter_name: invoice.exporter_name
        ? String(invoice.exporter_name)
        : undefined,
      package_count:
        typeof invoice.package_count === "number"
          ? invoice.package_count
          : undefined,
      incoterm: invoice.incoterm ? String(invoice.incoterm) : undefined,
      insurance_ref:
        String(invoice.incoterm ?? "").toUpperCase() === "CIF" &&
        !String(invoice.insurance_ref ?? "").trim()
          ? "DRAFT-MARITIME-POLICY-001"
          : undefined,
      generate_origin_declaration: true,
    };
    setSyncError(null);
    try {
      const res = await api.reconcileDocuments(
        invoice,
        packingList,
        fixes,
        isPresetMode ? null : activeShipment?.shipment_id
      );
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
    setHasManualEdits(false);
    if (activeShipment) {
      const pair = buildDocPairFromShipment(activeShipment);
      setInvoice(pair.invoice);
      setPackingList(pair.packingList);
    }
  }

  function handleUpdateInvoice(patch: Partial<DocumentPayload>) {
    setReconciliation(null);
    setHasManualEdits(true);
    setInvoice((prev) => ({ ...prev, ...patch }));
  }

  function handleUpdatePackingList(patch: Partial<DocumentPayload>) {
    setReconciliation(null);
    setHasManualEdits(true);
    setPackingList((prev) => ({ ...prev, ...patch }));
  }

  async function handleReplaceDocument(
    docType: "commercial_invoice" | "packing_list",
    file: File | undefined
  ) {
    if (!file || !activeShipment) return;
    setReplacingDoc(docType);
    setReplaceError(null);
    try {
      await replaceActiveShipmentDocument(
        docType === "commercial_invoice"
          ? { commercialInvoice: file }
          : { packingList: file }
      );
      setReconciliation(null);
      setHasManualEdits(false);
      setCheckTrigger((n) => n + 1);
    } catch (err) {
      setReplaceError(
        err instanceof ApiError
          ? err.detail
          : "Could not upload the replacement document."
      );
    } finally {
      setReplacingDoc(null);
      if (docType === "commercial_invoice" && invReplaceRef.current) {
        invReplaceRef.current.value = "";
      }
      if (docType === "packing_list" && pklReplaceRef.current) {
        pklReplaceRef.current.value = "";
      }
    }
  }

  const isPersistedView = Boolean(
    activeShipment &&
      !isPresetMode &&
      !activeShipment.shipment_id.startsWith("PREVIEW-") &&
      !activeShipment.shipment_id.startsWith("SHP-PASSPORT-")
  );
  const stage3Unlocked = isPersistedView
    ? Boolean(
        !hasManualEdits &&
          !reconciliation &&
          (checkResult?.document_stage_passed ??
            workflowGate?.stages?.hs_intelligence?.unlocked)
      )
    : Boolean(checkResult?.passed || checkResult?.document_stage_passed);

  const stage2BlockingRules = useMemo(() => {
    if (!checkResult?.rules) return [];
    return checkResult.rules.filter(
      (r) =>
        r.blocks_approval &&
        r.status !== "MATCH" &&
        !(
          r.check === "hs_shipment_twin" &&
          r.status === "UNVERIFIED" &&
          !activeShipment?.hs_confirmed
        ) &&
        !(
          checkResult.hs_classification_pending &&
          (r.check === "hs_code_format" || r.check === "hs_code")
        )
    );
  }, [checkResult, activeShipment?.hs_confirmed]);

  return (
    <WorkflowGateGuard stage="document_dna">
      <div className="space-y-6">
        <input
          ref={invReplaceRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
          className="hidden"
          onChange={(e) =>
            void handleReplaceDocument("commercial_invoice", e.target.files?.[0])
          }
        />
        <input
          ref={pklReplaceRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
          className="hidden"
          onChange={(e) =>
            void handleReplaceDocument("packing_list", e.target.files?.[0])
          }
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue" className="font-mono">
                Step 02
              </Badge>
              {activeShipment && !isPresetMode && (
                <Badge variant="outline" className="font-mono">
                  {activeShipment.shipment_id} · rev{" "}
                  {activeShipment.shipment_revision ?? 1}
                </Badge>
              )}
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#111827]">
              Document Check &amp; Cross-Validation
            </h1>
            <p className="max-w-3xl text-sm text-slate-600">
              Compare your Commercial Invoice, Packing List, and Shipment Twin
              independently. Resolve blocking discrepancies before unlocking HS
              Verification &amp; Classification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild variant="outline" size="sm">
              <Link href="/intake">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Intake</span>
              </Link>
            </Button>
            {stage3Unlocked ? (
              <Button asChild variant="emerald" size="sm">
                <Link href="/hs-intelligence">
                  <span>Continue to HS Code Gate</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>
                <Lock className="h-3.5 w-3.5" />
                <span>Continue to HS Code Gate</span>
              </Button>
            )}
          </div>
        </div>

        {/* Progression Gate Banner & Individual Document Replacement Actions */}
        {isPersistedView && checkResult && (
          <Card
            className={
              stage3Unlocked
                ? "border-teal-500/40 bg-emerald-50"
                : "border-red-500/40 bg-red-50"
            }
          >
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {stage3Unlocked ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                  )}
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-slate-900">
                      {stage3Unlocked
                        ? checkResult.hs_classification_pending
                          ? "Document Checks Passed · HS Pending Step 03 Classification"
                          : "All Mandatory Document Checks Passed"
                        : hasManualEdits || reconciliation
                        ? "Draft Edits Only · Replace Affected Document or Revert to Verify"
                        : "Document Validation Failed · Step 03 HS Code Gate Locked"}
                    </p>
                    <p className="text-slate-600">
                      {stage3Unlocked
                        ? checkResult.hs_classification_pending
                          ? "Both documents agree cleanly and omit an HS code. You may continue to Step 03 to classify and confirm an HS code."
                          : "All mandatory document checks have passed. You may continue to HS Intelligence."
                        : "Resolve every highlighted discrepancy below before proceeding. Draft previews do not alter uploaded documents or bypass verification."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={replacingDoc !== null}
                    onClick={() => invReplaceRef.current?.click()}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>
                      {replacingDoc === "commercial_invoice"
                        ? "Replacing Invoice..."
                        : "Replace Commercial Invoice"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={replacingDoc !== null}
                    onClick={() => pklReplaceRef.current?.click()}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>
                      {replacingDoc === "packing_list"
                        ? "Replacing Packing List..."
                        : "Replace Packing List"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCheckTrigger((n) => n + 1)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Re-run Validation</span>
                  </Button>
                </div>
              </div>

              {replaceError && (
                <p role="alert" className="text-xs text-red-800">
                  {replaceError}
                </p>
              )}

              {!stage3Unlocked && stage2BlockingRules.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-red-500/25 bg-white p-3 text-xs text-slate-700">
                  {stage2BlockingRules.slice(0, 6).map((rule) => (
                    <li key={rule.rule_id} className="flex flex-wrap items-center gap-2">
                      <Badge variant="red" className="font-mono text-[10px]">
                        {rule.rule_id} · {rule.discrepancy_type ?? rule.status}
                      </Badge>
                      <span>{rule.message}</span>
                      {rule.suggested_action && rule.suggested_action !== "None" && (
                        <span className="text-teal-800">
                          Action: {rule.suggested_action}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

      {/* SRS Demo Preset Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <span className="font-mono text-xs text-slate-600">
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
                setHasManualEdits(false);
                setInvoice({ ...preset.invoice });
                setPackingList({ ...preset.packingList });
                setReconciliation(null);
              }}
            >
              {preset.label}
            </Button>
          ))}
          {isChecking && (
            <span className="ml-auto font-mono text-[11px] text-slate-600">
              Checking documents...
            </span>
          )}
        </CardContent>
      </Card>

      {syncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-slate-50 px-4 py-2.5 text-xs text-amber-900"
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

          <div className="grid w-full min-w-0 gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-8">
              <DocumentComparisonTable
                invoice={activeInvoice}
                packingList={activePackingList}
                checkResult={checkResult}
                isDraft={Boolean(reconciliation)}
                onUpdateInvoice={handleUpdateInvoice}
                onUpdatePackingList={handleUpdatePackingList}
              />
            </div>
            <div className="min-w-0 xl:col-span-4">
              <SHAPChart holdRisk={holdRisk} />
            </div>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-600">
            {isChecking
              ? "Running deterministic Document DNA checks on the server..."
              : "Live document verification could not be completed. Click Retry Live Check above."}
          </CardContent>
        </Card>
      )}
      </div>
    </WorkflowGateGuard>
  );
}




