"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardEdit,
  FileUp,
  Lock,
} from "lucide-react";

import {
  ALL_MANDATORY_SLOTS,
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
import type { ShipmentRecordResponse } from "@/types/pramaan";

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

function pickDocFiles(
  docs: AttachedDocumentItem[],
  docType: IntakeDocType
): File[] | undefined {
  const list = docs
    .filter((doc) => doc.docType === docType && doc.file)
    .map((doc) => doc.file as File);
  return list.length > 0 ? list : undefined;
}

function buildDocumentParams(docs: AttachedDocumentItem[]) {
  return {
    commercialInvoice: pickDocFile(docs, "Commercial Invoice"),
    packingList: pickDocFile(docs, "Packing List"),
    buyerPo: pickDocFiles(docs, "Buyer Purchase Order"),
    supplierInvoice: pickDocFiles(docs, "Supplier Invoice"),
    productionTechnicalSpecification: pickDocFiles(
      docs,
      "Production Technical Specification"
    ),
    manufacturerDeclaration: pickDocFiles(docs, "Manufacturer Declaration"),
    billOfLading: pickDocFiles(docs, "Bill of Lading"),
    countryOfOriginMarkingEvidence: pickDocFiles(
      docs,
      "Country of Origin Marking Evidence"
    ),
  };
}

function singleFileParam(docType: IntakeDocType, file: File) {
  switch (docType) {
    case "Commercial Invoice":
      return { commercialInvoice: file };
    case "Packing List":
      return { packingList: file };
    case "Buyer Purchase Order":
      return { buyerPo: file };
    case "Supplier Invoice":
      return { supplierInvoice: file };
    case "Production Technical Specification":
      return { productionTechnicalSpecification: file };
    case "Manufacturer Declaration":
      return { manufacturerDeclaration: file };
    case "Bill of Lading":
      return { billOfLading: file };
    case "Country of Origin Marking Evidence":
      return { countryOfOriginMarkingEvidence: file };
  }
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
    authUser,
    hsCandidates,
    missingFields,
    requiredFields,
    workflowGate,
    multiSourceFields,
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
    replaceActiveShipmentDocument,
    refreshActiveShipment,
    ingestIntakeResult,
    ingestShipmentRecord,
    updateActiveShipmentFields,
    confirmInferredOriginCountry,
    clearWorkspaceSession,
  } = useShipmentContext();

  const draftKey = activeShipment?.shipment_id ?? "__new__";
  const prompt =
    draftPrompts[draftKey] ?? activeShipment?.original_input_text ?? "";
  const shipmentDate =
    draftShipmentDates[draftKey] ?? activeShipment?.shipment_date ?? "";

  const [documents, setDocuments] = useState<AttachedDocumentItem[]>([]);
  const [stagedHashes, setStagedHashes] = useState<Record<string, string>>({});
  const [isParsing, setIsParsing] = useState(false);
  const [isReconcilingDocuments, setIsReconcilingDocuments] = useState(false);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [removingDocId, setRemovingDocId] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(
    null
  );
  const [lastSubmissionFailed, setLastSubmissionFailed] = useState(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    setDocuments([]);
    setStagedHashes({});
    setParseError(null);
    setSaveSuccessMessage(null);
    setLastSubmissionFailed(false);
  }, [activeShipment?.shipment_id]);

  const persistedDocuments = (activeShipment?.source_documents ?? []).filter(
    (doc) => doc.is_active !== false
  );

  async function handleAddFiles(files: File[], docType: IntakeDocType) {
    setParseError(null);
    setSaveSuccessMessage(null);
    const additions: AttachedDocumentItem[] = [];
    const nextHashes: Record<string, string> = {};
    const slotMeta = ALL_MANDATORY_SLOTS.find((s) => s.docType === docType);
    const allowMultiple = Boolean(slotMeta?.allowMultiple);

    for (const file of files) {
      if (file.size === 0) {
        setParseError(`${file.name} is empty and cannot be attached.`);
        continue;
      }
      if (file.size > 12 * 1024 * 1024) {
        setParseError(`${file.name} exceeds the 12 MB file size limit.`);
        continue;
      }
      const lowerName = file.name.toLowerCase();
      const isSupportedDoc =
        file.type === "application/pdf" ||
        file.type === "image/png" ||
        file.type === "image/jpeg" ||
        lowerName.endsWith(".pdf") ||
        lowerName.endsWith(".png") ||
        lowerName.endsWith(".jpg") ||
        lowerName.endsWith(".jpeg");
      if (!isSupportedDoc) {
        setParseError(
          `${file.name} must be a PDF, JPG, JPEG, or PNG document.`
        );
        continue;
      }

      const fileHash = await computeFileSha256(file);
      const isPersistedDuplicate = fileHash
        ? persistedDocuments.some((doc) => doc.sha256_hash === fileHash)
        : false;
      if (isPersistedDuplicate) {
        setParseError(`${file.name} is already attached to this shipment.`);
        continue;
      }

      const batchDuplicate = fileHash
        ? Object.values(nextHashes).includes(fileHash)
        : false;
      const isStagedDuplicate =
        batchDuplicate ||
        documents.some(
          (existing) =>
            (allowMultiple || existing.docType !== docType) &&
            ((fileHash && stagedHashes[existing.id] === fileHash) ||
              (!fileHash &&
                existing.name === file.name &&
                existing.file?.size === file.size))
        );
      if (isStagedDuplicate) {
        setParseError(`${file.name} is already selected.`);
        continue;
      }

      const id = `${docType}-${file.name}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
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

    // Stage all selected files cleanly so the user can attach across all 8 cards and click "Save All Documents"
    setDocuments((prev) => [
      ...(allowMultiple ? prev : prev.filter((item) => item.docType !== docType)),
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

  async function handleReplacePersistedDocument(
    documentId: string,
    docType: IntakeDocType,
    file: File
  ) {
    if (!activeShipment) return;
    if (file.size === 0) {
      setParseError(`${file.name} is empty and cannot replace an attachment.`);
      return;
    }
    setReplacingDocId(documentId);
    setParseError(null);
    try {
      await replaceActiveShipmentDocument({
        replaceDocumentId: documentId,
        ...singleFileParam(docType, file),
      });
    } catch (err) {
      setParseError(
        formatUserFriendlyIntakeError(
          err,
          `Could not replace ${docType}.`
        )
      );
    } finally {
      setReplacingDocId(null);
    }
  }

  async function handlePreviewPersistedDocument(
    documentId: string,
    filename: string
  ) {
    if (!activeShipment) return;
    setParseError(null);
    try {
      const { blob } = await api.downloadShipmentDocument(
        activeShipment.shipment_id,
        documentId
      );
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank", "noopener,noreferrer");
      if (!win) {
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setParseError(
        formatUserFriendlyIntakeError(
          err,
          `Could not preview or download ${filename}.`
        )
      );
    }
  }

  async function handleParse(allowEmptyDraft = false) {
    if (isParsing || isReconcilingDocuments) return;
    const reqId = ++requestSeqRef.current;
    setIsParsing(true);
    setParseError(null);

    const docParams = buildDocumentParams(documents);
    const hasPendingFiles = Object.values(docParams).some(Boolean);

    try {
      if (activeShipment) {
        const baselinePrompt = (
          activeShipment.original_input_text ?? ""
        ).trim();
        const promptChanged = Boolean(
          prompt.trim() && prompt.trim() !== baselinePrompt
        );
        const dateChanged =
          (shipmentDate || null) !== (activeShipment.shipment_date ?? null);

        if (promptChanged || hasPendingFiles) {
          const record = hasPendingFiles
            ? await saveAllDocumentsToShipment(
                activeShipment.shipment_id,
                documents,
                promptChanged ? prompt.trim() : undefined
              )
            : await api.addShipmentDocuments(activeShipment.shipment_id, {
                prompt: prompt.trim() || undefined,
              });
          if (reqId !== requestSeqRef.current) return;
          ingestShipmentRecord(record);
          if (hasPendingFiles) {
            setSaveSuccessMessage(
              `Saved ${documents.length} document${documents.length === 1 ? "" : "s"} to shipment ${record.shipment.shipment_id}.`
            );
            setDocuments([]);
            setStagedHashes({});
          }
        }
        if (dateChanged && shipmentDate) {
          await updateActiveShipmentFields({
            shipment_date: shipmentDate,
          });
        } else if (!promptChanged && !hasPendingFiles && activeShipment.product_description) {
          await updateActiveShipmentFields({
            product_description: activeShipment.product_description,
            ...(shipmentDate ? { shipment_date: shipmentDate } : {}),
          });
        }
        if (reqId !== requestSeqRef.current) return;
        setLastSubmissionFailed(false);
        return;
      }

      const res = await api.parseIntake({
        prompt,
        shipmentDate: shipmentDate || undefined,
        allowEmptyDraft,
        ...docParams,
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
          "Could not save shipment details or documents. Check your attached files and try again."
        )
      );
    } finally {
      if (reqId === requestSeqRef.current) {
        setIsParsing(false);
      }
    }
  }

  async function saveAllDocumentsToShipment(
    targetShipmentId: string,
    stagedDocs: AttachedDocumentItem[],
    promptOverride?: string
  ): Promise<ShipmentRecordResponse> {
    const replaceDocs: AttachedDocumentItem[] = [];
    const appendDocs: AttachedDocumentItem[] = [];
    for (const item of stagedDocs) {
      const slotMeta = ALL_MANDATORY_SLOTS.find(
        (s) => s.docType === item.docType
      );
      const hasExisting =
        slotMeta &&
        persistedDocuments.some((d) => d.doc_type === slotMeta.backendType);
      if (slotMeta && !slotMeta.allowMultiple && hasExisting) {
        replaceDocs.push(item);
      } else {
        appendDocs.push(item);
      }
    }

    let latestRecord: ShipmentRecordResponse | null = null;
    if (replaceDocs.length > 0) {
      latestRecord = await api.addShipmentDocuments(targetShipmentId, {
        prompt: promptOverride,
        replaceExisting: true,
        ...buildDocumentParams(replaceDocs),
      });
    }
    if (appendDocs.length > 0) {
      latestRecord = await api.addShipmentDocuments(targetShipmentId, {
        prompt: replaceDocs.length === 0 ? promptOverride : undefined,
        replaceExisting: false,
        ...buildDocumentParams(appendDocs),
      });
    }
    if (!latestRecord) {
      const refreshed = await refreshActiveShipment();
      if (!refreshed) {
        throw new Error("Could not verify saved shipment documents.");
      }
      return refreshed;
    }
    return latestRecord;
  }

  async function handleSaveAllDocuments() {
    if (isReconcilingDocuments || isParsing) return;
    setParseError(null);
    setSaveSuccessMessage(null);

    if (documents.length === 0) {
      if (!activeShipment) {
        setParseError("Attach at least one document to save.");
        return;
      }
      setIsReconcilingDocuments(true);
      try {
        const refreshed = await refreshActiveShipment();
        if (refreshed) {
          const count = refreshed.shipment.source_documents?.length ?? 0;
          setSaveSuccessMessage(
            `All ${count} document${count === 1 ? "" : "s"} verified and saved on ${refreshed.shipment.shipment_id}.`
          );
        }
      } catch (err) {
        setParseError(
          formatUserFriendlyIntakeError(
            err,
            "Could not verify saved documents from backend."
          )
        );
      } finally {
        setIsReconcilingDocuments(false);
      }
      return;
    }

    const reqId = ++requestSeqRef.current;
    setIsReconcilingDocuments(true);
    const savedCount = documents.length;
    try {
      if (activeShipment && authUser) {
        try {
          const record = await saveAllDocumentsToShipment(
            activeShipment.shipment_id,
            documents
          );
          if (reqId !== requestSeqRef.current) return;
          ingestShipmentRecord(record);
          setDocuments([]);
          setStagedHashes({});
          setLastSubmissionFailed(false);
          setSaveSuccessMessage(
            `Saved ${savedCount} document${savedCount === 1 ? "" : "s"} to shipment ${record.shipment.shipment_id}.`
          );
          return;
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) {
            throw err;
          }
          // Stale shipment ID in client cache -> fall through and create a fresh shipment with all staged files
        }
      }

      const res = await api.parseIntake({
        prompt,
        shipmentDate: shipmentDate || undefined,
        ...buildDocumentParams(documents),
      });
      if (reqId !== requestSeqRef.current) return;
      ingestIntakeResult(res);
      setLastSubmissionFailed(false);
      setDocuments([]);
      setStagedHashes({});
      setSaveSuccessMessage(
        `Created shipment ${res.shipment.shipment_id} and saved ${savedCount} document${savedCount === 1 ? "" : "s"}.`
      );
    } catch (error) {
      if (reqId !== requestSeqRef.current) return;
      setParseError(
        formatUserFriendlyIntakeError(
          error,
          "Could not save the uploaded documents. Please check the files and retry."
        )
      );
    } finally {
      if (reqId === requestSeqRef.current) {
        setIsReconcilingDocuments(false);
      }
    }
  }

  const uploadedCategoriesCount = ALL_MANDATORY_SLOTS.filter((slot) =>
    persistedDocuments.some((doc) => doc.doc_type === slot.backendType)
  ).length;
  const missingCategoriesFallback = ALL_MANDATORY_SLOTS.filter(
    (slot) => !persistedDocuments.some((doc) => doc.doc_type === slot.backendType)
  ).map((slot) => slot.docType);
  const mandatoryDocsReady = uploadedCategoriesCount === ALL_MANDATORY_SLOTS.length;
  const stage2Unlocked = workflowGate
    ? Boolean(workflowGate.stages?.document_dna?.unlocked)
    : mandatoryDocsReady && missingFields.length === 0;
  const intakeBlockingReasons =
    workflowGate?.stages?.intake?.blocking_reasons ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 01
            </Badge>
            <Badge
              variant={mandatoryDocsReady ? "emerald" : "amber"}
              className="font-mono text-[10px]"
            >
              Mandatory Documents: {uploadedCategoriesCount}/8 Uploaded
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#111827]">
            Shipment Intake
          </h1>
          <p className="max-w-3xl text-sm text-slate-600">
            Describe your shipment in English, Hindi or Marathi, or upload your
            Commercial Invoice, Packing List, and six supporting documents to
            create and validate your shipment draft. Shipment description is
            optional.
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
          className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-900"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
            strokeWidth={1.5}
          />
          <span>{parseError}</span>
        </div>
      )}
      {shipmentSyncError && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-900"
        >
          Saved shipment synchronization failed: {shipmentSyncError}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Column: Optional Prompt Composer & 8-Category Document Uploader */}
        <div className="space-y-6 xl:col-span-6">
          <ShipmentPrompt
            prompt={prompt}
            shipmentDate={shipmentDate}
            isResuming={Boolean(activeShipment)}
            onPromptChange={(value) => setPromptDraft(draftKey, value)}
            onDateChange={(value) => setShipmentDateDraft(draftKey, value)}
            onParse={() => void handleParse(false)}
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
            replacingDocId={replacingDocId}
            disabled={isParsing || isReconcilingDocuments}
            canSaveStaged={documents.some((doc) => Boolean(doc.file))}
            isSavingStaged={isParsing || isReconcilingDocuments}
            hasActiveShipment={Boolean(activeShipment)}
            saveSuccessMessage={saveSuccessMessage}
            onAddFiles={(files, docType) => void handleAddFiles(files, docType)}
            onRemoveDocument={handleRemoveDocument}
            onRemovePersistedDocument={(docId) =>
              void handleRemovePersistedDocument(docId)
            }
            onReplacePersistedDocument={(docId, docType, file) =>
              void handleReplacePersistedDocument(docId, docType, file)
            }
            onPreviewPersistedDocument={(docId, filename) =>
              void handlePreviewPersistedDocument(docId, filename)
            }
            onSaveStagedDocuments={() => void handleSaveAllDocuments()}
          />
        </div>

        {/* Right Column: Shipment Twin Summary & Slot-Filling */}
        <div className="space-y-6 xl:col-span-6">
          {activeShipment && !lastSubmissionFailed ? (
            <>
              {/* Document Check (Step 02) Handoff Gate */}
              <Card
                className={
                  stage2Unlocked
                    ? "border-teal-500/40 bg-emerald-50"
                    : "border-amber-500/35 bg-slate-50"
                }
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex items-start gap-2.5">
                    {stage2Unlocked ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    ) : (
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    )}
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        {stage2Unlocked
                          ? "Step 01 Complete · Ready for Document Check"
                          : "Step 02 Locked: Complete Shipment Intake First"}
                      </p>
                      <p className="text-slate-600">
                        {stage2Unlocked
                          ? "All 8 mandatory document categories and required shipment fields are complete. Continue to Step 02 Document Check."
                          : intakeBlockingReasons.length > 0
                          ? intakeBlockingReasons.join(" ")
                          : !mandatoryDocsReady
                          ? `Upload the following mandatory documents before continuing: ${missingCategoriesFallback.join(", ")}.`
                          : "Complete all required shipment fields to unlock Step 02 Document Check."}
                      </p>
                    </div>
                  </div>
                  {stage2Unlocked ? (
                    <Button asChild size="sm" variant="emerald">
                      <Link href="/document-dna">
                        <span>Continue to Document Check</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Continue to Document Check</span>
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
                workflowGate={workflowGate}
                multiSourceFields={multiSourceFields}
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
            <Card className="border-dashed bg-white">
              <CardContent className="flex min-h-80 flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-slate-50 text-blue-800">
                  <FileUp className="h-6 w-6" strokeWidth={1.5} />
                </div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[#111827]">
                  No Shipment Created Yet
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                  Upload your Commercial Invoice, Packing List, or supporting
                  documents on the left (description is optional) and click{" "}
                  <strong className="text-slate-700">
                    Save Uploaded Documents
                  </strong>{" "}
                  or{" "}
                  <strong className="text-slate-700">
                    Generate Shipment Fields
                  </strong>
                  , or open a manual draft right away.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isParsing}
                  onClick={() => void handleParse(true)}
                  className="mt-5"
                >
                  <ClipboardEdit className="h-4 w-4" />
                  <span>Fill Fields Manually (Without Description)</span>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}




