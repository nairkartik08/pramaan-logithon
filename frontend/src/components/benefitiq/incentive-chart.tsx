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
    <Card className="border-slate-700/70">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-400" />
            <CardTitle>Uncapped Illusion vs. Statutory Cap</CardTitle>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            Recharts · INR
          </Badge>
        </div>
        <CardDescription>
          Visualizes how statutory per-unit caps bound raw percentage payouts
          before CP-SAT selects the optimal legal stack.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-[280px] items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#03060E]/60 text-xs text-slate-400">
            No active scheme bars to render for this HS code and date.
          </div>
        ) : (
          <div className="h-[290px] w-full rounded-xl border border-border bg-[#03060E] p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 12, right: 16, left: 8, bottom: 10 }}
              >
                <CartesianGrid
                  stroke="rgba(148, 163, 184, 0.14)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.25)" }}
                />
                <YAxis
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.25)" }}
                  tickFormatter={(v: number) =>
                    `₹${(v / 1000).toFixed(0)}k`
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#060B16",
                    borderColor: "rgba(148, 163, 184, 0.3)",
                    borderRadius: "10px",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                  formatter={(value) => formatInr(Number(value ?? 0))}
                />
                <Legend wrapperStyle={{ fontSize: "12px", color: "#CBD5E1" }} />
                <Bar
                  dataKey="Uncapped Rate (INR)"
                  fill="#FF6B1A"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="Capped Entitlement (INR)"
                  fill="#1864FF"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
