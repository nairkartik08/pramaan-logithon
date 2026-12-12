"use client";

import React, { useRef } from "react";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type IntakeDocType =
  | "Commercial Invoice"
  | "Packing List"
  | "Buyer Purchase Order"
  | "Certificate of Origin"
  | "Supplier Invoice";

import type { ShipmentDocumentSource } from "@/types/pramaan";

export interface AttachedDocumentItem {
  id: string;
  docType: IntakeDocType;
  name: string;
  sizeLabel: string;
  file?: File;
}

const PERSISTED_DOC_LABELS: Record<ShipmentDocumentSource["doc_type"], IntakeDocType> = {
  commercial_invoice: "Commercial Invoice",
  packing_list: "Packing List",
  buyer_po: "Buyer Purchase Order",
  certificate_of_origin: "Certificate of Origin",
  supplier_invoice: "Supplier Invoice",
};

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "PDF";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface DocumentUploaderProps {
  documents: AttachedDocumentItem[];
  persistedDocuments?: ShipmentDocumentSource[];
  uploadedDocTypes?: string[];
  removingDocId?: string | null;
  disabled?: boolean;
  onAddFiles: (files: File[], docType: IntakeDocType) => void;
  onRemoveDocument: (id: string) => void;
  onRemovePersistedDocument?: (documentId: string) => void;
}

const MANDATORY_SLOTS: Array<{
  docType: IntakeDocType;
  description: string;
}> = [
  {
    docType: "Commercial Invoice",
    description:
      "Extracts exporter, HS line items, FOB value, currency, Incoterm.",
  },
  {
    docType: "Packing List",
    description:
      "Extracts package count, net/gross weights, UQC, and item quantities.",
  },
];

const OPTIONAL_SLOTS: Array<{
  docType: IntakeDocType;
  description: string;
}> = [
  {
    docType: "Buyer Purchase Order",
    description: "Optional buyer PO reference for cross-checking order terms.",
  },
  {
    docType: "Certificate of Origin",
    description: "Optional preferential or non-preferential origin certificate.",
  },
  {
    docType: "Supplier Invoice",
    description: "Optional domestic supplier invoice for input sourcing.",
  },
];

export function DocumentUploader({
  documents,
  persistedDocuments = [],
  uploadedDocTypes = [],
  removingDocId = null,
  disabled = false,
  onAddFiles,
  onRemoveDocument,
  onRemovePersistedDocument,
}: DocumentUploaderProps) {
  const inputRefs = useRef<Partial<Record<IntakeDocType, HTMLInputElement | null>>>(
    {}
  );

  const normalizedUploaded = new Set([
    ...uploadedDocTypes.map((t) => t.trim().toLowerCase()),
    ...persistedDocuments.map((d) =>
      PERSISTED_DOC_LABELS[d.doc_type].toLowerCase()
    ),
  ]);

  function getSlotStatus(docType: IntakeDocType, isMandatory: boolean) {
    const isUploadedInBackend = normalizedUploaded.has(docType.toLowerCase());
    const hasStagedFile = documents.some(
      (doc) => doc.docType === docType && Boolean(doc.file)
    );
    if (isUploadedInBackend) {
      return { label: "Uploaded", variant: "emerald" as const };
    }
    if (hasStagedFile) {
      return { label: "Ready to Upload", variant: "blue" as const };
    }
    return isMandatory
      ? { label: "Missing", variant: "amber" as const }
      : { label: "Optional", variant: "outline" as const };
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-400" />
            <CardTitle>Shipment Documents</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono text-[10px]">
            2 Mandatory · 3 Optional
          </Badge>
        </div>
        <CardDescription>
          Upload digital, text-based PDFs for this shipment. Both{" "}
          <strong className="text-slate-200">Commercial Invoice</strong> and{" "}
          <strong className="text-slate-200">Packing List</strong> are
          mandatory before proceeding to Document DNA.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Mandatory Documents */}
        <div className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
            Mandatory Documents
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {MANDATORY_SLOTS.map((slot) => {
              const status = getSlotStatus(slot.docType, true);
              return (
                <div
                  key={slot.docType}
                  className="rounded-lg border border-dashed border-border bg-[#020408] p-4"
                >
                  <input
                    ref={(el) => {
                      inputRefs.current[slot.docType] = el;
                    }}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const list = e.target.files
                        ? Array.from(e.target.files)
                        : [];
                      if (list.length > 0) onAddFiles(list, slot.docType);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-xs text-[#60A5FA]">
                      {slot.docType}
                    </p>
                    <Badge variant={status.variant} className="font-mono text-[10px]">
                      {status.label === "Uploaded" && (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {status.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {slot.description}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    className="mt-3"
                    onClick={() => inputRefs.current[slot.docType]?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Attach PDF</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Documents */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Optional Supporting Documents
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {OPTIONAL_SLOTS.map((slot) => {
              const status = getSlotStatus(slot.docType, false);
              return (
                <div
                  key={slot.docType}
                  className="rounded-lg border border-border bg-[#020408] p-3"
                >
                  <input
                    ref={(el) => {
                      inputRefs.current[slot.docType] = el;
                    }}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const list = e.target.files
                        ? Array.from(e.target.files)
                        : [];
                      if (list.length > 0) onAddFiles(list, slot.docType);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="font-mono text-[11px] text-slate-200">
                      {slot.docType}
                    </p>
                    <Badge variant={status.variant} className="font-mono text-[10px]">
                      {status.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {slot.description}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    className="mt-2.5 h-7 px-2.5 text-[11px]"
                    onClick={() => inputRefs.current[slot.docType]?.click()}
                  >
                    <Upload className="h-3 w-3" strokeWidth={1.5} />
                    <span>Attach</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Persisted Shipment Documents */}
        {persistedDocuments.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="font-mono text-[11px] uppercase tracking-wider text-teal-400">
              Saved Shipment Documents ({persistedDocuments.length})
            </p>
            {persistedDocuments.map((doc, idx) => {
              const docId = doc.document_id ?? null;
              const isRemoving = Boolean(docId && removingDocId === docId);
              const statusText =
                doc.extraction_status === "needs_review"
                  ? "Needs Review"
                  : "Extracted";
              return (
                <div
                  key={
                    docId ??
                    `${doc.doc_type}-${doc.original_filename}-${doc.uploaded_at}-${idx}`
                  }
                  className="flex items-center justify-between gap-3 rounded-lg border border-teal-500/30 bg-[#051217] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-100">
                        {doc.original_filename}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {PERSISTED_DOC_LABELS[doc.doc_type]} ·{" "}
                        {formatFileSize(doc.file_size)} · {statusText}
                      </p>
                    </div>
                  </div>
                  {docId && onRemovePersistedDocument && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isRemoving || disabled}
                      onClick={() => onRemovePersistedDocument(docId)}
                      className="h-7 px-2 text-[11px] text-slate-300 hover:bg-red-950/40 hover:text-red-300"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{isRemoving ? "Removing..." : "Remove"}</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Staged Local Files List (Pending Upload) */}
        {documents.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Pending Upload ({documents.length})
            </p>
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-[#03060E] px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-100">
                      {doc.name}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400">
                      {doc.docType} · {doc.sizeLabel} · Ready to upload
                    </p>
                  </div>
                </div>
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
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
