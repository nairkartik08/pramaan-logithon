"use client";

import { Calculator } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function BenefitIQPage() {
  return (
    <WorkspaceShellCard
      step="04"
      title="BenefitIQ & What-If Simulator"
      subtitle="Google OR-Tools CP-SAT scheme optimization, per-unit cap arithmetic, and exclusion checks."
      description="Milestone 3 will implement the CP-SAT optimal stack view, Recharts payout breakdown, and live What-If controls including Advance Authorisation and forced scheme infeasibility testing."
      icon={Calculator}
      endpoints={[
        "POST /api/v1/benefitiq/evaluate/{shipment_id}",
        "POST /api/v1/benefitiq/whatif",
      ]}
      requiresHsGate
      nextHref="/document-dna"
      nextLabel="Next: Document DNA"
    />
  );
}
