"use client";

import React, { useRef } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ShipmentDocumentSource } from "@/types/pramaan";

export type IntakeDocType =
  | "Commercial Invoice"
  | "Packing List"
  | "Buyer Purchase Order"
  | "Supplier Invoice"
  | "Production Technical Specification"
  | "Manufacturer Declaration"
  | "Bill of Lading"
  | "Country of Origin Marking Evidence";

export interface AttachedDocumentItem {
  id: string;
  docType: IntakeDocType;
  name: string;
  sizeLabel: string;
  file?: File;
}

interface SlotConfig {
  docType: IntakeDocType;
  backendType: ShipmentDocumentSource["doc_type"];
  displayTitle: string;
  description: string;
  allowMultiple?: boolean;
}

export const CORE_DOCUMENT_SLOTS: SlotConfig[] = [
  {
    docType: "Commercial Invoice",
    backendType: "commercial_invoice",
    displayTitle: "Commercial Invoice",
    description:
      "Extracts exporter, HS line items, FOB value, currency, and Incoterm.",
  },
  {
    docType: "Packing List",
    backendType: "packing_list",
    displayTitle: "Packing List",
    description:
      "Extracts package count, net/gross weights, UQC, and item quantities.",
  },
];

export const SUPPORTING_DOCUMENT_SLOTS: SlotConfig[] = [
  {
    docType: "Buyer Purchase Order",
    backendType: "buyer_po",
    displayTitle: "Buyer Purchase Order (PO)",
    description: "Upload the purchase order issued by the overseas buyer.",
  },
  {
    docType: "Supplier Invoice",
    backendType: "supplier_invoice",
    displayTitle: "Supplier Invoice",
    description:
      "Upload the supplier invoice associated with the goods or raw materials.",
    allowMultiple: true,
  },
  {
    docType: "Production Technical Specification",
    backendType: "production_technical_specification",
    displayTitle: "Production Technical Specification",
    description:
      "Upload the document containing product composition, manufacturing details and technical specifications.",
  },
  {
    docType: "Manufacturer Declaration",
    backendType: "manufacturer_declaration",
    displayTitle: "Manufacturer Declaration",
    description:
      "Upload the manufacturer's declaration relating to the exported goods.",
  },
  {
    docType: "Bill of Lading",
    backendType: "bill_of_lading",
    displayTitle: "Bill of Lading (B/L)",
    description:
      "Upload the shipment's Bill of Lading issued by the relevant carrier.",
  },
  {
    docType: "Country of Origin Marking Evidence",
    backendType: "country_of_origin_marking_evidence",
    displayTitle: "Country of Origin Marking Evidence",
    description:
      "Upload supporting evidence showing the country-of-origin marking on the product or packaging.",
    allowMultiple: true,
  },
];

export const ALL_MANDATORY_SLOTS: SlotConfig[] = [
  ...CORE_DOCUMENT_SLOTS,
  ...SUPPORTING_DOCUMENT_SLOTS,
];

const PERSISTED_DOC_LABELS: Record<
  ShipmentDocumentSource["doc_type"],
  IntakeDocType
> = {
  commercial_invoice: "Commercial Invoice",
  packing_list: "Packing List",
  buyer_po: "Buyer Purchase Order",
  supplier_invoice: "Supplier Invoice",
  production_technical_specification: "Production Technical Specification",
  manufacturer_declaration: "Manufacturer Declaration",
  bill_of_lading: "Bill of Lading",
  country_of_origin_marking_evidence: "Country of Origin Marking Evidence",
  certificate_of_origin: "Country of Origin Marking Evidence",
};

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "File";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getPersistedStatusLabel(doc: ShipmentDocumentSource): string {
  if (
    doc.doc_type !== "commercial_invoice" &&
    doc.doc_type !== "packing_list"
  ) {
    return "Uploaded — Content Not Analyzed";
  }
  if (doc.extraction_status === "unreadable") return "Unreadable";
  if (doc.extraction_status === "needs_review") return "Needs Review";
  return "Extracted";
}

interface DocumentUploaderProps {
  documents: AttachedDocumentItem[];
  persistedDocuments?: ShipmentDocumentSource[];
  removingDocId?: string | null;
  uploadingSlot?: IntakeDocType | null;
  replacingDocId?: string | null;
  disabled?: boolean;
  canSaveStaged?: boolean;
  isSavingStaged?: boolean;
  hasActiveShipment?: boolean;
  saveSuccessMessage?: string | null;
  onAddFiles: (files: File[], docType: IntakeDocType) => void;
  onRemoveDocument: (id: string) => void;
  onRemovePersistedDocument?: (documentId: string) => void;
  onReplacePersistedDocument?: (
    documentId: string,
    docType: IntakeDocType,
    file: File
  ) => void;
  onPreviewPersistedDocument?: (documentId: string, filename: string) => void;
  onSaveStagedDocuments?: () => void;
}

export function DocumentUploader({
  documents,
  persistedDocuments = [],
  removingDocId = null,
  uploadingSlot = null,
  replacingDocId = null,
  disabled = false,
  canSaveStaged = false,
  isSavingStaged = false,
  hasActiveShipment = false,
  saveSuccessMessage = null,
  onAddFiles,
  onRemoveDocument,
  onRemovePersistedDocument,
  onReplacePersistedDocument,
  onPreviewPersistedDocument,
  onSaveStagedDocuments,
}: DocumentUploaderProps) {
  const inputRefs = useRef<
    Partial<Record<IntakeDocType, HTMLInputElement | null>>
  >({});
  const replaceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const activePersisted = persistedDocuments.filter(
    (d) => d.is_active !== false
  );

  const persistedByType = new Map<IntakeDocType, ShipmentDocumentSource[]>();
  for (const doc of activePersisted) {
    const label = PERSISTED_DOC_LABELS[doc.doc_type];
    if (!label) continue;
    const list = persistedByType.get(label) ?? [];
    list.push(doc);
    persistedByType.set(label, list);
  }

  const missingCategories = ALL_MANDATORY_SLOTS.filter(
    (slot) => (persistedByType.get(slot.docType)?.length ?? 0) === 0
  ).map((slot) => slot.docType);
  const uploadedCategoryCount =
    ALL_MANDATORY_SLOTS.length - missingCategories.length;
  const completionPct = Math.round(
    (uploadedCategoryCount / ALL_MANDATORY_SLOTS.length) * 100
  );
  const canTriggerSave =
    Boolean(onSaveStagedDocuments) &&
    (documents.length > 0 || (hasActiveShipment && activePersisted.length > 0));
  const saveButtonLabel = isSavingStaged
    ? "Saving Documents..."
    : documents.length > 0
    ? `Save All Documents (${documents.length} Pending)`
    : activePersisted.length > 0
    ? `Save / Sync All Documents (${activePersisted.length} Saved)`
    : "Save All Documents";

  function renderSlotCard(slot: SlotConfig, isSupporting: boolean) {
    const persistedForSlot = persistedByType.get(slot.docType) ?? [];
    const stagedForSlot = documents.filter(
      (doc) => doc.docType === slot.docType && Boolean(doc.file)
    );
    const isSlotUploaded = persistedForSlot.length > 0;
    const isSlotUploading = uploadingSlot === slot.docType;

    const statusBadge = isSlotUploaded
      ? {
          label: isSupporting ? "Uploaded" : "Uploaded",
          variant: isSupporting ? ("blue" as const) : ("emerald" as const),
        }
      : stagedForSlot.length > 0
      ? { label: "Pending Upload", variant: "blue" as const }
      : { label: "Missing", variant: "amber" as const };

    return (
      <div
        key={slot.docType}
        className={`flex flex-col justify-between rounded-lg border bg-[#020408] p-3.5 ${
          isSlotUploaded
            ? isSupporting
              ? "border-blue-500/35"
              : "border-teal-500/35"
            : "border-dashed border-border"
        }`}
      >
        <div>
          <input
            ref={(el) => {
              inputRefs.current[slot.docType] = el;
            }}
            type="file"
            multiple={Boolean(slot.allowMultiple)}
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const list = e.target.files ? Array.from(e.target.files) : [];
              if (list.length > 0) onAddFiles(list, slot.docType);
              e.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <p className="font-mono text-xs font-medium text-slate-100">
                {slot.displayTitle}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="font-mono text-[9px] text-slate-300"
                >
                  Mandatory
                </Badge>
                <span className="font-mono text-[10px] text-slate-500">
                  PDF, JPG, JPEG, PNG
                  {slot.allowMultiple ? " · Multiple files" : ""}
                </span>
              </div>
            </div>
            <Badge variant={statusBadge.variant} className="font-mono text-[10px]">
              {statusBadge.label === "Uploaded" && (
                <CheckCircle2 className="h-3 w-3" />
              )}
              {statusBadge.label}
            </Badge>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {slot.description}
          </p>

          {/* Persisted files in this slot */}
          {persistedForSlot.length > 0 && (
            <div className="mt-3 space-y-2">
              {persistedForSlot.map((doc, idx) => {
                const docId = doc.document_id ?? null;
                const rowKey =
                  docId ??
                  `${doc.doc_type}-${doc.original_filename}-${doc.uploaded_at}-${idx}`;
                const isRemoving = Boolean(docId && removingDocId === docId);
                const isReplacing = Boolean(docId && replacingDocId === docId);
                return (
                  <div
                    key={rowKey}
                    className="rounded-md border border-border bg-[#050912] p-2.5 text-xs"
                  >
                    {docId && onReplacePersistedDocument && (
                      <input
                        ref={(el) => {
                          replaceInputRefs.current[docId] = el;
                        }}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            onReplacePersistedDocument(
                              docId,
                              slot.docType,
                              file
                            );
                          }
                          e.target.value = "";
                        }}
                      />
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-100">
                          {doc.original_filename}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                          {formatFileSize(doc.file_size)} ·{" "}
                          <span
                            className={
                              isSupporting ? "text-blue-300" : "text-teal-300"
                            }
                          >
                            {getPersistedStatusLabel(doc)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {docId && onPreviewPersistedDocument && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={disabled || isRemoving || isReplacing}
                          onClick={() =>
                            onPreviewPersistedDocument(
                              docId,
                              doc.original_filename
                            )
                          }
                          className="h-6 px-2 text-[10px] text-slate-300 hover:text-white"
                        >
                          {doc.mime_type?.startsWith("image/") ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          <span>Preview / Download</span>
                        </Button>
                      )}
                      {docId && onReplacePersistedDocument && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={disabled || isRemoving || isReplacing}
                          onClick={() => replaceInputRefs.current[docId]?.click()}
                          className="h-6 px-2 text-[10px] text-blue-300 hover:text-blue-200"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>{isReplacing ? "Replacing..." : "Replace"}</span>
                        </Button>
                      )}
                      {docId && onRemovePersistedDocument && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={disabled || isRemoving || isReplacing}
                          onClick={() => onRemovePersistedDocument(docId)}
                          className="h-6 px-2 text-[10px] text-slate-400 hover:bg-red-950/40 hover:text-red-300"
                        >
                          <X className="h-3 w-3" />
                          <span>{isRemoving ? "Removing..." : "Remove"}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pending local staged files in this slot */}
          {stagedForSlot.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {stagedForSlot.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-blue-500/30 bg-[#050912] px-2.5 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-100">
                        {doc.name}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {doc.sizeLabel} · Pending Upload
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {doc.file && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!doc.file) return;
                          const url = URL.createObjectURL(doc.file);
                          window.open(url, "_blank", "noopener,noreferrer");
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        aria-label={`Preview ${doc.name}`}
                      >
                        <Eye className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRemoveDocument(doc.id)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
                      aria-label={`Remove ${doc.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || isSlotUploading}
            onClick={() => inputRefs.current[slot.docType]?.click()}
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>
              {isSlotUploading
                ? "Uploading..."
                : isSlotUploaded && slot.allowMultiple
                ? "Add Another File"
                : isSlotUploaded
                ? "Upload Replacement"
                : "Upload File"}
            </span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-400" />
            <CardTitle>Shipment Documents</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {documents.length > 0 && (
              <Badge variant="blue" className="font-mono text-[10px]">
                {documents.length} Pending Save
              </Badge>
            )}
            <Badge
              variant={uploadedCategoryCount === 8 ? "emerald" : "amber"}
              className="font-mono text-[10px]"
            >
              Mandatory Documents: {uploadedCategoryCount}/8 Uploaded
            </Badge>
            {onSaveStagedDocuments && (
              <Button
                type="button"
                size="sm"
                variant={documents.length > 0 ? "cobalt" : activePersisted.length > 0 ? "emerald" : "outline"}
                disabled={disabled || isSavingStaged || !canTriggerSave}
                onClick={onSaveStagedDocuments}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{saveButtonLabel}</span>
              </Button>
            )}
          </div>
        </div>
        <CardDescription>
          Upload all 8 mandatory shipment documents (PDF, JPG, JPEG, or PNG).
          Only Commercial Invoice and Packing List are parsed for field extraction
          and cross-checking.
        </CardDescription>

        {/* Completion Progress Bar */}
        <div className="pt-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#020408]">
            <div
              className={`h-full transition-all duration-300 ${
                uploadedCategoryCount === 8 ? "bg-teal-500" : "bg-blue-500"
              }`}
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {missingCategories.length > 0 && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3 text-xs text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <p className="font-medium text-amber-100">
                  Upload the following mandatory documents before continuing:
                </p>
                <ul className="list-inside list-disc space-y-0.5 text-amber-200/90">
                  {missingCategories.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Primary Extraction Documents: Commercial Invoice & Packing List */}
        <div className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
            Commercial Invoice &amp; Packing List (Auto-Extracted)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {CORE_DOCUMENT_SLOTS.map((slot) => renderSlotCard(slot, false))}
          </div>
        </div>

        {/* Six Mandatory Supporting Documents (Upload & Storage Only) */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
              Mandatory Supporting Documents
            </p>
            <span className="font-mono text-[10px] text-slate-500">
              Upload-only · Content not analyzed
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {SUPPORTING_DOCUMENT_SLOTS.map((slot) =>
              renderSlotCard(slot, true)
            )}
          </div>
        </div>

        {saveSuccessMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-teal-500/40 bg-[#051217] px-3 py-2.5 text-xs text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            <span>{saveSuccessMessage}</span>
          </div>
        )}

        {onSaveStagedDocuments && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-slate-400">
              {documents.length > 0
                ? `${documents.length} pending document${documents.length === 1 ? "" : "s"} selected — click Save All Documents to store them and extract available invoice/packing fields.`
                : activePersisted.length > 0
                ? `${activePersisted.length} uploaded document${activePersisted.length === 1 ? "" : "s"} saved in backend (${uploadedCategoryCount}/8 mandatory categories).`
                : "Attach files in the document cards above, then click Save All Documents (no text description required)."}
            </p>
            <Button
              type="button"
              variant={documents.length > 0 ? "cobalt" : activePersisted.length > 0 ? "emerald" : "outline"}
              disabled={disabled || isSavingStaged || !canTriggerSave}
              onClick={onSaveStagedDocuments}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{saveButtonLabel}</span>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
