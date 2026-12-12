"use client";

import { BellRing } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function RulePulsePage() {
  return (
    <WorkspaceShellCard
      step="06"
      title="RulePulse Regulatory Monitor"
      subtitle="Circular simulation, rule-version diffing, and open-shipment rupee impact analysis."
      description="Milestone 4 will implement the RulePulse simulation form, old vs. new rule diff cards, and affected open-shipment delta tables while preserving closed snapshots."
      icon={BellRing}
      endpoints={["POST /api/v1/rulepulse/simulate"]}
      nextHref="/passport"
      nextLabel="Next: Readiness Passport"
    />
  );
}
