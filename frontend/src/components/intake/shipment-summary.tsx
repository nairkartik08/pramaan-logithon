"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Lock, PackageCheck } from "lucide-react";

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
import type { HSCandidate, ShipmentTwin } from "@/types/pramaan";

interface ShipmentSummaryProps {
  shipment: ShipmentTwin;
  hsCandidates: HSCandidate[];
  extractionSource: string | null;
}

export function ShipmentSummary({
  shipment,
  hsCandidates,
  extractionSource,
}: ShipmentSummaryProps) {
  const fields: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: "Exporter Legal Name", value: shipment.exporter_name },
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
      label: "Route & Incoterm",
      value: `${shipment.origin_country} → ${shipment.destination_country} · ${shipment.incoterm}`,
      mono: true,
    },
    {
      label: "Quantity & Weight",
      value: `${shipment.quantity.toLocaleString("en-IN")} ${shipment.unit} · ${shipment.net_weight_kg} kg net`,
      mono: true,
    },
    {
      label: "FOB Value (INR)",
      value:
        shipment.fob_value_inr > 0
          ? formatInr(shipment.fob_value_inr)
          : "Not specified",
      mono: true,
    },
    {
      label: "Shipment Date",
      value: shipment.shipment_date,
      mono: true,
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
                    {(cand.confidence * 100).toFixed(0)}% match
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
          <Button asChild variant="default">
            <Link href="/hs-intelligence">
              <span>Continue to HS Code Gate</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
