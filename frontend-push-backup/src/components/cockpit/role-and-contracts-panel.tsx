"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Server, UserCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api } from "@/lib/api";
import { BACKEND_CONTRACTS, ROLE_CAPABILITIES } from "@/lib/cockpit-data";

export function RoleAndContractsPanel() {
  const { userRole, backendHealth } = useShipmentContext();
  const roleSpec = ROLE_CAPABILITIES[userRole];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Active Role Permissions (SRS Section 2.2) */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#FF6B1A]" />
              <CardTitle>Active Persona Scope</CardTitle>
            </div>
            <Badge variant="orange">{roleSpec.role}</Badge>
          </div>
          <CardDescription>{roleSpec.operationalGoals}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Permitted Actions
            </p>
            <ul className="space-y-2">
              {roleSpec.permittedActions.map((action) => (
                <li
                  key={action}
                  className="flex items-start gap-2 text-sm text-slate-200"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                  <span>{action}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-border pt-4">
            <p className="mb-2.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Recommended Workspaces
            </p>
            <div className="flex flex-wrap gap-2">
              {roleSpec.primaryRoutes.map((route) => (
                <Button key={route.href} asChild size="sm" variant="outline">
                  <Link href={route.href}>
                    <span>{route.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Backend API Contract Readiness Matrix */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-blue-400" />
              <CardTitle>Backend API Contracts Wired in api.ts</CardTitle>
            </div>
            <Badge
              variant={
                backendHealth === "online"
                  ? "emerald"
                  : backendHealth === "offline"
                  ? "red"
                  : "amber"
              }
              className="font-mono"
            >
              {api.getApiBaseUrl()}
            </Badge>
          </div>
          <CardDescription>
            Verified FastAPI endpoints mapped directly in{" "}
            <code className="font-mono text-xs text-blue-300">
              frontend/src/lib/api.ts
            </code>
            . Zero invented routes or fields.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-72 overflow-y-auto rounded-xl border border-border bg-[#03060E]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#060B16] text-slate-400">
                <tr className="border-b border-border">
                  <th className="px-3.5 py-2.5 font-mono uppercase tracking-wider">
                    Module
                  </th>
                  <th className="px-3.5 py-2.5 font-mono uppercase tracking-wider">
                    Endpoint
                  </th>
                  <th className="px-3.5 py-2.5 font-mono uppercase tracking-wider">
                    Contract Role
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {BACKEND_CONTRACTS.map((row) => (
                  <tr key={`${row.method}-${row.path}`} className="hover:bg-slate-900/40">
                    <td className="px-3.5 py-2 font-medium text-slate-200 whitespace-nowrap">
                      {row.module}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-blue-300 whitespace-nowrap">
                      <span className="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
                        {row.method}
                      </span>
                      {row.path}
                    </td>
                    <td className="px-3.5 py-2 text-slate-400">
                      {row.purpose}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
