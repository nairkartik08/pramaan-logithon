"use client";

import React from "react";
import { FileCheck, Globe2, Shield } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DESTINATION_PROFILES } from "@/lib/tradegraph-mock";
import type { MarketRouteCompareResponse } from "@/types/pramaan";

interface MarketRouteTableProps {
  comparison: MarketRouteCompareResponse;
  selectedDest: "DE" | "AE" | "US";
  onSelectDest: (dest: "DE" | "AE" | "US") => void;
}

export function MarketRouteTable({
  comparison,
  selectedDest,
  onSelectDest,
}: MarketRouteTableProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>
              Destination Market Comparison (Germany vs. UAE vs. US)
            </CardTitle>
          </div>
          <Badge variant="outline" className="font-mono">
            Side-by-Side Requirements
          </Badge>
        </div>
        <CardDescription>
          Compare FTA tariff status, Rules of Origin, and required export
          documents for{" "}
          <span className="font-mono text-slate-200">
            {comparison.shipment_date}
          </span>
          . Click any market card to focus the map above.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="grid gap-4 lg:grid-cols-3">
          {comparison.routes.map((route) => {
            const destCode = route.destination_country as "DE" | "AE" | "US";
            const isSelected = selectedDest === destCode;
            const profile = DESTINATION_PROFILES[destCode];

            return (
              <div
                key={route.destination_country}
                onClick={() => onSelectDest(destCode)}
                className={`cursor-pointer rounded-xl border p-5 transition-[color,background-color,border-color] duration-150 ${
                  isSelected
                    ? "border-[#1864FF] bg-[#091020]"
                    : "border-border bg-[#020408] hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <span className="font-mono text-xs text-[#60A5FA]">
                      ISO {route.destination_country}
                    </span>
                    <h3 className="font-[family-name:var(--font-display)] text-lg font-medium text-[#F8FAFC]">
                      {route.country_name}
                    </h3>
                  </div>
                  {isSelected && (
                    <Badge variant="blue" className="font-mono">
                      Graph Focused
                    </Badge>
                  )}
                </div>

                <div className="mt-4 space-y-4 text-xs">
                  <div>
                    <p className="font-mono text-xs text-slate-500">
                      Tariff / FTA Preference
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-200">
                      {route.fta_status}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-xs text-slate-500">
                      Origin &amp; Destination Rules
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-300">
                      {profile.origin_rule}
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-400">
                      {route.compliance_notes}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1.5 flex items-center gap-1 font-mono text-xs text-slate-500">
                      <Shield className="h-3.5 w-3.5 text-teal-400" strokeWidth={1.5} />
                      Active Rules ({route.active_schemes.length}) / Expired (
                      {route.expired_schemes.length})
                    </p>
                    {route.active_schemes.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {route.active_schemes.map((s) => (
                          <Badge
                            key={s.rule_id}
                            variant="emerald"
                            className="font-mono"
                          >
                            {s.scheme} ({s.code})
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-amber-300">
                        0 active rules on {comparison.shipment_date}
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 flex items-center gap-1 font-mono text-xs text-slate-500">
                      <FileCheck className="h-3.5 w-3.5 text-[#FF6B1A]" strokeWidth={1.5} />
                      Required Documents
                    </p>
                    <ul className="space-y-1 text-slate-300">
                      {route.required_documents.map((doc) => (
                        <li key={doc} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-blue-400" />
                          <span>{doc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
