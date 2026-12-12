"use client";

import { FileUp } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function IntakePage() {
  return (
    <WorkspaceShellCard
      step="01"
      title="Smart Intake"
      subtitle="Natural-language shipment parsing, PDF extraction, and Shipment Twin creation."
      description="Milestone 2 will implement the prompt composer, PDF upload dropzone, SRS demo preset buttons, and targeted slot-filling form here."
      icon={FileUp}
      endpoints={["POST /api/v1/intake/parse"]}
      nextHref="/hs-intelligence"
      nextLabel="Next: HS Intelligence"
    />
  );
}
