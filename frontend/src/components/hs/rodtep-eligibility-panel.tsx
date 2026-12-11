"use client";

import React, { useState } from "react";
import {
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  ReceiptText,
  Send,
  ShieldAlert,
  Wallet,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import type {
  PolicyTopic,
  RoDTEPCheckResponse,
  RoDTEPEligibilityStatus,
  RoDTEPReferenceAskResponse,
} from "@/types/pramaan";

const POLICY_TOPICS: Array<{
  id: Exclude<PolicyTopic, "all">;
  label: string;
  subtitle: string;
  sampleQuestion: string;
  icon: "wallet" | "book" | "file" | "receipt";
}> = [
  {
    id: "rodtep",
    label: "RoDTEP",
    subtitle: "Rates & eligibility",
    sampleQuestion: "What are the RoDTEP rates and per-unit caps under Appendix 4R and 4RE?",
    icon: "wallet",
  },
  {
    id: "ftp",
    label: "FTP Rules",
    subtitle: "Policy provisions",
    sampleQuestion: "Which Foreign Trade Policy Chapter 4 paragraphs govern RoDTEP and Appendix 4R?",
    icon: "book",
  },
  {
    id: "dgft",
    label: "DGFT Notifications",
    subtitle: "Amendments & validity",
    sampleQuestion: "Does RoDTEP apply to AA, EOU, and SEZ exporters until 31 December 2026?",
    icon: "file",
  },
  {
    id: "icegate",
    label: "ICEGATE",
    subtitle: "eScrip procedures",
    sampleQuestion: "How do exporters claim and utilize RoDTEP e-Scrips on ICEGATE?",
    icon: "receipt",
  },
];

interface RoDTEPEligibilityPanelProps {
  loading: boolean;
  error: string | null;
  result: RoDTEPCheckResponse | null;
}

const STATUS_BADGE_VARIANT: Record<
  RoDTEPEligibilityStatus,
  "emerald" | "amber" | "red" | "blue"
> = {
  ELIGIBLE: "emerald",
  NEEDS_REVIEW: "amber",
  EXPIRED: "red",
  NOT_ELIGIBLE: "red",
  INSUFFICIENT_EVIDENCE: "amber",
};

export function RoDTEPEligibilityPanel({
  loading,
  error,
  result,
}: RoDTEPEligibilityPanelProps) {
  const [policyQuestion, setPolicyQuestion] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<PolicyTopic>("all");
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);
  const [refAnswer, setRefAnswer] = useState<RoDTEPReferenceAskResponse | null>(
    null
  );

  if (!loading && !error && !result) {
    return null;
  }

  async function handleAskReference(e: React.FormEvent) {
    e.preventDefault();
    const q = policyQuestion.trim();
    if (!q || !result) return;
    setRefLoading(true);
    setRefError(null);
    try {
      const res = await api.askRodtepReference({
        question: q,
        hs_code: result.hs_code,
        exporter_category: result.exporter_category,
        topic: selectedTopic,
      });
      setRefAnswer(res);
    } catch (err) {
      setRefAnswer(null);
      if (err instanceof ApiError) {
        setRefError(err.detail);
      } else if (err instanceof Error) {
        setRefError(err.message);
      } else {
        setRefError("Failed to query Reference Mode.");
      }
    } finally {
      setRefLoading(false);
    }
  }

  const pendingDocs = result?.pending_official_documents ?? [];

  return (
    <Card className="border-[#1864FF]/30">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#FF6B1A]" />
            <CardTitle>RoDTEP Eligibility &amp; RAG Evidence</CardTitle>
          </div>
          {result && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={STATUS_BADGE_VARIANT[result.eligibility_status]}
                className="font-mono"
              >
                {result.eligibility_status}
              </Badge>
              {result.reference_mode && (
                <Badge variant="blue" className="font-mono">
                  REFERENCE MODE
                </Badge>
              )}
              <Badge
                variant={
                  result.verification_status === "verified" ? "emerald" : "amber"
                }
                className="font-mono"
              >
                {result.verification_status === "verified"
                  ? "VERIFIED SCHEDULE"
                  : "NOT LEGALLY VERIFIED"}
              </Badge>
            </div>
          )}
        </div>
        <CardDescription>
          Deterministic validation against PRAMAAN RoDTEP dataset paired with
          hybrid RAG retrieval of DGFT notification documents.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {loading && (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-[#020408] p-4 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-[#60A5FA]" />
            <span>
              Validating HS code, exporter category, shipment date, and retrieving
              RoDTEP reference clauses...
            </span>
          </div>
        )}

        {error && !loading && (
          <div className="flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <p className="font-medium text-red-100">
                Unable to complete RoDTEP eligibility check
              </p>
              <p className="mt-1 text-xs text-red-200/80">{error}</p>
            </div>
          </div>
        )}

        {result && !loading && (
          <>
            {/* Reference Mode Banner */}
            {result.reference_mode && (
              <div className="flex items-start gap-3 rounded-lg border border-[#1864FF]/30 bg-[#1864FF]/10 p-3.5 text-xs text-slate-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#F8FAFC]">
                    {result.reference_label ||
                      "Based on reference documents – not legally verified"}
                  </p>
                  <p className="text-slate-300">
                    Official Appendix 4R / 4RE schedules are pending ingestion, so
                    rates and value caps remain unconfirmed (`null`) and status
                    stays <span className="font-mono text-amber-300">NEEDS_REVIEW</span>.
                  </p>
                </div>
              </div>
            )}

            {/* Status Banner for non-eligible */}
            {result.eligibility_status !== "ELIGIBLE" && !result.reference_mode && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {result.eligibility_status === "NEEDS_REVIEW"
                      ? "Needs Compliance Review"
                      : result.eligibility_status === "INSUFFICIENT_EVIDENCE"
                      ? "Insufficient Evidence"
                      : result.eligibility_status === "EXPIRED"
                      ? "Notification Period Expired for Shipment Date"
                      : "Not Eligible"}
                  </p>
                  <p className="text-amber-200/90">
                    {result.verification_note || result.explanation}
                  </p>
                </div>
              </div>
            )}

            {/* Core Deterministic Summary Grid */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">Product</p>
                <p className="mt-1 text-sm font-medium text-[#F8FAFC]">
                  {result.product_description}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">
                  Confirmed HS Code
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
                  {result.hs_code}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">
                  Exporter Category &amp; Schedule
                </p>
                <p className="mt-1 text-sm font-medium text-[#F8FAFC]">
                  {result.exporter_category} ·{" "}
                  <span className="font-mono text-[#60A5FA]">
                    {result.applicable_schedule}
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">
                  Verified Rate &amp; Cap
                </p>
                {result.rate_pct !== null ? (
                  <p className="mt-1 font-mono text-sm font-semibold text-teal-400 tabular-nums">
                    {result.rate_pct}%
                    {result.cap_inr_per_unit !== null
                      ? ` (Cap ₹${result.cap_inr_per_unit}/${result.uqc || "unit"})`
                      : ` (${result.uqc || "No cap listed"})`}
                  </p>
                ) : (
                  <p className="mt-1 font-mono text-xs font-medium text-amber-400">
                    Unconfirmed (null until Appendix 4R/4RE verified)
                  </p>
                )}
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">
                  Shipment Date
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p className="font-mono text-sm text-[#F8FAFC] tabular-nums">
                    {result.shipment_date}
                  </p>
                  <Badge
                    variant={result.is_future_shipment ? "blue" : "outline"}
                    className="font-mono text-[10px]"
                  >
                    {result.is_future_shipment ? "Future Shipment" : "Completed / Current"}
                  </Badge>
                </div>
              </div>
              <div className="rounded-lg border border-border bg-[#020408] p-3">
                <p className="font-mono text-[11px] text-slate-500">
                  Top Source &amp; Citation
                </p>
                <div className="mt-1 text-xs text-slate-300">
                  <p className="truncate font-medium">
                    {result.source_document || "No source document"}
                    {result.page_number ? ` · p.${result.page_number}` : ""}
                  </p>
                  {result.citation_url && (
                    <a
                      href={result.citation_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                    >
                      <span>Open source link</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Explanation */}
            <div className="rounded-lg border border-border bg-[#020408] p-3.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-slate-400">
                  Compliance Explanation
                </span>
                <div className="flex items-center gap-2">
                  {result.reference_mode && (
                    <Badge variant="amber" className="font-mono text-[10px]">
                      Based on reference documents – not legally verified
                    </Badge>
                  )}
                  <Badge variant="outline" className="font-mono text-[10px]">
                    source: {result.explanation_source}
                  </Badge>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-slate-200">
                {result.explanation}
              </p>
            </div>

            {/* Conditions & Exclusions */}
            {result.conditions_and_exclusions.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-mono text-xs text-slate-400">
                  Conditions &amp; Exclusions
                </p>
                <ul className="space-y-1 text-xs text-slate-300">
                  {result.conditions_and_exclusions.map((cond, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span>{cond}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Retrieved Government Notification Clauses */}
            <div className="space-y-2.5">
              <p className="font-mono text-xs text-slate-400">
                Retrieved Policy Clauses ({result.clauses.length})
              </p>
              {result.clauses.length > 0 ? (
                <div className="space-y-2.5">
                  {result.clauses.map((clause, idx) => (
                    <div
                      key={`${clause.document_name}-${clause.page_number}-${idx}`}
                      className="rounded-lg border border-border bg-[#020408] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#F8FAFC]">
                            {clause.document_name}
                          </span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            p.{clause.page_number} · {clause.clause_or_section}
                          </Badge>
                          <Badge variant="blue" className="font-mono text-[10px]">
                            {clause.notification_no}
                          </Badge>
                          <Badge
                            variant={
                              clause.source_type === "official_primary"
                                ? "emerald"
                                : "amber"
                            }
                            className="font-mono text-[10px]"
                          >
                            {clause.source_type}
                          </Badge>
                        </div>
                        {clause.source_url && (
                          <a
                            href={clause.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                          >
                            <span>Citation</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <p className="mt-2 leading-relaxed text-slate-300">
                        {clause.excerpt}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border bg-[#020408] p-3.5 text-xs text-slate-400">
                  No matching policy clauses were retrieved for this query.
                </div>
              )}
            </div>

            {/* PRAMAAN Intelligence — Export Policy Research Assistant */}
            <div className="space-y-4 rounded-xl border border-border bg-[#071020] p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1864FF]/20 text-[#60A5FA]">
                    <BrainCircuit className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[#F8FAFC]">
                      PRAMAAN Intelligence
                    </h3>
                    <p className="text-xs text-slate-400">
                      AI-Powered Export Policy &amp; Compliance Assistant
                    </p>
                  </div>
                </div>
                <Badge variant="emerald" className="font-mono text-[11px]">
                  RAG
                </Badge>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#F8FAFC]">
                  Your Export Policy Research Assistant
                </p>
                <p className="text-xs text-slate-400">
                  Ask anything about Indian Foreign Trade Policy, RoDTEP, DGFT
                  notifications and export compliance.
                </p>
              </div>

              <div className="border-t border-border/80 pt-3">
                <div className="mb-2.5">
                  <span className="text-xs font-medium text-slate-300">
                    Explore topics
                  </span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {POLICY_TOPICS.map((t) => {
                    const isSelected = selectedTopic === t.id;
                    const IconComp =
                      t.icon === "wallet"
                        ? Wallet
                        : t.icon === "book"
                        ? BookOpen
                        : t.icon === "file"
                        ? FileText
                        : ReceiptText;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          const nextTopic = isSelected ? "all" : t.id;
                          setSelectedTopic(nextTopic);
                          const isSample = POLICY_TOPICS.some(
                            (p) => p.sampleQuestion === policyQuestion.trim()
                          );
                          if (nextTopic !== "all" && (!policyQuestion.trim() || isSample)) {
                            setPolicyQuestion(t.sampleQuestion);
                          }
                        }}
                        className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                          isSelected
                            ? "border-[#1864FF] bg-[#10203D]"
                            : "border-border bg-[#0C172B] hover:border-slate-600"
                        }`}
                      >
                        <IconComp className="h-4 w-4 text-[#60A5FA]" />
                        <span className="text-xs font-semibold text-[#F8FAFC]">
                          {t.label}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {t.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleAskReference} className="flex gap-2">
                <input
                  type="text"
                  value={policyQuestion}
                  onChange={(e) => setPolicyQuestion(e.target.value)}
                  placeholder="Ask across RoDTEP, FTP Chapter 4, DGFT Notifications, or ICEGATE e-Scrip..."
                  className="h-9 flex-1 rounded-md border border-border bg-[#020408] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#60A5FA] focus:outline-none"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="cobalt"
                  disabled={refLoading || !policyQuestion.trim()}
                >
                  {refLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Ask</span>
                </Button>
              </form>
              {refError && <p className="text-xs text-red-400">{refError}</p>}
              {refAnswer && (
                <div className="space-y-2.5 rounded-md border border-border bg-[#020408] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {refAnswer.clauses.some(
                        (c) => c.source_type === "official_primary"
                      ) ? (
                        <Badge variant="emerald" className="font-mono text-[10px]">
                          Official Evidence Cited
                        </Badge>
                      ) : (
                        <Badge variant="amber" className="font-mono text-[10px]">
                          {refAnswer.reference_label}
                        </Badge>
                      )}
                      <Badge variant="blue" className="font-mono text-[10px]">
                        topic: {refAnswer.topic}
                      </Badge>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      source: {refAnswer.explanation_source}
                    </span>
                  </div>
                  <p className="leading-relaxed text-slate-200">
                    {refAnswer.answer}
                  </p>
                </div>
              )}
            </div>

            {/* Official Verification Pending Section */}
            {pendingDocs.length > 0 && (
              <div className="rounded-lg border border-border bg-[#020408] p-3.5 text-xs text-slate-300">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                  <div className="w-full space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#F8FAFC]">
                        Official Verification Pending
                      </p>
                      {result.document_status?.files_detected !== undefined && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {result.document_status.files_detected} reference PDF(s)
                          indexed · {result.document_status.chunks_indexed ?? 0}{" "}
                          chunks
                        </Badge>
                      )}
                    </div>
                    <p className="text-slate-400">
                      Download and ingest these primary DGFT / Gazette documents to
                      upgrade from Reference Mode to legally verified rates:
                    </p>
                    <ul className="space-y-1.5">
                      {pendingDocs.map((doc, idx) => (
                        <li
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/60 bg-[#090E17] px-2.5 py-1.5"
                        >
                          <span className="text-slate-200">{doc.title}</span>
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#60A5FA] hover:underline"
                          >
                            <span>Download / View</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
