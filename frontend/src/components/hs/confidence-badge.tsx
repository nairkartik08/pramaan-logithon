"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";

interface ConfidenceBadgeProps {
  confidence: number;
  escalate?: boolean;
}

export function ConfidenceBadge({
  confidence,
  escalate = false,
}: ConfidenceBadgeProps) {
  const pct = Math.round(confidence * 100);

  if (escalate || confidence < 0.55) {
    return (
      <Badge variant="red" className="font-mono">
        <ShieldAlert className="h-3 w-3" />
        <span>{pct}% · BM25 Match Score · ESCALATE</span>
      </Badge>
    );
  }

  if (confidence < 0.75) {
    return (
      <Badge variant="amber" className="font-mono">
        <AlertTriangle className="h-3 w-3" />
        <span>{pct}% · BM25 Match Score · REVIEW</span>
      </Badge>
    );
  }

  return (
    <Badge variant="emerald" className="font-mono">
      <CheckCircle2 className="h-3 w-3" />
      <span>{pct}% · BM25 Match Score · HIGH</span>
    </Badge>
  );
}
