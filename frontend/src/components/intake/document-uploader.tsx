"use client";

import React, { useRef } from "react";
import { FileText, ShieldCheck, Upload, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface AttachedDocumentItem {
  id: string;
  docType: "Commercial Invoice" | "Packing List";
  name: string;
  sizeLabel: string;
  file?: File;
  isDemoSample?: boolean;
}

interface DocumentUploaderProps {
  documents: AttachedDocumentItem[];
  onAddFiles: (files: File[], docType: "Commercial Invoice" | "Packing List") => void;
  onRemoveDocument: (id: string) => void;
}

export function DocumentUploader({
  documents,
  onAddFiles,
  onRemoveDocument,
}: DocumentUploaderProps) {
  const invoiceInputRef = useRef<HTMLInputElement>(null);
  const packingInputRef = useRef<HTMLInputElement>(null);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-400" />
            <CardTitle>Commercial Invoice &amp; Packing List</CardTitle>
          </div>
        </div>
        <CardDescription>
          Attach optional digital, text-based Commercial Invoice and Packing
          List PDFs. Original files are preserved. Scanned/image-only PDFs are
          not supported because OCR is not enabled.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-dashed border-border bg-[#020408] p-4">
            <input
              ref={invoiceInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onAddFiles(list, "Commercial Invoice");
                e.target.value = "";
              }}
            />
            <p className="font-mono text-xs text-[#60A5FA]">
              Commercial Invoice
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Extracts exporter, HS line items, FOB value, currency, Incoterm.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => invoiceInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Attach Invoice PDF</span>
            </Button>
          </div>

          <div className="rounded-lg border border-dashed border-border bg-[#020408] p-4">
            <input
              ref={packingInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onAddFiles(list, "Packing List");
                e.target.value = "";
              }}
            />
            <p className="font-mono text-xs text-[#FF6B1A]">
              Packing List
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Reads quantity, unit, and net/gross weights for verification.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => packingInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Attach Packing List PDF</span>
            </Button>
          </div>
        </div>

        {documents.length > 0 ? (
          <div className="space-y-2">
            <p className="font-mono text-xs text-slate-400">
              Staged Documents ({documents.length})
            </p>
            <ul className="space-y-2">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-[#020408] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" strokeWidth={1.5} />
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-slate-100">
                        {doc.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {doc.docType} · {doc.sizeLabel}
                        {doc.isDemoSample ? " · Sample Demo File" : ""}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => onRemoveDocument(doc.id)}
                    aria-label={`Remove ${doc.name}`}
                  >
                    <X className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-[#020408] px-3.5 py-2.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-400" />
            <span>
              No files attached yet. You can extract details from text alone or
              upload documents above.
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
