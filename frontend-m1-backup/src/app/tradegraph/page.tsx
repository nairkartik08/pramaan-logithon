"use client";

import { GitBranch } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function TradeGraphPage() {
  return (
    <WorkspaceShellCard
      step="03"
      title="TradeGraph & MarketRoute"
      subtitle="Temporal policy knowledge graph and DE vs. AE vs. US destination comparison."
      description="Milestone 3 will embed the interactive React Flow TradeGraph canvas, shipment_date expiry filtering, rule citation cards, and MarketRoute comparison table."
      icon={GitBranch}
      endpoints={[
        "GET /api/v1/marketroute/graph",
        "GET /api/v1/marketroute/compare",
      ]}
      requiresHsGate
      nextHref="/benefitiq"
      nextLabel="Next: BenefitIQ"
    />
  );
}
