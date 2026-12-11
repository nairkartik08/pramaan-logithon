"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ScanSearch, Search } from "lucide-react";

import { ConfirmHSDialog } from "@/components/hs/confirm-hs-dialog";
import { DisambiguationQuestions } from "@/components/hs/disambiguation-questions";
import { HSCandidateList } from "@/components/hs/hs-candidate-list";
import { RoDTEPEligibilityPanel } from "@/components/hs/rodtep-eligibility-panel";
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
import { api, ApiError } from "@/lib/api";
import {
  HS_QUICK_PRESETS,
  mockClassifyHS,
  type AttributeAnswers,
} from "@/lib/hs-mock";
import type { RoDTEPCheckResponse, ShipmentTwin } from "@/types/pramaan";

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
  const [rodtepLoading, setRodtepLoading] = useState(false);
  const [rodtepError, setRodtepError] = useState<string | null>(null);
  const [rodtepResult, setRodtepResult] = useState<RoDTEPCheckResponse | null>(
    null
  );

  async function handleCheckRodtep() {
    const hsCode =
      activeShipment?.hs_confirmed && activeShipment.confirmed_hs8 === selectedHs
        ? activeShipment.confirmed_hs8
        : selectedHs;
    if (!hsCode) return;
    setRodtepLoading(true);
    setRodtepError(null);
    try {
      const res = await api.checkRodtep({
        shipment_id:
          activeShipment?.confirmed_hs8 === hsCode
            ? activeShipment.shipment_id
            : null,
        hs_code: hsCode,
        exporter_category:
          activeShipment?.exporter_type ??
          (activeShipment?.input_sourcing?.toLowerCase().includes("aa")
            ? "AA / EOU / SEZ"
            : "DTA"),
        shipment_date: activeShipment?.shipment_date ?? null,
        product_description: queryDesc || activeShipment?.product_description,
      });
      setRodtepResult(res);
    } catch (err) {
      setRodtepResult(null);
      if (err instanceof ApiError) {
        setRodtepError(err.detail);
      } else if (err instanceof Error) {
        setRodtepError(err.message);
      } else {
        setRodtepError("Failed to reach RoDTEP eligibility service.");
      }
    } finally {
      setRodtepLoading(false);
    }
  }

  useEffect(() => {
    setHsCandidates(classifyResult.candidates);
    if (
      !selectedHs ||
      !classifyResult.candidates.some((c) => c.hs_code === selectedHs)
    ) {
      setSelectedHs(classifyResult.candidates[0]?.hs_code ?? "");
    }
  }, [classifyResult.candidates, selectedHs, setHsCandidates]);

  useEffect(() => {
    setRodtepResult(null);
    setRodtepError(null);
  }, [activeShipment?.confirmed_hs8, selectedHs]);

  function handleConfirmHS(params: {
    hsCode: string;
    confirmedBy: string;
    override: boolean;
  }) {
    if (activeShipment) {
      updateActiveShipmentFields({
        product_description: queryDesc,
        hs_code: params.hsCode,
        confirmed_hs8: params.hsCode,
        hs_confirmed: true,
        status: "hs_confirmed",
      });
      api
        .confirmHs({
          shipment_id: activeShipment.shipment_id,
          hs_code: params.hsCode,
          confirmed_by: params.confirmedBy,
          override: params.override,
        })
        .catch(() => {
          // Local session twins may not exist in backend DB; ignore 404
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
              Step 02
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            HS Code Classification
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Review suggested 8-digit ITC-HS codes, verify product attributes
            (such as knit vs. woven), and confirm your HS code to unlock rules
            and incentive calculations.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/intake">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Intake</span>
          </Link>
        </Button>
      </div>

      {/* Product Query & Quick Scenario Selector */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Product Description</CardTitle>
            </div>
            <Badge variant="outline" className="font-mono">
              Auto-Approve ≥ 75% Confidence
            </Badge>
          </div>
          <CardDescription>
            Pulled from your active shipment or editable below to check HS
            classification.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" strokeWidth={1.5} />
            <input
              type="text"
              value={queryDesc}
              onChange={(e) => setQueryDesc(e.target.value)}
              aria-label="Product description for HS classification"
              placeholder="Describe the exported product (e.g. cotton shirt for men)"
              className="h-10 w-full rounded-lg border border-border bg-[#020408] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#60A5FA] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-500">
              Sample products:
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
            onCheckRodtep={handleCheckRodtep}
            rodtepLoading={rodtepLoading}
          />
        </div>
      </div>

      <RoDTEPEligibilityPanel
        loading={rodtepLoading}
        error={rodtepError}
        result={rodtepResult}
      />
    </div>
  );
}
