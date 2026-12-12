"use client";

import { FileCheck2 } from "lucide-react";

import { WorkspaceShellCard } from "@/components/layout/workspace-shell-card";

export default function DocumentDnaPage() {
  return (
    <WorkspaceShellCard
      step="05"
      title="Document DNA & Risk"
      subtitle="Eight deterministic Invoice vs. Packing List checks, 35/25/25/15 Readiness Score, and experimental SHAP risk."
      description="Milestone 4 will implement the split-diff comparison table, Readiness Score gauge, one-click non-destructive draft reconciliation, and separate experimental XGBoost + SHAP panel."
      icon={FileCheck2}
      endpoints={[
        "POST /api/v1/documents/check",
        "POST /api/v1/documents/reconcile",
        "POST /api/v1/documents/hold-risk",
      ]}
      nextHref="/rulepulse"
      nextLabel="Next: RulePulse"
    />
  );
}
