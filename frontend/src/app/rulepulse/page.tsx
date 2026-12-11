"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { ImpactAlert } from "@/components/rulepulse/impact-alert";
import { RuleDiffPanel } from "@/components/rulepulse/rule-diff-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import {
  RULEPULSE_PRESETS,
  type ExtendedRuleSimulateResult,
} from "@/lib/rulepulse-mock";
import type { RuleSimulateRequest } from "@/types/pramaan";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

export default function RulePulsePage() {
  const { sessionAlerts, addSessionAlert } =
    useShipmentContext();

  const [form, setForm] = useState<RuleSimulateRequest>(
    () => ({ ...RULEPULSE_PRESETS[0].request })
  );
  const [latestDiff, setLatestDiff] =
    useState<ExtendedRuleSimulateResult | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  async function handleSimulate() {
    setIsSimulating(true);
    setSimError(null);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/rulepulse/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.detail || `HTTP ${resp.status}`);
      }
      const result: ExtendedRuleSimulateResult = {
        ...data,
        effective_date: form.effective_date,
        target_hs_prefix: form.target_hs_prefix,
        old_cap_inr_per_unit: null,
        new_cap_inr_per_unit: form.new_cap_inr_per_unit ?? null,
        total_open_delta_inr: (data.affected_open_shipments || []).reduce(
          (acc: number, s: { delta_inr?: number }) => acc + (s.delta_inr || 0),
          0
        ),
        closed_preserved_count: 0,
      };
      setLatestDiff(result);
      addSessionAlert(data);
    } catch (err) {
      setSimError(
        err instanceof Error ? err.message : "Backend simulation failed."
      );
    } finally {
      setIsSimulating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Step 06
            </Badge>
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Policy Updates &amp; Impact
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Preview how new DGFT and CBIC circular rate updates change payouts on
            open shipments while keeping approved filings locked to their
            original rules.
          </p>
        </div>

        <Button asChild variant="default" size="sm">
          <Link href="/passport">
            <span>Continue to Approval &amp; Export</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      <RuleDiffPanel
        form={form}
        onFormChange={setForm}
        onSimulate={handleSimulate}
        latestDiff={latestDiff}
      />

      <ImpactAlert alerts={sessionAlerts} />
    </div>
  );
}
