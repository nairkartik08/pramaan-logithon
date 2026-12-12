"use client";

import React, { useState } from "react";
import { AlertCircle, FileUp } from "lucide-react";

import {
  DocumentUploader,
  type AttachedDocumentItem,
} from "@/components/intake/document-uploader";
import { MissingFieldsForm } from "@/components/intake/missing-fields-form";
import { ShipmentDetailsForm } from "@/components/intake/shipment-details-form";
import { ShipmentPrompt } from "@/components/intake/shipment-prompt";
import { ShipmentSummary } from "@/components/intake/shipment-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";
import type { IntakeScenarioPreset } from "@/lib/intake-mock";

export default function SmartIntakePage() {
  const {
    activeShipment,
    hsCandidates,
    missingFields,
    requiredFields,
    extractionSource,
    extractionConflicts,
    extractionWarnings,
    shipmentSyncError,
    ingestIntakeResult,
    ingestShipmentRecord,
    updateActiveShipmentFields,
    confirmInferredOriginCountry,
  } = useShipmentContext();

  const [prompt, setPrompt] = useState(
    "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18"
  );
  const [shipmentDate, setShipmentDate] = useState("");
  const [documents, setDocuments] = useState<AttachedDocumentItem[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isReconcilingDocuments, setIsReconcilingDocuments] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  function handleAddFiles(
    files: File[],
    docType: "Commercial Invoice" | "Packing List"
  ) {
    const newItems: AttachedDocumentItem[] = files.map((file) => ({
      id: `${docType}-${file.name}-${Date.now()}-${Math.random()}`,
      docType,
      name: file.name,
      sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
      file,
    }));
    setDocuments((prev) => [...prev, ...newItems]);
  }

  function handleRemoveDocument(id: string) {
    setDocuments((prev) => prev.filter((doc) => doc.id !== id));
  }

  function handleSelectPreset(preset: IntakeScenarioPreset) {
    setPrompt(preset.prompt);
    const staged: AttachedDocumentItem[] = [];
    if (preset.mockInvoiceFile) {
      staged.push({
        id: `demo-inv-${preset.id}`,
        docType: "Commercial Invoice",
        name: preset.mockInvoiceFile,
        sizeLabel: "Sample PDF",
        isDemoSample: true,
      });
    }
    if (preset.mockPackingListFile) {
      staged.push({
        id: `demo-pkl-${preset.id}`,
        docType: "Packing List",
        name: preset.mockPackingListFile,
        sizeLabel: "Sample PDF",
        isDemoSample: true,
      });
    }
    setDocuments(staged);
  }

  async function handleParse() {
    setIsParsing(true);
    setParseError(null);
    try {
      const invoice = documents.find(
        (document) =>
          document.docType === "Commercial Invoice" && document.file
      )?.file;
      const packingList = documents.find(
        (document) => document.docType === "Packing List" && document.file
      )?.file;

      const res = await api.parseIntake({
        prompt,
        shipmentDate: shipmentDate || undefined,
        commercialInvoice: invoice,
        packingList,
      });
      ingestIntakeResult(res);
      setDocuments([]);
    } catch (err) {
      if (err instanceof ApiError) {
        setParseError(`API ${err.status}: ${err.detail}`);
      } else {
        setParseError(
          "Could not reach the intake service. Check that the backend server is running."
        );
      }
    } finally {
      setIsParsing(false);
    }
  }

  async function handleAddDocumentsToShipment() {
    if (!activeShipment) return;
    const invoice = documents.find(
      (document) =>
        document.docType === "Commercial Invoice" && document.file
    )?.file;
    const packingList = documents.find(
      (document) => document.docType === "Packing List" && document.file
    )?.file;
    if (!invoice && !packingList) {
      setParseError("Attach a Commercial Invoice or Packing List PDF to continue.");
      return;
    }

    setIsReconcilingDocuments(true);
    setParseError(null);
    try {
      const record = await api.addShipmentDocuments(activeShipment.shipment_id, {
        commercialInvoice: invoice,
        packingList,
      });
      ingestShipmentRecord(record);
      setDocuments([]);
    } catch (error) {
      setParseError(
        error instanceof ApiError
          ? `API ${error.status}: ${error.detail}`
          : "Could not reconcile the uploaded documents. Check the backend service and retry."
      );
    } finally {
      setIsReconcilingDocuments(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 01
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Shipment Intake
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Enter your shipment details or attach a Commercial Invoice and
            Packing List to create your shipment summary and fill any missing
            compliance fields.
          </p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Column: Prompt Composer & Document Uploader */}
        <div className="space-y-6 xl:col-span-6">
          <ShipmentPrompt
            prompt={prompt}
            shipmentDate={shipmentDate}
            onPromptChange={setPrompt}
            onDateChange={setShipmentDate}
            onSelectPreset={handleSelectPreset}
            onParse={handleParse}
            canSubmit={Boolean(
              prompt.trim() || documents.some((document) => document.file)
            )}
            isParsing={isParsing}
          />
          {parseError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                strokeWidth={1.5}
              />
              <span>{parseError}</span>
            </div>
          )}
          {shipmentSyncError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200"
            >
              Saved shipment synchronization failed: {shipmentSyncError}
            </div>
          )}
          <DocumentUploader
            documents={documents}
            onAddFiles={handleAddFiles}
            onRemoveDocument={handleRemoveDocument}
          />
          {activeShipment &&
            documents.some((document) => document.file) && (
              <Button
                type="button"
                variant="cobalt"
                disabled={isReconcilingDocuments || isParsing}
                onClick={() => void handleAddDocumentsToShipment()}
              >
                {isReconcilingDocuments
                  ? "Reconciling Documents..."
                  : `Add Documents to ${activeShipment.shipment_id}`}
              </Button>
            )}
        </div>

        {/* Right Column: Shipment Twin Summary & Slot-Filling */}
        <div className="space-y-6 xl:col-span-6">
          {activeShipment ? (
            <>
              <ShipmentSummary
                shipment={activeShipment}
                hsCandidates={hsCandidates}
                extractionSource={extractionSource}
                extractionConflicts={extractionConflicts}
                extractionWarnings={extractionWarnings}
                missingFields={missingFields}
                requiredFields={requiredFields}
                onConfirmInferredOriginCountry={confirmInferredOriginCountry}
              />
              <MissingFieldsForm
                shipment={activeShipment}
                missingFields={missingFields}
                requiredFields={requiredFields}
                onApplySlots={updateActiveShipmentFields}
              />
              <ShipmentDetailsForm
                shipment={activeShipment}
                extractionConflicts={extractionConflicts}
                onSave={updateActiveShipmentFields}
              />
            </>
          ) : (
            <Card className="border-dashed bg-[#050912]">
              <CardContent className="flex min-h-80 flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-[#091020] text-[#60A5FA]">
                  <FileUp className="h-6 w-6" strokeWidth={1.5} />
                </div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[#F8FAFC]">
                  No Shipment Created Yet
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
                  Pick a sample shipment or enter your own description on the
                  left, then click{" "}
                  <strong className="text-slate-200">
                    Create Shipment Record
                  </strong>
                  .
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
