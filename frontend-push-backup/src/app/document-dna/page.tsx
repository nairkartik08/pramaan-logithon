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
import {
  buildDocPairFromShipment,
  DOC_DNA_PRESETS,
  mockPredictHoldRisk,
  mockReconcileDocuments,
  mockRun8Checks,
} from "@/lib/doc-dna-mock";
import type { DocReconcileResponse, DocumentPayload } from "@/types/pramaan";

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

  useEffect(() => {
    if (!activeShipment) return;
    const pair = buildDocPairFromShipment(activeShipment);
    setInvoice(pair.invoice);
    setPackingList(pair.packingList);
    setReconciliation(null);
  }, [activeShipment?.shipment_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeInvoice = reconciliation ? reconciliation.draft_invoice : invoice;
  const activePackingList = reconciliation
    ? reconciliation.draft_packing_list
    : packingList;

  const checkResult = useMemo(
    () => mockRun8Checks(activeInvoice, activePackingList),
    [activeInvoice, activePackingList]
  );

  const holdRisk = useMemo(
    () => mockPredictHoldRisk(activeInvoice, activePackingList),
    [activeInvoice, activePackingList]
  );

  function handleApplyFixes() {
    const res = mockReconcileDocuments(invoice, packingList, {
      quantity: Number(invoice.quantity ?? 0),
      net_weight_kg: Number(invoice.net_weight_kg ?? 0),
      insurance_ref:
        String(invoice.incoterm ?? "").toUpperCase() === "CIF" &&
        !String(invoice.insurance_ref ?? "").trim()
          ? "DRAFT-MARITIME-POLICY-001"
          : undefined,
      generate_origin_declaration: true,
    });
    setReconciliation(res);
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
              Workspace 05
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Deterministic Checks
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Document DNA &amp; Experimental Hold-Risk
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Execute 8 deterministic Commercial Invoice vs. Packing List checks,
            apply non-destructive draft reconciliation, and inspect separate
            experimental synthetic SHAP hold-risk drivers.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/rulepulse">
            <span>Proceed to RulePulse</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {/* SRS Demo Preset Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Document Scenarios:
          </span>
          {DOC_DNA_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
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
    </div>
  );
}
