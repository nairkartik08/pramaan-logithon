"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Lock,
  RefreshCw,
  ScanSearch,
} from "lucide-react";

import { ConfirmHSDialog } from "@/components/hs/confirm-hs-dialog";
import { DisambiguationQuestions } from "@/components/hs/disambiguation-questions";
import { HSCandidateList } from "@/components/hs/hs-candidate-list";
import { RoDTEPEligibilityPanel } from "@/components/hs/rodtep-eligibility-panel";
import { WorkflowGateGuard } from "@/components/layout/workflow-gate-guard";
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
    workflowGate,
    authUser,
    setHsCandidates,
    updateActiveShipmentFields,
    ingestShipmentRecord,
  } = useShipmentContext();
  const [forceRegenerate, setForceRegenerate] = useState(false);

  const stage3Unlocked = Boolean(
    activeShipment &&
      (workflowGate?.stages?.hs_intelligence?.unlocked ||
        (activeShipment.doc_dna_passed && !activeShipment.doc_dna_stale))
  );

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

    if (!stage3Unlocked) {
      return;
    }

    setIsClassifying(true);
    setClassifyError(null);
    void api
      .classifyHs({
        shipment_id: activeShipment.shipment_id,
        force_regenerate: forceRegenerate,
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
    activeShipment?.shipment_revision,
    activeShipment?.product_description,
    stage3Unlocked,
    forceRegenerate,
    JSON.stringify(activeShipment?.classification_attributes ?? {}),
    setHsCandidates,
  ]);

  useEffect(() => {
    setForceRegenerate(false);
  }, [activeShipment?.shipment_id, activeShipment?.shipment_revision]);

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
    <WorkflowGateGuard stage="hs_intelligence" allowNoShipment={false}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue" className="font-mono">
                Step 03
              </Badge>
              {classifyResult.hs_mode && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {classifyResult.hs_mode === "declared_verification"
                    ? "Document-Declared Verification"
                    : classifyResult.hs_mode === "multi_item"
                    ? "Multi-Product Line Resolution"
                    : "Catalogue-Backed Classification"}
                </Badge>
              )}
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#111827]">
              HS Verification &amp; Classification
            </h1>
            <p className="max-w-3xl text-sm text-slate-600">
              {classifyResult.hs_mode === "declared_verification"
                ? "An HS code has already been identified in your uploaded documents. PRAMAAN verifies the declared code against the ITC-HS catalogue instead of generating a replacement."
                : "Classify pending products against the ITC-HS master, resolve distinguishing attributes, and confirm your HS code to unlock downstream rules and incentives."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/document-dna">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Document Check</span>
              </Link>
            </Button>
            {activeShipment?.hs_confirmed ? (
              <Button asChild variant="emerald" size="sm">
                <Link href="/tradegraph">
                  <span>Continue to Rules &amp; Markets</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>
                <Lock className="h-3.5 w-3.5" />
                <span>Continue to Rules &amp; Markets</span>
              </Button>
            )}
          </div>
        </div>

        {activeShipment?.hs_revalidation_required && (
          <Card className="border-amber-500/40 bg-slate-50">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-amber-900">
              <span>
                Your confirmed HS code ({activeShipment.confirmed_hs8}) is not
                yet declared in your active Commercial Invoice / Packing List.
                Upload updated documents in Step 02 Document Check before final
                approval.
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href="/document-dna">Update &amp; Revalidate Docs</Link>
              </Button>
            </CardContent>
          </Card>
        )}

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
          <p className="rounded-lg border border-border bg-white px-4 py-3 text-sm text-slate-800">
            {activeShipment?.product_description || "Select a saved shipment in Intake."}
          </p>
          {Object.keys(activeShipment?.classification_attributes ?? {}).length > 0 && (
            <p className="text-xs text-slate-600">
              Saved attributes: {Object.entries(activeShipment?.classification_attributes ?? {}).map(([key, value]) => `${key.replaceAll("_", " ")}: ${value}`).join(" · ")}
            </p>
          )}
        </CardContent>
      </Card>

      {isClassifying && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-lg border border-[#1864FF]/30 bg-slate-50 px-4 py-3 text-xs text-[#93C5FD]"
        >
          <ScanSearch className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>Classifying the active shipment against the HS catalog...</span>
        </div>
      )}

      {classifyError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-slate-50 px-4 py-3 text-xs text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" strokeWidth={1.5} />
          <span>{classifyError}</span>
        </div>
      )}

      {confirmError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-slate-50 px-4 py-3 text-xs text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" strokeWidth={1.5} />
          <span>{confirmError}</span>
        </div>
      )}

      {classifyResult.reassessment_warning && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/35 bg-slate-50 px-4 py-3 text-xs text-amber-900"
        >
          {classifyResult.reassessment_warning}
        </div>
      )}

      <div className="grid w-full min-w-0 gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-8">
          {classifyResult.hs_mode === "declared_verification" &&
            classifyResult.declared_hs_info && (
              <Card className="border-teal-500/35 bg-white">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-teal-700" />
                      <CardTitle>
                        {classifyResult.declared_hs_info.banner_label ??
                          "HS Code Already Present in Documents"}
                      </CardTitle>
                    </div>
                    <Badge
                      variant={
                        classifyResult.declared_hs_info.verification_status ===
                        "VERIFIED"
                          ? "emerald"
                          : classifyResult.declared_hs_info.verification_status ===
                            "REVIEW_REQUIRED"
                          ? "amber"
                          : "red"
                      }
                      className="font-mono"
                    >
                      {classifyResult.declared_hs_info.verification_status}
                    </Badge>
                  </div>
                  <CardDescription>
                    Verified against the Indian ITC-HS catalogue without running
                    generative HS replacement.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-white p-3">
                      <p className="font-mono text-slate-600">Declared HS Code</p>
                      <p className="mt-1 font-mono text-lg font-semibold text-blue-800">
                        {classifyResult.declared_hs_info.hs_code}
                      </p>
                      <p className="mt-1 text-slate-600">
                        {classifyResult.declared_hs_info.official_description ??
                          "Not found in local ITC-HS master catalogue"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-white p-3 space-y-1">
                      <p className="font-mono text-slate-600">Document Evidence</p>
                      <p className="font-mono text-slate-700">
                        Invoice:{" "}
                        {classifyResult.declared_hs_info.invoice_hs_code ?? "Not stated"}
                        {classifyResult.declared_hs_info.invoice_page
                          ? ` (p.${classifyResult.declared_hs_info.invoice_page})`
                          : ""}
                      </p>
                      <p className="font-mono text-slate-700">
                        Packing List:{" "}
                        {classifyResult.declared_hs_info.packing_list_hs_code ??
                          "Not stated"}
                        {classifyResult.declared_hs_info.packing_list_page
                          ? ` (p.${classifyResult.declared_hs_info.packing_list_page})`
                          : ""}
                      </p>
                      {classifyResult.declared_hs_info.source_document_names &&
                        classifyResult.declared_hs_info.source_document_names.length >
                          0 && (
                          <p className="text-slate-600">
                            Files:{" "}
                            {classifyResult.declared_hs_info.source_document_names.join(
                              ", "
                            )}
                          </p>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge
                      variant={
                        classifyResult.declared_hs_info.catalogue_valid
                          ? "emerald"
                          : "red"
                      }
                      className="font-mono"
                    >
                      {classifyResult.declared_hs_info.catalogue_valid
                        ? "Catalogue Valid"
                        : "Invalid Catalogue Entry"}
                    </Badge>
                    <Badge
                      variant={
                        classifyResult.declared_hs_info.product_compatible
                          ? "emerald"
                          : "amber"
                      }
                      className="font-mono"
                    >
                      {classifyResult.declared_hs_info.product_compatible
                        ? "Product Compatible"
                        : "Compatibility Review Needed"}
                    </Badge>
                  </div>

                  {classifyResult.declared_hs_info.compatibility_reasons &&
                    classifyResult.declared_hs_info.compatibility_reasons.length > 0 && (
                      <ul className="list-disc space-y-1 pl-5 text-slate-600">
                        {classifyResult.declared_hs_info.compatibility_reasons.map(
                          (reason, i) => (
                            <li key={i}>{reason}</li>
                          )
                        )}
                      </ul>
                    )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <span className="text-slate-600">
                      Confirm on the right if verified, or request reassessment if
                      you suspect the declared HS is incorrect.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setForceRegenerate(true)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Request AI Reassessment</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

          {classifyResult.hs_mode === "multi_item" &&
            classifyResult.line_item_classifications &&
            classifyResult.line_item_classifications.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Per-Product HS Resolution</CardTitle>
                  <CardDescription>
                    Each line item is evaluated independently without applying one
                    HS code to unrelated products.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {classifyResult.line_item_classifications.map((item, idx) => (
                    <div
                      key={`${item.item_no ?? idx}-${item.description}`}
                      className="rounded-lg border border-border bg-white p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-slate-800">
                          Item {item.item_no ?? idx + 1}: {item.description}
                        </span>
                        <Badge
                          variant={
                            item.mode === "declared_verification"
                              ? "emerald"
                              : "blue"
                          }
                          className="font-mono text-[10px]"
                        >
                          {item.mode === "declared_verification"
                            ? `Declared (${item.declared_hs?.hs_code ?? ""})`
                            : "AI Classified"}
                        </Badge>
                      </div>
                      <p className="text-slate-600">
                        Status: {item.status} · Top match:{" "}
                        {item.candidates[0]
                          ? `${item.candidates[0].hs_code} — ${item.candidates[0].description}`
                          : "Pending"}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

          {classifyResult.hs_mode !== "declared_verification" && (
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
          )}
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-4">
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
    </WorkflowGateGuard>
  );
}



