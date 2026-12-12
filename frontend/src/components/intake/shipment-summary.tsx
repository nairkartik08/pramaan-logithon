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
  HSCandidate,
  RequiredFieldDefinition,
  ShipmentTwin,
} from "@/types/pramaan";

interface ShipmentSummaryProps {
  shipment: ShipmentTwin;
  hsCandidates: HSCandidate[];
  extractionSource: string | null;
  extractionConflicts?: ExtractionConflict[];
  extractionWarnings?: string[];
  missingFields: string[];
  requiredFields: RequiredFieldDefinition[];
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
  onConfirmInferredOriginCountry,
}: ShipmentSummaryProps) {
  const router = useRouter();
  const [showComplianceWarning, setShowComplianceWarning] = useState(false);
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

  function handleContinueToHsGate() {
    if (missingComplianceFields.length > 0) {
      setShowComplianceWarning(true);
      return;
    }
    router.push("/hs-intelligence");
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
        : "Not provided",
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
          <div className="flex items-center gap-2">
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
                  key={`${document.doc_type}-${document.original_filename}-${index}`}
                  className="text-xs text-slate-300"
                >
                  {document.doc_type === "commercial_invoice"
                    ? "Commercial Invoice"
                    : "Packing List"}{" "}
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

        {/* Initial HS Candidates Preview */}
        <div className="rounded-lg border border-border bg-[#020408] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.5} />
              <p className="font-mono text-xs font-medium text-slate-200">
                Suggested HS Codes (Confirmation Required)
              </p>
            </div>
            <Badge variant="amber" className="font-mono">
              {shipment.confirmed_hs8 ? `Confirmed: ${shipment.confirmed_hs8}` : "Pending Confirmation"}
            </Badge>
          </div>

          {hsCandidates.length > 0 ? (
            <div className="space-y-2">
              {hsCandidates.map((cand) => (
                <div
                  key={cand.hs_code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-[#050912] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs font-semibold text-[#60A5FA] tabular-nums">
                      {cand.hs_code}
                    </span>
                    <span className="ml-2 text-xs text-slate-300">
                      {cand.description}
                    </span>
                  </div>
                  <Badge variant="outline" className="font-mono">
                    Catalog candidate
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Open HS Code Gate next to classify and confirm your product&apos;s
              HS code.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-slate-400">
            Rules, incentives, and export filing require confirming an 8-digit
            ITC-HS code in the next step.
          </p>
          <Button
            type="button"
            variant="default"
            onClick={handleContinueToHsGate}
          >
            <span>Continue to HS Code Gate</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
      {showComplianceWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="compliance-warning-title"
            aria-describedby="compliance-warning-description"
            className="w-full max-w-lg rounded-xl border border-amber-500/30 bg-[#091020] p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="min-w-0">
                <h2
                  id="compliance-warning-title"
                  className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#F8FAFC]"
                >
                  Compliance details are incomplete
                </h2>
                <p
                  id="compliance-warning-description"
                  className="mt-2 text-sm text-slate-300"
                >
                  You can still classify your product now. These details are
                  required before final approval and export filing.
                </p>
              </div>
            </div>

            <div className="my-5 rounded-lg border border-border bg-[#020408] p-4">
              <p className="mb-2 font-mono text-xs font-medium text-amber-300">
                Missing compliance fields
              </p>
              <ul className="list-inside list-disc space-y-1 text-sm text-slate-200">
                {missingComplianceFields.map((slot) => (
                  <li key={slot.field}>{slot.label}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/hs-intelligence")}
              >
                Continue Anyway
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button asChild variant="default">
                <Link
                  href="/intake#missing-compliance-details"
                  onClick={() => setShowComplianceWarning(false)}
                >
                  Complete Missing Details
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
