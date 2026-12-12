"use client";

import React, { useEffect, useState } from "react";
import { Pencil, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  ExtractionConflict,
  ShipmentTwin,
  ShipmentUpdate,
} from "@/types/pramaan";

interface ShipmentDetailsFormProps {
  shipment: ShipmentTwin;
  extractionConflicts: ExtractionConflict[];
  onSave: (patch: ShipmentUpdate) => Promise<void>;
}

const fields: Array<{
  key: keyof ShipmentUpdate;
  label: string;
  type: "text" | "number" | "date";
}> = [
  { key: "product_description", label: "Product Description", type: "text" },
  { key: "gstin", label: "GSTIN (Optional)", type: "text" },
  { key: "invoice_number", label: "Invoice Number", type: "text" },
  { key: "invoice_date", label: "Invoice Date", type: "date" },
  { key: "importer_name", label: "Importer Name", type: "text" },
  { key: "importer_country", label: "Importer Country", type: "text" },
  { key: "origin_city", label: "Origin City", type: "text" },
  { key: "origin_country", label: "Origin Country", type: "text" },
  { key: "destination_country", label: "Destination Country", type: "text" },
  { key: "quantity", label: "Quantity", type: "number" },
  { key: "unit", label: "Quantity Unit", type: "text" },
  { key: "package_count", label: "Package Count", type: "number" },
  { key: "package_type", label: "Package Type", type: "text" },
  { key: "net_weight_kg", label: "Net Weight (kg)", type: "number" },
  { key: "gross_weight_kg", label: "Gross Weight (kg)", type: "number" },
  { key: "fob_value", label: "FOB Value", type: "number" },
  { key: "fob_currency", label: "Currency", type: "text" },
  { key: "incoterm", label: "Incoterm", type: "text" },
  { key: "payment_terms", label: "Payment Terms", type: "text" },
  { key: "port_of_loading", label: "Port of Loading (Optional)", type: "text" },
  { key: "port_of_discharge", label: "Port of Discharge (Optional)", type: "text" },
  { key: "trade_agreement", label: "Trade Agreement (Optional)", type: "text" },
  { key: "shipment_date", label: "Shipment Date", type: "date" },
];

function valueFor(shipment: ShipmentTwin, key: keyof ShipmentUpdate): string {
  const value = shipment[key];
  return value == null ? "" : String(value);
}

export function ShipmentDetailsForm({
  shipment,
  extractionConflicts,
  onSave,
}: ShipmentDetailsFormProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const conflictingFields = new Set(
    extractionConflicts.map((conflict) => conflict.field)
  );

  useEffect(() => {
    setValues(
      Object.fromEntries(
        fields.map((field) => [field.key, valueFor(shipment, field.key)])
      )
    );
    setSaveError(null);
    setValidationError(null);
  }, [shipment]);

  useEffect(() => {
    setSaved(false);
  }, [shipment.shipment_id]);

  useEffect(() => {
    if (extractionConflicts.length) setExpanded(true);
  }, [extractionConflicts.length]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaveError(null);
    setValidationError(null);
    setSaved(false);

    const patch: ShipmentUpdate = {};
    for (const field of fields) {
      const currentValue = valueFor(shipment, field.key);
      const nextValue = (values[field.key] ?? "").trim();
      if (nextValue === currentValue) continue;

      if (field.type === "number") {
        if (!nextValue) continue;
        const numericValue = Number(nextValue);
        if (!Number.isFinite(numericValue) || numericValue < 0) {
          setValidationError(`${field.label} must be a non-negative number.`);
          return;
        }
        Object.assign(patch, { [field.key]: numericValue });
      } else if (field.type === "date" && !nextValue) {
        if (field.key === "shipment_date") {
          setValidationError("Shipment Date is required.");
          return;
        }
        Object.assign(patch, { [field.key]: null });
      } else {
        Object.assign(patch, { [field.key]: nextValue });
      }
    }

    if (Object.keys(patch).length === 0) {
      setSaved(true);
      return;
    }

    setSaving(true);
    try {
      await onSave(patch);
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save shipment details."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>Review or Correct Shipment Details</CardTitle>
          <CardDescription>
            Edit the selected persisted shipment when an extracted value needs correction.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={expanded}
          aria-controls="shipment-details-editor"
          onClick={() => setExpanded((value) => !value)}
        >
          <Pencil className="h-3.5 w-3.5" />
          {expanded ? "Close Editor" : "Edit Details"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </Button>
      </CardHeader>
      {expanded && <CardContent id="shipment-details-editor">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((field) => (
              <label key={field.key} className="space-y-1.5">
                <span
                  className={`block text-xs font-medium ${
                    conflictingFields.has(field.key)
                      ? "text-amber-300"
                      : "text-slate-300"
                  }`}
                >
                  {field.label}
                  {conflictingFields.has(field.key) ? " · Conflict to verify" : ""}
                </span>
                <input
                  type={field.type}
                  step={field.type === "number" ? "any" : undefined}
                  min={field.type === "number" ? "0" : undefined}
                  value={values[field.key] ?? ""}
                  onChange={(event) =>
                    setValues((previous) => ({
                      ...previous,
                      [field.key]: event.target.value,
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-border bg-[#050912] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                />
              </label>
            ))}
          </div>
          {validationError && (
            <p role="alert" className="text-xs text-red-300">
              {validationError}
            </p>
          )}
          {saveError && (
            <p role="alert" className="text-xs text-red-300">
              {saveError}
            </p>
          )}
          {saved && (
            <p role="status" className="text-xs text-teal-300">
              Shipment details are synchronized with the backend.
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              Inferred origin becomes user-confirmed when you change it.
            </p>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving..." : "Save Shipment Details"}
            </Button>
          </div>
        </form>
      </CardContent>}
    </Card>
  );
}
