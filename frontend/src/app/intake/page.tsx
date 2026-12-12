"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, FileUp, Lock } from "lucide-react";

import {
  DocumentUploader,
  type AttachedDocumentItem,
  type IntakeDocType,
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

function formatUserFriendlyIntakeError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const cleaned = err.detail.replace(/^API\s+\d+:\s*/i, "").trim();
    return cleaned || fallback;
  }
  return fallback;
}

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
    clearWorkspaceSession,
  } = useShipmentContext();

  const [prompt, setPrompt] = useState("");
  const [shipmentDate, setShipmentDate] = useState("");
  const [documents, setDocuments] = useState<AttachedDocumentItem[]>([]);
  const [uploadedDocTypes, setUploadedDocTypes] = useState<string[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isReconcilingDocuments, setIsReconcilingDocuments] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [lastSubmissionFailed, setLastSubmissionFailed] = useState(false);

  useEffect(() => {
    if (!activeShipment) {
      setPrompt("");
      setShipmentDate("");
      setDocuments([]);
      setUploadedDocTypes([]);
      setParseError(null);
      setLastSubmissionFailed(false);
      return;
    }
    setPrompt(activeShipment.product_description || "");
    setShipmentDate(activeShipment.shipment_date ?? "");
    setDocuments([]);
    setParseError(null);
    setLastSubmissionFailed(false);
  }, [activeShipment?.shipment_id]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleAddFiles(files: File[], docType: IntakeDocType) {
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

  async function handleParse() {
    setIsParsing(true);
    setParseError(null);
    try {
      if (activeShipment) {
        await updateActiveShipmentFields({
          product_description: prompt.trim(),
          shipment_date: shipmentDate || null,
        });
        setLastSubmissionFailed(false);
        return;
      }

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
      setLastSubmissionFailed(false);
      const newlyUploaded: string[] = [];
      if (invoice) newlyUploaded.push("Commercial Invoice");
      if (packingList) newlyUploaded.push("Packing List");
      setUploadedDocTypes(newlyUploaded);
      setDocuments([]);
    } catch (err) {
      setLastSubmissionFailed(true);
      setParseError(
        formatUserFriendlyIntakeError(
          err,
          "Could not process your shipment description. Please check the details and try again."
        )
      );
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
    const optionalDocs = documents.filter(
      (doc) =>
        doc.file &&
        doc.docType !== "Commercial Invoice" &&
        doc.docType !== "Packing List"
    );
    if (!invoice && !packingList && optionalDocs.length === 0) {
      setParseError("Attach a Commercial Invoice or Packing List PDF to continue.");
      return;
    }

    setIsReconcilingDocuments(true);
    setParseError(null);
    try {
      if (invoice || packingList) {
        const record = await api.addShipmentDocuments(activeShipment.shipment_id, {
          commercialInvoice: invoice,
          packingList,
        });
        ingestShipmentRecord(record);
        const fallbackTypes = [
          ...(invoice ? ["Commercial Invoice"] : []),
          ...(packingList ? ["Packing List"] : []),
        ];
        setUploadedDocTypes((prev) =>
          Array.from(new Set([...prev, ...fallbackTypes]))
        );
      }
      if (optionalDocs.length > 0) {
        setUploadedDocTypes((prev) =>
          Array.from(new Set([...prev, ...optionalDocs.map((d) => d.docType)]))
        );
      }
      setDocuments([]);
    } catch (error) {
      setParseError(
        formatUserFriendlyIntakeError(
          error,
          "Could not process the uploaded documents. Please check the PDF files and retry."
        )
      );
    } finally {
      setIsReconcilingDocuments(false);
    }
  }

  const hasCommercialInvoice = uploadedDocTypes.some(
    (t) => t.toLowerCase() === "commercial invoice"
  );
  const hasPackingList = uploadedDocTypes.some(
    (t) => t.toLowerCase() === "packing list"
  );
  const mandatoryDocsReady = hasCommercialInvoice && hasPackingList;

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
        {activeShipment && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clearWorkspaceSession}
          >
            Create New Shipment
          </Button>
        )}
      </div>

      {parseError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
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
          className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          Saved shipment synchronization failed: {shipmentSyncError}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Column: Prompt Composer & Document Uploader */}
        <div className="space-y-6 xl:col-span-6">
          <ShipmentPrompt
            prompt={prompt}
            shipmentDate={shipmentDate}
            isResuming={Boolean(activeShipment)}
            onPromptChange={setPrompt}
            onDateChange={setShipmentDate}
            onParse={handleParse}
            canSubmit={Boolean(
              prompt.trim() || documents.some((document) => document.file)
            )}
            isParsing={isParsing}
          />
          <DocumentUploader
            documents={documents}
            uploadedDocTypes={uploadedDocTypes}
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
          {activeShipment && !lastSubmissionFailed ? (
            <>
              {/* Document DNA Handoff Gate */}
              <Card
                className={
                  mandatoryDocsReady
                    ? "border-teal-500/40 bg-[#051217]"
                    : "border-amber-500/35 bg-[#091020]"
                }
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex items-start gap-2.5">
                    {mandatoryDocsReady ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                    ) : (
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    )}
                    <div className="space-y-0.5 text-xs">
                      <p className="font-semibold text-white">
                        {mandatoryDocsReady
                          ? "Mandatory Documents Uploaded"
                          : "Document DNA Gate: Mandatory Documents Required"}
                      </p>
                      <p className="text-slate-400">
                        {mandatoryDocsReady
                          ? "Commercial Invoice and Packing List are stored. Proceed to Document DNA to run reconciliation."
                          : "Upload both Commercial Invoice and Packing List PDFs to unlock Document DNA."}
                      </p>
                    </div>
                  </div>
                  {mandatoryDocsReady ? (
                    <Button asChild size="sm" variant="emerald">
                      <Link href="/document-dna">
                        <span>Proceed to Document DNA</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Proceed to Document DNA</span>
                    </Button>
                  )}
                </CardContent>
              </Card>
              <ShipmentSummary
                shipment={activeShipment}
                hsCandidates={hsCandidates}
                extractionSource={extractionSource}
                extractionConflicts={extractionConflicts}
                extractionWarnings={extractionWarnings}
                missingFields={missingFields}
                requiredFields={requiredFields}
                mandatoryDocsReady={mandatoryDocsReady}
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
                  Enter your shipment description on the left, then click{" "}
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
