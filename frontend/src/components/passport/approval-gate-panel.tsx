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
  auditLog: PassportAuditEntry[];
  onDecision: (req: PassportApprovalRequest) => void;
}

export function ApprovalGatePanel({
  passport,
  defaultActor,
  auditLog,
  onDecision,
}: ApprovalGatePanelProps) {
  const [actor, setActor] = useState(defaultActor || "Senior CHA Reviewer");
  const [notes, setNotes] = useState(
    "Verified ITC-HS8, BenefitIQ bundle citations, and commercial invoice vs packing list parity."
  );

  const isApproved = passport.approval_status === "approved";
  const isEscalated = passport.approval_status === "escalated";
  const isHsConfirmed =
    passport.shipment.hs_confirmed && Boolean(passport.shipment.confirmed_hs8);

  return (
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-teal-400" />
            <CardTitle>Human Reviewer Approval Gate</CardTitle>
          </div>
          <Badge
            variant={isApproved ? "emerald" : isEscalated ? "red" : "amber"}
            className="font-mono text-[10px] uppercase"
          >
            {passport.approval_status}
          </Badge>
        </div>
        <CardDescription>
          Live IMPEX JSON and Export Readiness Passport PDF exports remain
          locked until an authorised CHA / Compliance Reviewer records{" "}
          <code className="font-mono text-xs text-blue-300">APPROVE</code>.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="passport-actor"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Reviewer / CHA Name
            </label>
            <input
              id="passport-actor"
              type="text"
              value={actor}
              onChange={(e) => setActor(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 font-mono text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="passport-notes"
              className="block font-mono text-[10px] uppercase tracking-wider text-slate-400"
            >
              Audit Sign-Off Notes
            </label>
            <input
              id="passport-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional sign-off or escalation reason"
              className="h-10 w-full rounded-xl border border-slate-700 bg-[#03060E] px-3 text-xs text-slate-100 focus:border-blue-400 focus:outline-none"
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
              onClick={() =>
                onDecision({
                  actor: actor.trim() || "Compliance Reviewer",
                  decision: "ESCALATE",
                  notes,
                })
              }
            >
              <AlertOctagon className="h-4 w-4 text-amber-400" />
              <span>Escalate to Compliance Lead</span>
            </Button>

            <Button
              type="button"
              variant="emerald"
              size="sm"
              disabled={!isHsConfirmed || !actor.trim()}
              onClick={() =>
                onDecision({
                  actor: actor.trim() || "Senior CHA Reviewer",
                  decision: "APPROVE",
                  notes,
                })
              }
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Approve &amp; Unlock Exports</span>
            </Button>
          </div>
        </div>

        {/* Immutable Audit Log */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            <ClipboardList className="h-3.5 w-3.5 text-blue-400" />
            <span>Session Audit Trail ({auditLog.length})</span>
          </div>
          <div className="space-y-2">
            {auditLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-[#03060E] px-3 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className={`h-3.5 w-3.5 ${
                        entry.action === "PASSPORT_APPROVED"
                          ? "text-teal-400"
                          : entry.action === "PASSPORT_ESCALATED"
                          ? "text-amber-400"
                          : "text-blue-400"
                      }`}
                    />
                    <span className="font-mono font-semibold text-white">
                      {entry.action}
                    </span>
                    <span className="text-slate-400">by {entry.actor}</span>
                  </div>
                  {entry.notes && (
                    <p className="pl-5 text-[11px] text-slate-400">
                      {entry.notes}
                    </p>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-500">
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
