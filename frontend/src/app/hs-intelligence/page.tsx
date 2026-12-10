"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ScanSearch, Search } from "lucide-react";

import { ConfirmHSDialog } from "@/components/hs/confirm-hs-dialog";
import { DisambiguationQuestions } from "@/components/hs/disambiguation-questions";
import { HSCandidateList } from "@/components/hs/hs-candidate-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import {
  HS_QUICK_PRESETS,
  mockClassifyHS,
  type AttributeAnswers,
} from "@/lib/hs-mock";
import type { ShipmentTwin } from "@/types/pramaan";

export default function HSIntelligencePage() {
  const {
    activeShipment,
    userRole,
    setActiveShipment,
    setHsCandidates,
    updateActiveShipmentFields,
  } = useShipmentContext();

  const [queryDesc, setQueryDesc] = useState(
    activeShipment?.product_description ??
      "5,000 cotton knit T-shirts from Tirupur to Germany"
  );
  const [attributes, setAttributes] = useState<AttributeAnswers>({
    construction: "",
    material: "",
    endUse: "",
  });

  useEffect(() => {
    if (activeShipment?.product_description) {
      setQueryDesc(activeShipment.product_description);
    }
  }, [activeShipment?.shipment_id, activeShipment?.product_description]);

  const classifyResult = useMemo(
    () =>
      mockClassifyHS({
        shipmentId: activeShipment?.shipment_id ?? "PREVIEW-HS-SESSION",
        productDescription: queryDesc,
        attributes,
      }),
    [activeShipment?.shipment_id, queryDesc, attributes]
  );

  const [selectedHs, setSelectedHs] = useState<string>(
    activeShipment?.confirmed_hs8 ??
      classifyResult.candidates[0]?.hs_code ??
      ""
  );

  useEffect(() => {
    setHsCandidates(classifyResult.candidates);
    if (
      !selectedHs ||
      !classifyResult.candidates.some((c) => c.hs_code === selectedHs)
    ) {
      setSelectedHs(classifyResult.candidates[0]?.hs_code ?? "");
    }
  }, [classifyResult.candidates, selectedHs, setHsCandidates]);

  function handleConfirmHS(params: {
    hsCode: string;
    confirmedBy: string;
    override: boolean;
  }) {
    if (activeShipment) {
      updateActiveShipmentFields({
        hs_code: params.hsCode,
        confirmed_hs8: params.hsCode,
        hs_confirmed: true,
        status: "hs_confirmed",
      });
      return;
    }

    // Create a local session twin if user entered directly on /hs-intelligence
    const sessionTwin: ShipmentTwin = {
      shipment_id: `SHP-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
      exporter_name: "Demo Exporter Pvt Ltd",
      exporter_type: "Manufacturer Exporter",
      iec_code: null,
      gst_route: "LUT",
      input_sourcing: "Domestic",
      product_description: queryDesc,
      hs_code: params.hsCode,
      confirmed_hs8: params.hsCode,
      hs_confirmed: true,
      origin_country: "IN",
      destination_country: "DE",
      incoterm: "FOB",
      fob_value_inr: 5000000,
      quantity: 5000,
      unit: "PCS",
      gross_weight_kg: 1320,
      net_weight_kg: 1250,
      shipment_date: "2026-12-18",
      status: "hs_confirmed",
    };
    setActiveShipment(sessionTwin);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace 02
            </Badge>
            <Badge variant="orange" className="font-mono">
              Frontend UI Preview · Mock Classifier
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white sm:text-3xl">
            HS Intelligence &amp; Human Gate
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Inspect BM25 ITC-HS-8 candidates, confidence tiers, knit vs. woven
            disambiguation, and SCOMET escalation guards before locking the
            confirmed HS code.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/intake">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Smart Intake</span>
          </Link>
        </Button>
      </div>

      {/* Product Query & Quick Scenario Selector */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Product Description Input</CardTitle>
            </div>
            <Badge variant="outline" className="font-mono text-[11px]">
              Threshold: 0.75 Confidence
            </Badge>
          </div>
          <CardDescription>
            Synced with active Shipment Twin description or editable below to
            test classification and disambiguation scenarios.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={queryDesc}
              onChange={(e) => setQueryDesc(e.target.value)}
              aria-label="Product description for HS classification"
              placeholder="Describe the exported product (e.g. cotton shirt for men)"
              className="h-11 w-full rounded-xl border border-slate-700/80 bg-[#03060E] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              Test Cases:
            </span>
            {HS_QUICK_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQueryDesc(preset.description);
                  setAttributes({ construction: "", material: "", endUse: "" });
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <HSCandidateList
            candidates={classifyResult.candidates}
            selectedHs={selectedHs}
            confirmedHs={activeShipment?.confirmed_hs8 ?? null}
            explanation={classifyResult.explanation}
            onSelect={setSelectedHs}
          />
        </div>

        <div className="space-y-6 xl:col-span-5">
          <DisambiguationQuestions
            disambiguationPrompt={classifyResult.disambiguation_prompt}
            escalateToExpert={classifyResult.escalate_to_expert}
            escalationReason={classifyResult.escalation_reason}
            attributes={attributes}
            onAttributeChange={setAttributes}
          />

          <ConfirmHSDialog
            selectedHs={selectedHs}
            confirmedHs={activeShipment?.confirmed_hs8 ?? null}
            hsConfirmed={Boolean(activeShipment?.hs_confirmed)}
            escalateToExpert={classifyResult.escalate_to_expert}
            userRole={userRole}
            onConfirm={handleConfirmHS}
          />
        </div>
      </div>
    </div>
  );
}
