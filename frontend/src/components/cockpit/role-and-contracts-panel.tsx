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
import { BACKEND_CONTRACTS, ROLE_CAPABILITIES } from "@/lib/cockpit-data";

export function RoleAndContractsPanel() {
  const { authUser, backendHealth } = useShipmentContext();
  const roleSpec =
    ROLE_CAPABILITIES[
      authUser?.role === "Compliance Reviewer"
        ? "Compliance Reviewer"
        : "MSME Exporter"
    ];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Active Role Permissions */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#FF6B1A]" strokeWidth={1.5} />
              <CardTitle>Your Role &amp; Permissions</CardTitle>
            </div>
            <Badge variant="orange">
              {authUser?.role ?? "Authentication required"}
            </Badge>
          </div>
          <CardDescription>{roleSpec.operationalGoals}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2.5 font-mono text-xs text-slate-400">
              What You Can Do
            </p>
            <ul className="space-y-2">
              {roleSpec.permittedActions.map((action) => (
                <li
                  key={action}
                  className="flex items-start gap-2 text-sm text-slate-200"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" strokeWidth={1.5} />
                  <span>{action}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-border pt-4">
            <p className="mb-2.5 font-mono text-xs text-slate-400">
              Quick Links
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

      {/* Verification Capabilities */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#60A5FA]" strokeWidth={1.5} />
              <CardTitle>Available Checks &amp; Tools</CardTitle>
            </div>
            <Badge
              variant={
                backendHealth === "online"
                  ? "emerald"
                  : backendHealth === "offline"
                  ? "amber"
                  : "amber"
              }
              className="font-mono"
            >
              {backendHealth === "online" ? "Live Server Active" : "Local Preview Mode"}
            </Badge>
          </div>
          <CardDescription>
            Overview of the compliance, incentive, and document verification checks
            included in your export workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border bg-[#020408]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#091020] text-slate-400">
                <tr className="border-b border-border">
                  <th className="px-3.5 py-2.5 font-mono font-medium">
                    Workspace
                  </th>
                  <th className="px-3.5 py-2.5 font-mono font-medium">
                    What It Does
                  </th>
                  <th className="px-3.5 py-2.5 font-mono font-medium text-right">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {BACKEND_CONTRACTS.filter((row) => row.module !== "Health").map((row) => (
                  <tr key={`${row.method}-${row.path}`} className="hover:bg-[#050912]">
                    <td className="px-3.5 py-2.5 font-medium text-slate-200 whitespace-nowrap">
                      {row.module}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-400">
                      {row.purpose}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-xs text-teal-300 whitespace-nowrap">
                      Ready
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
