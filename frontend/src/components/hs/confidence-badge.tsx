"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";

interface ConfidenceBadgeProps {
  confidence: number;
  classificationState?: string | null;
  escalate?: boolean;
}

export function ConfidenceBadge({
  confidence,
  classificationState,
  escalate = false,
}: ConfidenceBadgeProps) {
  const label =
    classificationState ??
    (escalate
      ? "Expert review required"
      : confidence >= 0.75
      ? "Strongly supported candidate"
      : confidence >= 0.5
      ? "Plausible candidate"
      : "Ambiguous classification");

  if (
    escalate ||
    label === "Expert review required" ||
    label === "Insufficient product information"
  ) {
    return (
      <Badge variant="red" className="font-mono">
        <ShieldAlert className="h-3 w-3" />
        <span>{label}</span>
      </Badge>
    );
  }

  if (label === "Ambiguous classification" || label === "Plausible candidate") {
    return (
      <Badge variant="amber" className="font-mono">
        <AlertTriangle className="h-3 w-3" />
        <span>{label}</span>
      </Badge>
    );
  }

  return (
    <Badge variant="emerald" className="font-mono">
      <CheckCircle2 className="h-3 w-3" />
      <span>{label}</span>
    </Badge>
  );
}
