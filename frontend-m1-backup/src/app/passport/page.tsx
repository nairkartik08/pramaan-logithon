"use client";

import { Award } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function PassportPage() {
  return (
    <WorkspaceShellCard
      step="07"
      title="Export Readiness Passport"
      subtitle="Unified assessment assembly, CHA/Reviewer approval gate, Live IMPEX JSON, and PDF export."
      description="Milestone 4 will implement the full Passport summary, human APPROVE/ESCALATE workflow, and gated Live IMPEX JSON & Passport PDF exports."
      icon={Award}
      endpoints={[
        "GET /api/v1/passport/{shipment_id}",
        "POST /api/v1/passport/{shipment_id}/approve",
        "GET /api/v1/passport/{shipment_id}/export/json",
        "GET /api/v1/passport/{shipment_id}/export/pdf",
      ]}
      requiresHsGate
    />
  );
}
