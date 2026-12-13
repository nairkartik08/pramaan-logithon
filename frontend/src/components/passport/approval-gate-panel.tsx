"use client";

import React, { useState } from "react";
import {
  AlertOctagon,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  UserCheck,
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
import type { PassportAuditEntry } from "@/lib/passport-mock";
import type {
  PassportApprovalRequest,
  PassportResponse,
} from "@/types/pramaan";

interface ApprovalGatePanelProps {
  passport: PassportResponse;
  defaultActor: string;
  canReview: boolean;
  auditLog: PassportAuditEntry[];
  onDecision: (req: PassportApprovalRequest) => Promise<void> | void;
}

export function ApprovalGatePanel({
  passport,
  defaultActor,
  canReview,
  auditLog,
  onDecision,
}: ApprovalGatePanelProps) {
  const [actor, setActor] = useState(defaultActor || "Senior CHA Reviewer");
  const [notes, setNotes] = useState(
    "Verified ITC-HS8, BenefitIQ bundle citations, and commercial invoice vs packing list parity."
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const isApproved = passport.approval_status === "approved";
  const isEscalated = passport.approval_status === "escalated";
  const isHsConfirmed =
    passport.shipment.hs_confirmed && Boolean(passport.shipment.confirmed_hs8);
  const approvalRequirements = passport.approval_requirements ?? [];

  async function submitDecision(decision: "APPROVE" | "ESCALATE") {
    setIsSubmitting(true);
    setDecisionError(null);
    try {
      await onDecision({
        actor: actor.trim() || defaultActor || "Compliance Reviewer",
        decision,
        notes,
      });
    } catch (error) {
      setDecisionError(
        error instanceof Error ? error.message : "The reviewer decision could not be saved."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-teal-700" strokeWidth={1.5} />
            <CardTitle>{isApproved ? "Approval & Export Status" : "Approval Readiness"}</CardTitle>
          </div>
          <Badge
            variant={isApproved ? "emerald" : isEscalated ? "red" : "amber"}
            className="font-mono"
          >
            {passport.approval_status}
          </Badge>
        </div>
        <CardDescription>
          {isApproved
            ? "All workflow checks and the BenefitIQ calculation passed. Export files are ready for the shipment owner."
            : "Export files unlock automatically when the workflow gates and BenefitIQ calculation pass."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {(!isHsConfirmed || approvalRequirements.length > 0) && !isApproved && (
          <div className="space-y-3 rounded-lg border border-red-300 border-l-4 border-l-red-600 bg-red-50 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded bg-red-700 px-3 py-1 font-display text-xs font-bold tracking-wider text-white uppercase">
                  ACTION REQUIRED
                </span>
                <span className="text-sm font-semibold text-red-900">
                  Approval &amp; Export Blocked
                </span>
              </div>
              <span className="shrink-0 rounded border border-red-300 bg-white px-2 py-1 text-sm font-semibold text-red-800 tabular-nums">
                {(!isHsConfirmed ? 1 : 0) + approvalRequirements.length} blocker(s)
              </span>
            </div>
            <p className="text-sm text-red-900">
              Resolve the following missing or unresolved compliance details to unlock Filing JSON and Passport PDF exports:
            </p>
            <div className="grid min-w-0 gap-1.5">
              {!isHsConfirmed && (
                <div className="flex min-w-0 items-start gap-2 rounded border border-red-200 bg-white px-3 py-2 text-sm text-red-900">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400 shrink-0" />
                  <span className="min-w-0 whitespace-normal break-words">ITC-HS8 classification is not confirmed yet.</span>
                </div>
              )}
              {approvalRequirements.map((req, idx) => (
                <div
                  key={idx}
                  className="flex min-w-0 items-start gap-2 rounded border border-red-200 bg-white px-3 py-2 text-sm text-red-900"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400 shrink-0" />
                  <span className="min-w-0 whitespace-normal break-words">{req}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {!isApproved && <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="passport-actor"
              className="block text-sm text-slate-600"
            >
              Reviewer display name
            </label>
            <input
              id="passport-actor"
              type="text"
              value={actor}
              onChange={(e) => setActor(e.target.value)}
              aria-describedby="passport-reviewer-identity"
              className="h-9 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
            />
            <p id="passport-reviewer-identity" className="text-sm text-slate-600">
              The audit identity is your authenticated account.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="passport-notes"
              className="block text-sm text-slate-600"
            >
              Audit Sign-Off Notes
            </label>
            <input
              id="passport-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional sign-off or escalation reason"
              className="h-9 w-full rounded-lg border border-border bg-white px-3 text-xs text-slate-800 focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="text-sm text-slate-600">
            {passport.approved_by && passport.approved_at ? (
              <span className="font-mono text-teal-800">
                Last decision by {passport.approved_by} at{" "}
                {new Date(passport.approved_at).toLocaleTimeString()}
              </span>
            ) : (
              <span>{isApproved ? "Auto-approved by PRAMAAN workflow." : `Awaiting workflow completion for ${passport.assessment_id}.`}</span>
            )}
          </div>

          {!isApproved && <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canReview || isSubmitting || isApproved}
              onClick={() => void submitDecision("ESCALATE")}
            >
              <AlertOctagon className="h-4 w-4 text-amber-800" />
              <span>{isSubmitting ? "Saving..." : "Escalate to Compliance Lead"}</span>
            </Button>

            <Button
              type="button"
              variant="emerald"
              size="sm"
              disabled={
                !isHsConfirmed ||
                !actor.trim() ||
                approvalRequirements.length > 0 ||
                !canReview ||
                isSubmitting ||
                isApproved
              }
              onClick={() => void submitDecision("APPROVE")}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Approve &amp; Unlock Exports</span>
            </Button>
          </div>}
        </div>
        {!isApproved && !canReview && (
          <p role="status" className="text-sm text-amber-900">
            Only an authenticated Compliance Reviewer or CHA can record a decision. (Use Login / Re-auth to switch roles.)
          </p>
        )}
        {approvalRequirements.length > 0 && (
          <div role="status" className="text-sm text-amber-900">
            <p>Final approval requirements:</p>
            <ul className="mt-1 list-disc pl-5">
              {approvalRequirements.map((requirement) => (
                <li key={requirement}>{requirement}</li>
              ))}
            </ul>
          </div>
        )}
        {decisionError && (
          <p role="alert" className="text-xs text-red-800">
            {decisionError}
          </p>
        )}

        {/* Immutable Audit Log */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <ClipboardList className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
            <span>Activity Log ({auditLog.length})</span>
          </div>
          <div className="space-y-2">
            {auditLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-white px-3 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      strokeWidth={1.5}
                      className={`h-3.5 w-3.5 ${
                        entry.action === "PASSPORT_APPROVED"
                          ? "text-teal-700"
                          : entry.action === "PASSPORT_ESCALATED"
                          ? "text-amber-800"
                          : "text-blue-800"
                      }`}
                    />
                    <span className="font-mono font-medium text-[#111827]">
                      {entry.action}
                    </span>
                    <span className="text-slate-600">by {entry.actor}</span>
                  </div>
                  {entry.notes && (
                    <p className="pl-5 text-sm text-slate-600">
                      {entry.notes}
                    </p>
                  )}
                </div>
                <span className="text-sm text-slate-600 tabular-nums">
                  {new Date(entry.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}



