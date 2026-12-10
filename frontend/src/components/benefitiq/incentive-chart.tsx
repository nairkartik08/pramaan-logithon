"use client";

import React from "react";
import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
import type { BenefitIQSimulationOutput } from "@/lib/benefitiq-mock";
import { formatInr } from "@/lib/utils";

interface IncentiveChartProps {
  simulation: BenefitIQSimulationOutput;
}

export function IncentiveChart({ simulation }: IncentiveChartProps) {
  const chartData = simulation.schemeDetails.map((item) => ({
    name: `${item.scheme} (${item.code})`,
    "Uncapped Rate (INR)": item.rawUncappedInr,
    "Capped Entitlement (INR)": item.cappedPotentialInr,
  }));

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>Rate Estimate vs. Capped Entitlement</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono">
            INR
          </Badge>
        </div>
        <CardDescription>
          Shows where government per-unit caps limit raw percentage payouts to
          determine your final legal claim.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-border bg-[#020408] text-xs text-slate-400">
            No active scheme bars to render for this HS code and date.
          </div>
        ) : (
          <div className="h-72 w-full rounded-lg border border-border bg-[#020408] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 12, right: 16, left: 8, bottom: 10 }}
              >
                <CartesianGrid
                  stroke="rgba(148, 163, 184, 0.12)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.2)" }}
                />
                <YAxis
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.2)" }}
                  tickFormatter={(v: number) =>
                    `₹${(v / 1000).toFixed(0)}k`
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#050912",
                    borderColor: "rgba(148, 163, 184, 0.24)",
                    borderRadius: "8px",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                  formatter={(value) => formatInr(Number(value ?? 0))}
                />
                <Legend wrapperStyle={{ fontSize: "12px", color: "#CBD5E1" }} />
                <Bar
                  dataKey="Uncapped Rate (INR)"
                  fill="#475569"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="Capped Entitlement (INR)"
                  fill="#1864FF"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
