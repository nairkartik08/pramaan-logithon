"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, ScanSearch } from "lucide-react";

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
import type {
  AttributeAnswers,
  HSClassifyResponse,
  RoDTEPCheckResponse,
} from "@/types/pramaan";

export default function HSIntelligencePage() {
  const {
    activeShipment,
    authUser,
    setHsCandidates,
    updateActiveShipmentFields,
    ingestShipmentRecord,
  } = useShipmentContext();

  const [attributes, setAttributes] = useState<AttributeAnswers>(
    activeShipment?.classification_attributes ?? {}
  );
  const [classifyResult, setClassifyResult] = useState<HSClassifyResponse>({
    shipment_id: activeShipment?.shipment_id ?? "",
    candidates: [],
    explanation: activeShipment
      ? "Ready to classify the active shipment."
      : "Create or load a shipment before classifying an HS code.",
    disambiguation_prompt: null,
    escalate_to_expert: false,
    escalation_reason: null,
    attribute_questions: [],
  });
  const [isClassifying, setIsClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    setAttributes(activeShipment?.classification_attributes ?? {});
  }, [activeShipment?.shipment_id, activeShipment?.classification_attributes]);

  const [selectedHs, setSelectedHs] = useState<string>(
    activeShipment?.confirmed_hs8 ?? ""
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
        product_description: activeShipment?.product_description,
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
    if (!activeShipment) {
      setHsCandidates([]);
      setClassifyResult({
        shipment_id: "",
        candidates: [],
        explanation: "Create or load a shipment before classifying an HS code.",
        disambiguation_prompt: null,
        escalate_to_expert: false,
        escalation_reason: null,
        attribute_questions: [],
      });
      setSelectedHs("");
      return;
    }

    let cancelled = false;
    if (!activeShipment.product_description.trim()) {
      setClassifyResult({
        shipment_id: activeShipment.shipment_id,
        candidates: [],
        explanation: "Enter a product description to classify the shipment.",
        disambiguation_prompt: null,
        escalate_to_expert: false,
        escalation_reason: null,
        attribute_questions: [],
      });
      setHsCandidates([]);
      setSelectedHs("");
      return;
    }

    setIsClassifying(true);
    setClassifyError(null);
    void api
      .classifyHs({
        shipment_id: activeShipment.shipment_id,
      })
      .then((res) => {
        if (cancelled) return;
        setClassifyResult(res);
        setHsCandidates(res.candidates);
        setSelectedHs((current) =>
          activeShipment.confirmed_hs8 ??
          (res.candidates.some((candidate) => candidate.hs_code === current)
            ? current
            : res.candidates[0]?.hs_code ?? "")
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setHsCandidates([]);
        setClassifyResult({
          shipment_id: activeShipment.shipment_id,
          candidates: [],
          explanation: "HS classification could not be loaded.",
          disambiguation_prompt: null,
          escalate_to_expert: false,
          escalation_reason: null,
          attribute_questions: [],
        });
        setSelectedHs("");
        setClassifyError(
          err instanceof ApiError
            ? `API ${err.status}: ${err.detail}`
            : "Could not reach the HS classification service. Check that the backend server is running."
        );
      })
      .finally(() => {
        if (!cancelled) setIsClassifying(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeShipment?.shipment_id,
    activeShipment?.product_description,
    JSON.stringify(activeShipment?.classification_attributes ?? {}),
    setHsCandidates,
  ]);

  useEffect(() => {
    setRodtepResult(null);
    setRodtepError(null);
  }, [activeShipment?.confirmed_hs8, selectedHs]);

  async function handleSaveAttributes() {
    if (!activeShipment) return;
    try {
      await updateActiveShipmentFields({
        classification_attributes: Object.fromEntries(
          Object.entries(attributes).filter(
            (entry): entry is [string, string] => Boolean(entry[1]?.trim())
          )
        ),
      });
    } catch (error) {
      throw error;
    }
  }

  async function handleConfirmHS(params: {
    hsCode: string;
    confirmedBy: string;
    override: boolean;
  }) {
    if (!activeShipment) {
      setConfirmError("Create or load a shipment before confirming an HS code.");
      return;
    }

    setIsConfirming(true);
    setConfirmError(null);
    try {
      const returnedShipment = await api.confirmHs({
        shipment_id: activeShipment.shipment_id,
        hs_code: params.hsCode,
        confirmed_by: params.confirmedBy,
        override: params.override,
      });
      ingestShipmentRecord(await api.getOwnedShipment(returnedShipment.shipment_id));
    } catch (err) {
      setConfirmError(
        err instanceof ApiError
          ? `API ${err.status}: ${err.detail}`
          : "Could not reach the HS confirmation service. Check that the backend server is running."
      );
    } finally {
      setIsConfirming(false);
    }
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
            Review suggested 8-digit ITC-HS codes, resolve relevant product attributes,
            and confirm your HS code to unlock rules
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

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScanSearch className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Selected Shipment Product</CardTitle>
            </div>
            <Badge variant="outline" className="font-mono">
              Persisted Shipment
            </Badge>
          </div>
          <CardDescription>
            Classification uses the persisted description and saved product attributes.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <p className="rounded-lg border border-border bg-[#020408] px-4 py-3 text-sm text-slate-100">
            {activeShipment?.product_description || "Select a saved shipment in Intake."}
          </p>
          {Object.keys(activeShipment?.classification_attributes ?? {}).length > 0 && (
            <p className="text-xs text-slate-400">
              Saved attributes: {Object.entries(activeShipment?.classification_attributes ?? {}).map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`).join(" · ")}
            </p>
          )}
        </CardContent>
      </Card>

      {isClassifying && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-lg border border-[#1864FF]/30 bg-[#091020] px-4 py-3 text-xs text-[#93C5FD]"
        >
          <ScanSearch className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>Classifying the active shipment against the HS catalog...</span>
        </div>
      )}

      {classifyError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
          <span>{classifyError}</span>
        </div>
      )}

      {confirmError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-[#091020] px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.5} />
          <span>{confirmError}</span>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <HSCandidateList
            candidates={classifyResult.candidates}
            selectedHs={selectedHs}
            confirmedHs={activeShipment?.confirmed_hs8 ?? null}
            explanation={classifyResult.explanation}
            classificationStatus={classifyResult.classification_status}
            whyThisHsCode={classifyResult.why_this_hs_code}
            whyNotAlternatives={classifyResult.why_not_alternatives}
            chapterLabel={classifyResult.chapter}
            headingLabel={classifyResult.heading}
            subheadingLabel={classifyResult.subheading}
            relevantRules={classifyResult.relevant_classification_rules}
            officialSources={classifyResult.official_source_references}
            catalogueVersion={classifyResult.catalogue_version}
            verificationResult={classifyResult.verification_result}
            onSelect={setSelectedHs}
          />
        </div>

        <div className="space-y-6 xl:col-span-5">
          <DisambiguationQuestions
            disambiguationPrompt={classifyResult.disambiguation_prompt}
            questions={classifyResult.attribute_questions}
            escalateToExpert={classifyResult.escalate_to_expert}
            escalationReason={classifyResult.escalation_reason}
            attributes={attributes}
            onAttributeChange={setAttributes}
            onSave={handleSaveAttributes}
          />

          <ConfirmHSDialog
            selectedHs={selectedHs}
            confirmedHs={activeShipment?.confirmed_hs8 ?? null}
            hsConfirmed={Boolean(activeShipment?.hs_confirmed)}
            escalateToExpert={classifyResult.escalate_to_expert}
            authRole={authUser?.role ?? null}
            authUsername={authUser?.username ?? null}
            isConfirming={isConfirming}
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
