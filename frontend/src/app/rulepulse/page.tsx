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
  mockSimulateRuleUpdate,
  RULEPULSE_PRESETS,
  type ExtendedRuleSimulateResult,
} from "@/lib/rulepulse-mock";
import type { RuleSimulateRequest } from "@/types/pramaan";

export default function RulePulsePage() {
  const { recentShipments, sessionAlerts, addSessionAlert } =
    useShipmentContext();

  const [form, setForm] = useState<RuleSimulateRequest>(
    () => ({ ...RULEPULSE_PRESETS[0].request })
  );
  const [latestDiff, setLatestDiff] =
    useState<ExtendedRuleSimulateResult | null>(null);

  function handleSimulate() {
    const result = mockSimulateRuleUpdate(form, recentShipments);
    setLatestDiff(result);
    addSessionAlert({
      alert_id: result.alert_id,
      notification_no: result.notification_no,
      new_rule_id: result.new_rule_id,
      supersedes: result.supersedes,
      old_rate_pct: result.old_rate_pct,
      new_rate_pct: result.new_rate_pct,
      affected_open_shipments: result.affected_open_shipments,
      closed_assessments_untouched: result.closed_assessments_untouched,
    });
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
