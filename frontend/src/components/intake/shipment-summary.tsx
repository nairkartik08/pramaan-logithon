"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Lock, PackageCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatInr } from "@/lib/utils";
import type {
  ExtractionConflict,
  FieldResolutionEntry,
  HSCandidate,
  RequiredFieldDefinition,
  ShipmentTwin,
  WorkflowStatusReport,
} from "@/types/pramaan";

interface ShipmentSummaryProps {
  shipment: ShipmentTwin;
  hsCandidates: HSCandidate[];
  extractionSource: string | null;
  extractionConflicts?: ExtractionConflict[];
  extractionWarnings?: string[];
  missingFields: string[];
  requiredFields: RequiredFieldDefinition[];
  mandatoryDocsReady?: boolean;
  workflowGate?: WorkflowStatusReport | null;
  multiSourceFields?: Record<string, FieldResolutionEntry>;
  onConfirmInferredOriginCountry?: () => Promise<void>;
}

export function ShipmentSummary({
  shipment,
  hsCandidates,
  extractionSource,
  extractionConflicts = [],
  extractionWarnings = [],
  missingFields,
  requiredFields,
  mandatoryDocsReady = false,
  workflowGate = null,
  multiSourceFields = {},
  onConfirmInferredOriginCountry,
}: ShipmentSummaryProps) {
  const router = useRouter();
  const [confirmingOrigin, setConfirmingOrigin] = useState(false);
  const [originConfirmError, setOriginConfirmError] = useState<string | null>(
    null
  );
  const missingComplianceFields = requiredFields.filter((field) =>
    missingFields.includes(field.field)
  );
  const selectedDateOverridesDescription = extractionConflicts.some(
    (conflict) =>
      conflict.field === "shipment_date" &&
      conflict.source_b === "Selected date"
  );
  const visibleExtractionWarnings = extractionWarnings.filter(
    (warning) =>
      !(
        shipment.origin_country_inferred &&
        shipment.origin_country_verified &&
        warning.startsWith("Origin country was not stated;")
      )
  );

  const intakeComplete = workflowGate
    ? Boolean(workflowGate.stages?.document_dna?.unlocked)
    : missingComplianceFields.length === 0 && mandatoryDocsReady;
  const intakeBlockingReasons =
    workflowGate?.stages?.intake?.blocking_reasons ?? [];

  function handleContinueToDocumentDna() {
    if (!intakeComplete) return;
    router.push("/document-dna");
  }

  async function handleConfirmOrigin() {
    if (!onConfirmInferredOriginCountry) return;
    setConfirmingOrigin(true);
    setOriginConfirmError(null);
    try {
      await onConfirmInferredOriginCountry();
    } catch (error) {
      setOriginConfirmError(
        error instanceof Error ? error.message : "Could not save confirmation."
      );
    } finally {
      setConfirmingOrigin(false);
    }
  }

  const fields: Array<{
    label: string;
    value: string;
    mono?: boolean;
    source?: string;
  }> = [
    {
      label: "Exporter Legal Name",
      value: shipment.exporter_name || "Missing (Slot Required)",
    },
    {
      label: "IEC Code",
      value: shipment.iec_code ?? "Missing (Slot Required)",
      mono: true,
    },
    {
      label: "Exporter Category",
      value: shipment.exporter_type ?? "Missing (Slot Required)",
    },
    {
      label: "GST Route",
      value: shipment.gst_route ?? "Missing (Slot Required)",
      mono: true,
    },
    {
      label: "Input Sourcing",
      value: shipment.input_sourcing ?? "Missing (Slot Required)",
    },
    {
      label: "Origin & Destination",
      value: `${shipment.origin_city ? `${shipment.origin_city}, ` : ""}${
        shipment.origin_country || "Origin not provided"
      } → ${shipment.destination_country || "Destination not provided"}`,
      mono: true,
      source:
        shipment.field_sources?.origin_city ??
        shipment.field_sources?.origin_country ??
        shipment.field_sources?.destination_country,
    },
    ...(shipment.origin_country_inferred
      ? [
          {
            label: "Origin Country Status",
            value: shipment.origin_country_verified
              ? "Inferred from Indian-export context · confirmed"
              : "Inferred from Indian-export context · unverified",
            mono: true,
          },
        ]
      : []),
    {
      label: "Quantity & Weight",
      value: `${
        shipment.quantity > 0
          ? `${shipment.quantity.toLocaleString("en-IN")} ${shipment.unit || ""}`.trim()
          : "Quantity not provided"
      } · ${
        shipment.net_weight_kg > 0
          ? `${shipment.net_weight_kg} kg net`
          : "Net weight not provided"
      }${
        shipment.gross_weight_kg > 0
          ? ` · ${shipment.gross_weight_kg} kg gross`
          : ""
      }`,
      mono: true,
      source: shipment.field_sources?.quantity ?? shipment.field_sources?.unit,
    },
    {
      label: "FOB Value",
      value: (() => {
        const hasExtractedValue =
          typeof shipment.fob_value === "number" && shipment.fob_value > 0;
        const value =
          (hasExtractedValue ? shipment.fob_value : shipment.fob_value_inr) ??
          0;
        if (value <= 0) return "Not specified";
        if (
          shipment.fob_currency === "INR" ||
          (!hasExtractedValue && shipment.fob_value_inr > 0)
        ) {
          return formatInr(value);
        }
        if (!shipment.fob_currency) {
          return `${value.toLocaleString("en-IN")} (currency not provided)`;
        }
        return `${shipment.fob_currency} ${value.toLocaleString("en-IN")}`;
      })(),
      mono: true,
      source: shipment.field_sources?.fob_value,
    },
    {
      label: "Incoterm",
      value: shipment.incoterm || "Not provided",
      mono: true,
      source: shipment.field_sources?.incoterm,
    },
    {
      label: "Payment Terms",
      value: shipment.payment_terms || "Not provided",
      mono: true,
      source: shipment.field_sources?.payment_terms,
    },
    {
      label: "Trade Agreement",
      value: shipment.trade_agreement || "Not provided",
      mono: true,
      source: shipment.field_sources?.trade_agreement,
    },
    {
      label: "Shipment Date",
      value: shipment.shipment_date
        ? `${shipment.shipment_date}${
            selectedDateOverridesDescription
              ? " · selected date overrides description"
              : ""
          }`
        : "Missing",
      mono: true,
      source: shipment.field_sources?.shipment_date,
    },
    {
      label: "Invoice Number",
      value: shipment.invoice_number || "Not provided",
      mono: true,
      source: shipment.field_sources?.invoice_number,
    },
    {
      label: "Invoice Date",
      value: shipment.invoice_date || "Not provided",
      mono: true,
      source: shipment.field_sources?.invoice_date,
    },
    {
      label: "Importer",
      value: shipment.importer_name || "Not provided",
      source: shipment.field_sources?.importer_name,
    },
    {
      label: "Importer Country",
      value: shipment.importer_country || "Not provided",
      mono: true,
      source: shipment.field_sources?.importer_country,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
            <CardTitle>Shipment Summary</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {shipment.input_language && (
              <Badge variant="outline" className="font-mono">
                Input language detected:{" "}
                {shipment.input_language === "hi"
                  ? "Hindi"
                  : shipment.input_language === "mr"
                  ? "Marathi"
                  : shipment.input_language === "mixed"
                  ? "Mixed"
                  : shipment.input_language === "en"
                  ? "English"
                  : "Unknown"}
              </Badge>
            )}
            <Badge variant="blue" className="font-mono">
              {shipment.shipment_id}
            </Badge>
          </div>
        </div>
        <CardDescription>{shipment.product_description}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {fields.map((item) => {
            const isMissing = item.value.startsWith("Missing");
            return (
              <div
                key={item.label}
                className="rounded-lg border border-border bg-[#020408] p-3"
              >
                <p className="font-mono text-xs text-slate-500">
                  {item.label}
                </p>
                <p
                  className={`mt-1 text-xs font-medium tabular-nums ${
                    isMissing
                      ? "text-amber-300"
                      : item.mono
                      ? "font-mono text-slate-100"
                      : "text-slate-100"
                  }`}
                >
                  {item.value}
                </p>
              </div>
            );
          })}
        </div>

        {shipment.field_sources?.product_description && (
          <p className="text-xs text-slate-500">
            Product source: {shipment.field_sources.product_description}
          </p>
        )}

        {shipment.source_documents && shipment.source_documents.length > 0 && (
          <div className="rounded-lg border border-border bg-[#020408] p-3">
            <p className="font-mono text-xs text-slate-400">
              Preserved Source Documents
            </p>
            <ul className="mt-2 space-y-1">
              {shipment.source_documents.map((document, index) => (
                <li
                  key={document.document_id ?? `${document.doc_type}-${document.original_filename}-${index}`}
                  className="text-xs text-slate-300"
                >
                  {document.doc_type === "commercial_invoice"
                    ? "Commercial Invoice"
                    : document.doc_type === "packing_list"
                    ? "Packing List"
                    : document.doc_type === "buyer_po"
                    ? "Buyer Purchase Order"
                    : document.doc_type === "certificate_of_origin"
                    ? "Certificate of Origin"
                    : document.doc_type === "supplier_invoice"
                    ? "Supplier Invoice"
                    : document.doc_type}{" "}
                  · {document.original_filename}
                </li>
              ))}
            </ul>
          </div>
        )}

        {shipment.origin_country_inferred &&
          !shipment.origin_country_verified && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-[#091020] p-3">
              <p className="text-xs text-amber-200">
                Origin country {shipment.origin_country} was inferred and is
                unverified. Confirm it before relying on it.
              </p>
              {onConfirmInferredOriginCountry && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={confirmingOrigin}
                  onClick={() => void handleConfirmOrigin()}
                >
                  {confirmingOrigin
                    ? "Saving confirmation..."
                    : `Confirm ${shipment.origin_country}`}
                </Button>
              )}
              {originConfirmError && (
                <p role="alert" className="w-full text-xs text-red-300">
                  {originConfirmError}
                </p>
              )}
            </div>
          )}

        {(extractionConflicts.length > 0 ||
          visibleExtractionWarnings.length > 0) && (
          <div
            role="alert"
            className="space-y-3 rounded-lg border border-amber-500/30 bg-[#091020] p-4"
          >
            <p className="font-mono text-xs font-medium text-amber-300">
              Verify extracted details
            </p>
            {extractionConflicts.length > 0 && (
              <ul className="space-y-2 text-xs text-slate-200">
                {extractionConflicts.map((conflict, index) => (
                  <li
                    key={`${conflict.field}-${conflict.source_a}-${index}`}
                    className="rounded-md border border-border bg-[#020408] p-3"
                  >
                    <p className="font-medium text-amber-200">
                      {conflict.field.replace(/_/g, " ")}
                    </p>
                    <p className="mt-1">
                      {conflict.source_a}:{" "}
                      <span className="font-mono">{conflict.value_a}</span>
                      {" · "}
                      {conflict.source_b}:{" "}
                      <span className="font-mono">{conflict.value_b}</span>
                    </p>
                    <p className="mt-1 text-slate-400">{conflict.message}</p>
                  </li>
                ))}
              </ul>
            )}
            {visibleExtractionWarnings.map((warning) => (
              <p key={warning} className="text-xs text-slate-300">
                {warning}
              </p>
            ))}
          </div>
        )}

        {/* Document-Declared vs Pending HS Notice (Step 03 Gate) */}
        <div className="rounded-lg border border-border bg-[#020408] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.5} />
              <p className="font-mono text-xs font-medium text-slate-200">
                Tariff Classification (Resolved in Step 03 · HS Code Gate)
              </p>
            </div>
            <Badge
              variant={
                shipment.hs_confirmed
                  ? "emerald"
                  : shipment.hs_code
                  ? "blue"
                  : "amber"
              }
              className="font-mono"
            >
              {shipment.confirmed_hs8
                ? `Confirmed: ${shipment.confirmed_hs8}`
                : shipment.hs_code
                ? `Document HS: ${shipment.hs_code}`
                : "Pending Step 03"}
            </Badge>
          </div>
          <p className="text-xs text-slate-400">
            {shipment.hs_code
              ? `HS code ${shipment.hs_code} was found in your shipment input/documents. It will be verified against ITC-HS in Step 03 after Document Check passes.`
              : "HS classification is unlocked in Step 03 once both documents are uploaded and pass Document Check."}
          </p>
          {Object.keys(multiSourceFields).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.values(multiSourceFields)
                .filter((entry) => entry.resolution_status === "CONFLICT" || entry.resolution_status === "EXTRACTION_REVIEW_REQUIRED")
                .map((entry) => (
                  <Badge key={entry.field} variant="amber" className="font-mono text-[10px]">
                    {entry.field.replace(/_/g, " ")}: {entry.resolution_status}
                  </Badge>
                ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="space-y-1 text-xs text-slate-400">
            <p>
              {intakeComplete
                ? "All required fields and mandatory documents are ready. Continue to Document Check."
                : intakeBlockingReasons.length > 0
                ? intakeBlockingReasons.join(" ")
                : !mandatoryDocsReady
                ? "Upload all 8 mandatory documents to continue."
                : "Complete all required shipment fields before continuing to Document Check."}
            </p>
          </div>
          <Button
            type="button"
            variant={intakeComplete ? "emerald" : "outline"}
            disabled={!intakeComplete}
            onClick={handleContinueToDocumentDna}
          >
            {!intakeComplete && <Lock className="h-3.5 w-3.5" />}
            <span>Continue to Document Check</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
