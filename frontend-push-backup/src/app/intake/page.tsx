"use client";

import React, { useState } from "react";
import { FileUp } from "lucide-react";

import {
  DocumentUploader,
  type AttachedDocumentItem,
} from "@/components/intake/document-uploader";
import { MissingFieldsForm } from "@/components/intake/missing-fields-form";
import { ShipmentPrompt } from "@/components/intake/shipment-prompt";
import { ShipmentSummary } from "@/components/intake/shipment-summary";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import {
  mockParseIntake,
  type IntakeScenarioPreset,
} from "@/lib/intake-mock";

export default function SmartIntakePage() {
  const {
    activeShipment,
    hsCandidates,
    missingFields,
    extractionSource,
    ingestIntakeResult,
    updateActiveShipmentFields,
  } = useShipmentContext();

  const [prompt, setPrompt] = useState(
    "5,000 cotton knit T-shirts from Tirupur to Germany, FOB ₹50,00,000, LC, shipment date 2026-12-18"
  );
  const [shipmentDate, setShipmentDate] = useState("2026-12-18");
  const [documents, setDocuments] = useState<AttachedDocumentItem[]>([]);
  const [isParsing, setIsParsing] = useState(false);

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

  function handleParse() {
    setIsParsing(true);
    try {
      const realFiles = documents
        .map((d) => d.file)
        .filter((f): f is File => Boolean(f));

      // Frontend-only mock parsing matching exact backend IntakeResponse schema.
      // Swap with api.parseIntake(...) during backend integration.
      const res = mockParseIntake({
        prompt,
        files: realFiles,
        selectedDate: shipmentDate,
      });
      ingestIntakeResult(res);
    } finally {
      setIsParsing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace 01
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Mock Parser
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Smart Intake &amp; Shipment Twin Construction
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Submit natural-language shipment instructions and/or Invoice &amp;
            Packing List files to construct a validated Shipment Twin and
            resolve missing mandatory slots.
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
            isParsing={isParsing}
          />
          <DocumentUploader
            documents={documents}
            onAddFiles={handleAddFiles}
            onRemoveDocument={handleRemoveDocument}
          />
        </div>

        {/* Right Column: Shipment Twin Summary & Slot-Filling */}
        <div className="space-y-6 xl:col-span-6">
          {activeShipment ? (
            <>
              <ShipmentSummary
                shipment={activeShipment}
                hsCandidates={hsCandidates}
                extractionSource={extractionSource}
              />
              <MissingFieldsForm
                shipment={activeShipment}
                missingFields={missingFields}
                onApplySlots={updateActiveShipmentFields}
              />
            </>
          ) : (
            <Card className="border-dashed border-slate-700/80 bg-[#060B16]/60">
              <CardContent className="flex min-h-[340px] flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">
                  <FileUp className="h-6 w-6" />
                </div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-white">
                  No Shipment Twin Extracted Yet
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
                  Pick one of the seeded SRS demo scenarios or enter your own
                  shipment description on the left, then click{" "}
                  <strong className="text-slate-200">
                    Parse into Shipment Twin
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
