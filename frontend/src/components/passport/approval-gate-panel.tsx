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
            <UserCheck className="h-4 w-4 text-teal-400" strokeWidth={1.5} />
            <CardTitle>Reviewer Sign-Off</CardTitle>
          </div>
          <Badge
            variant={isApproved ? "emerald" : isEscalated ? "red" : "amber"}
            className="font-mono"
          >
            {passport.approval_status}
          </Badge>
        </div>
        <CardDescription>
          Filing JSON and printable report downloads remain locked until an
          authorised CHA or Compliance Reviewer approves this shipment.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="passport-actor"
              className="block font-mono text-xs text-slate-400"
            >
              Reviewer display name
            </label>
            <input
              id="passport-actor"
              type="text"
              value={actor}
              onChange={(e) => setActor(e.target.value)}
              aria-describedby="passport-reviewer-identity"
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 font-mono text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
            />
            <p id="passport-reviewer-identity" className="text-xs text-slate-500">
              The audit identity is your authenticated account.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="passport-notes"
              className="block font-mono text-xs text-slate-400"
            >
              Audit Sign-Off Notes
            </label>
            <input
              id="passport-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional sign-off or escalation reason"
              className="h-9 w-full rounded-lg border border-border bg-[#020408] px-3 text-xs text-slate-100 focus:border-[#60A5FA] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="text-xs text-slate-400">
            {passport.approved_by && passport.approved_at ? (
              <span className="font-mono text-teal-300">
                Last decision by {passport.approved_by} at{" "}
                {new Date(passport.approved_at).toLocaleTimeString()}
              </span>
            ) : (
              <span>Awaiting human sign-off for {passport.assessment_id}.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canReview || isSubmitting || isApproved}
              onClick={() => void submitDecision("ESCALATE")}
            >
              <AlertOctagon className="h-4 w-4 text-amber-400" />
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
          </div>
        </div>
        {!canReview && (
          <p role="status" className="text-xs text-amber-300">
            Only an authenticated Compliance Reviewer can record a decision.
          </p>
        )}
        {approvalRequirements.length > 0 && (
          <div role="status" className="text-xs text-amber-300">
            <p>Final approval requirements:</p>
            <ul className="mt-1 list-disc pl-5">
              {approvalRequirements.map((requirement) => (
                <li key={requirement}>{requirement}</li>
              ))}
            </ul>
          </div>
        )}
        {decisionError && (
          <p role="alert" className="text-xs text-red-300">
            {decisionError}
          </p>
        )}

        {/* Immutable Audit Log */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
            <ClipboardList className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
            <span>Activity Log ({auditLog.length})</span>
          </div>
          <div className="space-y-2">
            {auditLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-[#020408] px-3 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      strokeWidth={1.5}
                      className={`h-3.5 w-3.5 ${
                        entry.action === "PASSPORT_APPROVED"
                          ? "text-teal-400"
                          : entry.action === "PASSPORT_ESCALATED"
                          ? "text-amber-400"
                          : "text-[#60A5FA]"
                      }`}
                    />
                    <span className="font-mono font-medium text-[#F8FAFC]">
                      {entry.action}
                    </span>
                    <span className="text-slate-400">by {entry.actor}</span>
                  </div>
                  {entry.notes && (
                    <p className="pl-5 text-xs text-slate-400">
                      {entry.notes}
                    </p>
                  )}
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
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
