"use client";

import React from "react";
import { FlaskConical } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { HoldRiskResponse } from "@/types/pramaan";

interface SHAPChartProps {
  holdRisk: HoldRiskResponse;
}

const FEATURE_LABELS: Record<string, string> = {
  qty_mismatch_ratio: "Qty Mismatch Ratio",
  weight_mismatch_ratio: "Weight Mismatch Ratio",
  missing_origin_decl: "Missing Origin Decl",
  missing_cif_insurance: "Missing CIF Insurance",
};

export function SHAPChart({ holdRisk }: SHAPChartProps) {
  const probPct = (holdRisk.hold_probability * 100).toFixed(1);
  const data = holdRisk.shap_drivers.map((d) => ({
    feature: FEATURE_LABELS[d.feature] ?? d.feature,
    shap: d.shap_value,
  }));

  return (
    <Card className="border-amber-500/25">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-amber-400" strokeWidth={1.5} />
            <CardTitle>Advisory Customs Hold Risk</CardTitle>
          </div>
          <Badge variant="amber" className="font-mono">
            Advisory Model
          </Badge>
        </div>
        <CardDescription>
          Estimated hold risk based on synthetic reference data. For guidance
          only; does not affect approval.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-[#020408] p-4">
          <div>
            <p className="font-mono text-xs text-slate-400">
              Estimated Hold Risk
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-amber-300 tabular-nums">
              {probPct}%
            </p>
          </div>
          <p className="max-w-xs text-xs leading-relaxed text-slate-400">
            Separate from your Document Readiness Score. Highlights which
            document mismatches most commonly trigger customs inspection.
          </p>
        </div>

        <div className="h-60 w-full rounded-lg border border-border bg-[#020408] p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 8, right: 20, left: 20, bottom: 8 }}
            >
              <CartesianGrid
                stroke="rgba(148, 163, 184, 0.12)"
                strokeDasharray="3 3"
              />
              <XAxis
                type="number"
                tick={{ fill: "#94A3B8", fontSize: 11 }}
                axisLine={{ stroke: "rgba(148, 163, 184, 0.2)" }}
              />
              <YAxis
                type="category"
                dataKey="feature"
                width={130}
                tick={{ fill: "#CBD5E1", fontSize: 11 }}
                axisLine={{ stroke: "rgba(148, 163, 184, 0.2)" }}
              />
              <ReferenceLine x={0} stroke="rgba(148, 163, 184, 0.35)" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#050912",
                  borderColor: "rgba(148, 163, 184, 0.24)",
                  borderRadius: "8px",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="shap" name="SHAP Impact" radius={[3, 3, 3, 3]}>
                {data.map((entry) => (
                  <Cell
                    key={entry.feature}
                    fill={entry.shap >= 0 ? "#FF6B1A" : "#14B8A6"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
