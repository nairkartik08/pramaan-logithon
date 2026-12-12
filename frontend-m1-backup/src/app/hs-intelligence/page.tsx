"use client";

import { ScanSearch } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function HSIntelligencePage() {
  return (
    <WorkspaceShellCard
      step="02"
      title="HS Intelligence"
      subtitle="BM25 ITC-HS retrieval, disambiguation prompts, SCOMET escalation, and human confirmation gate."
      description="Milestone 2 will implement candidate ranking cards, confidence badges, knit vs. woven disambiguation, and the mandatory HS confirmation action."
      icon={ScanSearch}
      endpoints={["POST /api/v1/hs/classify", "POST /api/v1/hs/confirm"]}
      nextHref="/tradegraph"
      nextLabel="Next: TradeGraph"
    />
  );
}
