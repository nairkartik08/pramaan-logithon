"use client";

import React, { useEffect, useRef, useState } from "react";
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

async function computeFileSha256(file: File): Promise<string | null> {
  try {
    if (typeof window === "undefined" || !window.crypto?.subtle) {
      return null;
    }
    const buffer = await file.arrayBuffer();
    const hashBuffer = await window.crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

function pickDocFile(
  docs: AttachedDocumentItem[],
  docType: IntakeDocType
): File | undefined {
  return docs.find((doc) => doc.docType === docType && doc.file)?.file;
}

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
    draftPrompts,
    draftShipmentDates,
    setPromptDraft,
    setShipmentDateDraft,
    clearPromptDraft,
    removeActiveShipmentDocument,
    ingestIntakeResult,
    ingestShipmentRecord,
    updateActiveShipmentFields,
    confirmInferredOriginCountry,
    clearWorkspaceSession,
  } = useShipmentContext();

  const draftKey = activeShipment?.shipment_id ?? "__new__";
  const prompt =
    draftPrompts[draftKey] ??
    activeShipment?.original_input_text ??
    activeShipment?.product_description ??
    "";
  const shipmentDate =
    draftShipmentDates[draftKey] ?? activeShipment?.shipment_date ?? "";

  const [documents, setDocuments] = useState<AttachedDocumentItem[]>([]);
  const [stagedHashes, setStagedHashes] = useState<Record<string, string>>({});
  const [isParsing, setIsParsing] = useState(false);
  const [isReconcilingDocuments, setIsReconcilingDocuments] = useState(false);
  const [removingDocId, setRemovingDocId] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [lastSubmissionFailed, setLastSubmissionFailed] = useState(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setDocuments([]);
    setStagedHashes({});
    setParseError(null);
    setLastSubmissionFailed(false);
  }, [activeShipment?.shipment_id]);

  async function handleAddFiles(files: File[], docType: IntakeDocType) {
    setParseError(null);
    const persisted = activeShipment?.source_documents ?? [];
    const additions: AttachedDocumentItem[] = [];
    const nextHashes: Record<string, string> = {};

    for (const file of files) {
      if (file.size === 0) {
        setParseError(`${file.name} is empty and cannot be attached.`);
        continue;
      }
      const isPdf =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        setParseError(`${file.name} must be a PDF document (.pdf).`);
        continue;
      }

      const fileHash = await computeFileSha256(file);
      const isPersistedDuplicate = fileHash
        ? persisted.some((doc) => doc.sha256_hash === fileHash)
        : false;
      if (isPersistedDuplicate) {
        setParseError(`${file.name} is already attached to this shipment.`);
        continue;
      }

      const isStagedDuplicate = documents.some(
        (existing) =>
          existing.docType !== docType &&
          ((fileHash && stagedHashes[existing.id] === fileHash) ||
            (!fileHash &&
              existing.name === file.name &&
              existing.file?.size === file.size))
      );
      if (isStagedDuplicate) {
        setParseError(`${file.name} is already staged for another slot.`);
        continue;
      }

      const id = `${docType}-${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (fileHash) {
        nextHashes[id] = fileHash;
      }
      additions.push({
        id,
        docType,
        name: file.name,
        sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        file,
      });
    }

    if (additions.length === 0) return;

    setDocuments((prev) => [
      ...prev.filter((item) => item.docType !== docType),
      ...additions,
    ]);
    setStagedHashes((prev) => ({ ...prev, ...nextHashes }));
  }

  function handleRemoveDocument(id: string) {
    setDocuments((prev) => prev.filter((item) => item.id !== id));
    setStagedHashes((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  async function handleRemovePersistedDocument(documentId: string) {
    if (!activeShipment) return;
    setRemovingDocId(documentId);
    setParseError(null);
    try {
      await removeActiveShipmentDocument(documentId);
    } catch (err) {
      setParseError(
        formatUserFriendlyIntakeError(
          err,
          "Could not remove the uploaded document from this shipment."
        )
      );
    } finally {
      setRemovingDocId(null);
    }
  }

  async function handleParse() {
    if (isParsing || isReconcilingDocuments) return;
    const reqId = ++requestSeqRef.current;
    setIsParsing(true);
    setParseError(null);

    const commercialInvoice = pickDocFile(documents, "Commercial Invoice");
    const packingList = pickDocFile(documents, "Packing List");
    const buyerPo = pickDocFile(documents, "Buyer Purchase Order");
    const certificateOfOrigin = pickDocFile(documents, "Certificate of Origin");
    const supplierInvoice = pickDocFile(documents, "Supplier Invoice");

    try {
      if (activeShipment) {
        const baselinePrompt = (
          activeShipment.original_input_text ??
          activeShipment.product_description ??
          ""
        ).trim();
        const promptChanged = prompt.trim() !== baselinePrompt;
        const dateChanged =
          (shipmentDate || null) !== (activeShipment.shipment_date ?? null);
        const hasPendingFiles = Boolean(
          commercialInvoice ||
            packingList ||
            buyerPo ||
            certificateOfOrigin ||
            supplierInvoice
        );

        if (promptChanged || hasPendingFiles) {
          const record = await api.addShipmentDocuments(
            activeShipment.shipment_id,
            {
              prompt: prompt.trim() || undefined,
              commercialInvoice,
              packingList,
              buyerPo,
              certificateOfOrigin,
              supplierInvoice,
            }
          );
          if (reqId !== requestSeqRef.current) return;
          ingestShipmentRecord(record);
          if (hasPendingFiles) {
            setDocuments([]);
            setStagedHashes({});
          }
        }
        if (dateChanged) {
          await updateActiveShipmentFields({
            shipment_date: shipmentDate || null,
          });
        } else if (!promptChanged && !hasPendingFiles) {
          await updateActiveShipmentFields({
            product_description: activeShipment.product_description,
            shipment_date: shipmentDate || null,
          });
        }
        if (reqId !== requestSeqRef.current) return;
        setLastSubmissionFailed(false);
        return;
      }

      const res = await api.parseIntake({
        prompt,
        shipmentDate: shipmentDate || undefined,
        commercialInvoice,
        packingList,
        buyerPo,
        certificateOfOrigin,
        supplierInvoice,
      });
      if (reqId !== requestSeqRef.current) return;
      ingestIntakeResult(res);
      setLastSubmissionFailed(false);
      setDocuments([]);
      setStagedHashes({});
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      if (!activeShipment) {
        setLastSubmissionFailed(true);
      }
      setParseError(
        formatUserFriendlyIntakeError(
          err,
          "Could not process your shipment description. Please check the details and try again."
        )
      );
    } finally {
      if (reqId === requestSeqRef.current) {
        setIsParsing(false);
      }
    }
  }

  async function handleAddDocumentsToShipment() {
    if (!activeShipment || isReconcilingDocuments || isParsing) return;
    const commercialInvoice = pickDocFile(documents, "Commercial Invoice");
    const packingList = pickDocFile(documents, "Packing List");
    const buyerPo = pickDocFile(documents, "Buyer Purchase Order");
    const certificateOfOrigin = pickDocFile(documents, "Certificate of Origin");
    const supplierInvoice = pickDocFile(documents, "Supplier Invoice");

    if (
      !commercialInvoice &&
      !packingList &&
      !buyerPo &&
      !certificateOfOrigin &&
      !supplierInvoice
    ) {
      setParseError("Attach at least one PDF document to upload.");
      return;
    }

    const reqId = ++requestSeqRef.current;
    setIsReconcilingDocuments(true);
    setParseError(null);
    try {
      const record = await api.addShipmentDocuments(activeShipment.shipment_id, {
        commercialInvoice,
        packingList,
        buyerPo,
        certificateOfOrigin,
        supplierInvoice,
      });
      if (reqId !== requestSeqRef.current) return;
      ingestShipmentRecord(record);
      setDocuments([]);
      setStagedHashes({});
    } catch (error) {
      if (reqId !== requestSeqRef.current) return;
      setParseError(
        formatUserFriendlyIntakeError(
          error,
          "Could not process the uploaded documents. Please check the PDF files and retry."
        )
      );
    } finally {
      if (reqId === requestSeqRef.current) {
        setIsReconcilingDocuments(false);
      }
    }
  }

  const persistedDocuments = activeShipment?.source_documents ?? [];
  const hasCommercialInvoice = persistedDocuments.some(
    (doc) => doc.doc_type === "commercial_invoice"
  );
  const hasPackingList = persistedDocuments.some(
    (doc) => doc.doc_type === "packing_list"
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
            onPromptChange={(value) => setPromptDraft(draftKey, value)}
            onDateChange={(value) => setShipmentDateDraft(draftKey, value)}
            onParse={handleParse}
            onClear={() => clearPromptDraft(draftKey)}
            canSubmit={Boolean(
              prompt.trim() || documents.some((document) => document.file)
            )}
            isParsing={isParsing}
          />
          <DocumentUploader
            documents={documents}
            persistedDocuments={persistedDocuments}
            removingDocId={removingDocId}
            disabled={isParsing || isReconcilingDocuments}
            onAddFiles={(files, docType) => void handleAddFiles(files, docType)}
            onRemoveDocument={handleRemoveDocument}
            onRemovePersistedDocument={(docId) =>
              void handleRemovePersistedDocument(docId)
            }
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
