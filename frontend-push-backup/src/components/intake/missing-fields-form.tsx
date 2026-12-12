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
import { MANDATORY_SLOT_CONFIG } from "@/lib/intake-mock";
import type { ShipmentTwin } from "@/types/pramaan";

interface MissingFieldsFormProps {
  shipment: ShipmentTwin;
  missingFields: string[];
  onApplySlots: (patch: Partial<ShipmentTwin>) => void;
}

export function MissingFieldsForm({
  shipment,
  missingFields,
  onApplySlots,
}: MissingFieldsFormProps) {
  const [values, setValues] = useState<Record<string, string>>({
    exporter_type: shipment.exporter_type ?? "",
    iec_code: shipment.iec_code ?? "",
    gst_route: shipment.gst_route ?? "",
    input_sourcing: shipment.input_sourcing ?? "",
  });
  const [iecError, setIecError] = useState<string | null>(null);

  useEffect(() => {
    setValues({
      exporter_type: shipment.exporter_type ?? "",
      iec_code: shipment.iec_code ?? "",
      gst_route: shipment.gst_route ?? "",
      input_sourcing: shipment.input_sourcing ?? "",
    });
    setIecError(null);
  }, [shipment]);

  const missingConfigs = MANDATORY_SLOT_CONFIG.filter((slot) =>
    missingFields.includes(slot.field)
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedIec = values.iec_code.trim().toUpperCase();
    if (cleanedIec && !/^[A-Z0-9]{10}$/.test(cleanedIec)) {
      setIecError("IEC must be a 10-character alphanumeric code (e.g. ABCDE1234F).");
      return;
    }
    setIecError(null);

    const patch: Partial<ShipmentTwin> = {};
    if (values.exporter_type) patch.exporter_type = values.exporter_type;
    if (cleanedIec) patch.iec_code = cleanedIec;
    if (values.gst_route) patch.gst_route = values.gst_route;
    if (values.input_sourcing) patch.input_sourcing = values.input_sourcing;
    onApplySlots(patch);
  }

  return (
    <Card
      className={
        missingConfigs.length > 0
          ? "border-amber-500/35 bg-amber-500/[0.04]"
          : "border-teal-500/35 bg-teal-500/[0.04]"
      }
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareCode className="h-4 w-4 text-amber-400" />
            <CardTitle>Targeted Slot-Filling Assistant</CardTitle>
          </div>
          {missingConfigs.length > 0 ? (
            <Badge variant="amber" className="font-mono">
              <AlertTriangle className="h-3 w-3" />
              {missingConfigs.length} Missing Mandatory Slot(s)
            </Badge>
          ) : (
            <Badge variant="emerald" className="font-mono">
              <CheckCircle2 className="h-3 w-3" />
              All 4 Mandatory Slots Populated
            </Badge>
          )}
        </div>
        <CardDescription>
          FR-1.2: Prompts strictly for null mandatory compliance inputs (
          <code className="font-mono text-xs text-slate-300">
            exporter_type, iec_code, gst_route, input_sourcing
          </code>
          ) before downstream Passport approval.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {missingConfigs.length === 0 ? (
          <div className="rounded-xl border border-teal-500/25 bg-[#03060E]/80 p-4 text-sm text-teal-200">
            Every mandatory compliance slot is populated for{" "}
            <span className="font-mono font-semibold text-white">
              {shipment.shipment_id}
            </span>
            . Proceed to HS Intelligence to confirm the 8-digit ITC-HS code.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {missingConfigs.map((slot) => (
              <div
                key={slot.field}
                className="space-y-2 rounded-xl border border-border bg-[#03060E]/90 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`slot-${slot.field}`}
                    className="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300"
                  >
                    {slot.label}
                  </label>
                  <code className="font-mono text-[10px] text-slate-500">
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
                    className="h-10 w-full rounded-lg border border-slate-700 bg-[#060B16] px-3 text-sm text-slate-100 focus:border-blue-400 focus:outline-none"
                  >
                    <option value="">Select {slot.label}...</option>
                    {slot.options?.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`slot-${slot.field}`}
                    type="text"
                    maxLength={10}
                    value={values[slot.field] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [slot.field]: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder={slot.placeholder}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-[#060B16] px-3 font-mono text-sm uppercase text-slate-100 placeholder:normal-case placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
                  />
                )}
                <p className="text-[11px] text-slate-400">{slot.helper}</p>
              </div>
            ))}

            {iecError && (
              <p className="text-xs font-medium text-red-400">{iecError}</p>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-400">
                Note: Updates Shipment Twin in local session context (backend
                slot-update endpoint pending).
              </p>
              <Button type="submit" variant="default" size="sm">
                Update Shipment Twin
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
