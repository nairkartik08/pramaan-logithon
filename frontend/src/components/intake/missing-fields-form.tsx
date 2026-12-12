"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, MessageSquareCode } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  RequiredFieldDefinition,
  ShipmentTwin,
  ShipmentUpdate,
} from "@/types/pramaan";

interface MissingFieldsFormProps {
  shipment: ShipmentTwin;
  missingFields: string[];
  requiredFields: RequiredFieldDefinition[];
  onApplySlots: (patch: ShipmentUpdate) => Promise<void>;
}

export function MissingFieldsForm({
  shipment,
  missingFields,
  requiredFields,
  onApplySlots,
}: MissingFieldsFormProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [iecError, setIecError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const nextValues: Record<string, string> = {};
    for (const field of requiredFields) {
      if (field.field in shipment) {
        const value = shipment[field.field as keyof ShipmentTwin];
        nextValues[field.field] = value == null ? "" : String(value);
      }
    }
    setValues(nextValues);
    setIecError(null);
    setSaveError(null);
  }, [requiredFields, shipment]);

  useEffect(() => {
    setSaveSuccess(false);
  }, [shipment.shipment_id]);

  const missingSet = new Set(missingFields);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedIec = (values.iec_code ?? "").trim().toUpperCase();
    if (cleanedIec && !/^[A-Z0-9]{10}$/.test(cleanedIec)) {
      setIecError("IEC must be a 10-character alphanumeric code (e.g. ABCDE1234F).");
      return;
    }
    setIecError(null);
    setSaveError(null);
    setSaveSuccess(false);

    const patch: ShipmentUpdate = {};
    for (const field of visibleFields) {
      const current = shipment[field.field as keyof ShipmentTwin];
      const currentValue = current == null ? "" : String(current);
      const nextValue = (values[field.field] ?? "").trim();
      if (nextValue === currentValue) continue;
      if (field.kind === "number") {
        if (!nextValue) continue;
        const num = Number(nextValue);
        if (!Number.isFinite(num) || num < 0) {
          setSaveError(`${field.label} must be a non-negative number.`);
          return;
        }
        Object.assign(patch, { [field.field]: num });
      } else {
        Object.assign(patch, {
          [field.field]: nextValue || null,
        });
      }
    }
    if ("iec_code" in patch && cleanedIec) patch.iec_code = cleanedIec;
    if (Object.keys(patch).length === 0) {
      setSaveSuccess(true);
      return;
    }

    setIsSaving(true);
    try {
      await onApplySlots(patch);
      setSaveSuccess(true);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save compliance details."
      );
    } finally {
      setIsSaving(false);
    }
  }

  const coreComplianceFields = new Set([
    "exporter_name",
    "iec_code",
    "exporter_type",
    "gst_route",
    "input_sourcing",
  ]);
  const visibleFields = requiredFields.filter(
    (f) => coreComplianceFields.has(f.field) || missingSet.has(f.field)
  );
  const missingCount = missingFields.length;

  return (
    <Card
      id="missing-compliance-details"
      className={
        missingCount > 0
          ? "border-amber-500/30"
          : "border-teal-500/30"
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareCode className="h-4 w-4 text-amber-400" />
            <CardTitle>Missing Compliance Details</CardTitle>
          </div>
          {missingCount > 0 ? (
            <Badge variant="amber" className="font-mono">
              <AlertTriangle className="h-3 w-3" />
              {missingCount} Detail(s) Needed
            </Badge>
          ) : (
            <Badge variant="emerald" className="font-mono">
              <CheckCircle2 className="h-3 w-3" />
              All Required Details Complete
            </Badge>
          )}
        </div>
        <CardDescription>
          Complete all required exporter, compliance, and missing document
          fields before proceeding to Document Check.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {requiredFields.length === 0 ? (
          <p role="alert" className="text-sm text-red-300">
            Required-field definitions could not be loaded from the backend.
            Refresh the shipment before editing compliance details.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {visibleFields.map((slot) => (
              <div
                key={slot.field}
                className="space-y-2 rounded-lg border border-border bg-[#020408] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`slot-${slot.field}`}
                    className={`font-mono text-xs font-medium ${
                      missingSet.has(slot.field)
                        ? "text-amber-300"
                        : "text-slate-300"
                    }`}
                  >
                    {slot.label}
                  </label>
                  {missingSet.has(slot.field) && (
                    <Badge variant="amber" className="font-mono">
                      Missing
                    </Badge>
                  )}
                  <code className="font-mono text-xs text-slate-500">
                    {slot.field}
                  </code>
                </div>
                <p className="text-xs text-slate-200">{slot.question}</p>

                {slot.kind === "select" ? (
                  <select
                    id={`slot-${slot.field}`}
                    value={values[slot.field] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [slot.field]: e.target.value,
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-border bg-[#050912] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  >
                    <option value="">Select {slot.label}...</option>
                    {slot.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`slot-${slot.field}`}
                    type={
                      slot.kind === "number"
                        ? "number"
                        : slot.kind === "date"
                        ? "date"
                        : "text"
                    }
                    step={slot.kind === "number" ? "any" : undefined}
                    min={slot.kind === "number" ? "0" : undefined}
                    maxLength={slot.field === "iec_code" ? 10 : 200}
                    value={values[slot.field] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [slot.field]:
                          slot.field === "iec_code"
                            ? e.target.value.toUpperCase()
                            : e.target.value,
                      }))
                    }
                    placeholder={slot.placeholder ?? undefined}
                    className={`h-9 w-full rounded-lg border border-border bg-[#050912] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#60A5FA] focus:outline-none ${
                      slot.field === "iec_code"
                        ? "font-mono uppercase placeholder:normal-case"
                        : ""
                    }`}
                  />
                )}
                <p className="text-xs text-slate-400">{slot.helper}</p>
              </div>
            ))}

            {iecError && (
              <p className="text-xs font-medium text-red-400">{iecError}</p>
            )}
            {saveError && (
              <p role="alert" className="text-xs font-medium text-red-300">
                {saveError}
              </p>
            )}
            {saveSuccess && (
              <p role="status" className="text-xs text-teal-300">
                Saved to this shipment. Missing-field status refreshed.
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                Changes are persisted before the missing-field list updates.
              </p>
              <Button
                type="submit"
                variant="default"
                size="sm"
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : "Save Details"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
