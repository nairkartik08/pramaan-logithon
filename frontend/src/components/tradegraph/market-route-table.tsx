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
import type { MarketRouteCompareResponse } from "@/types/pramaan";

interface MarketRouteTableProps {
  comparison: MarketRouteCompareResponse;
  selectedDest: string;
  onSelectDest: (dest: string) => void;
  uploadedDocTypes?: string[];
}

export function MarketRouteTable({
  comparison,
  selectedDest,
  onSelectDest,
  uploadedDocTypes = [],
}: MarketRouteTableProps) {
  const normalizedUploaded = new Set(
    uploadedDocTypes.map((d) => d.trim().toLowerCase().replace(/_/g, " "))
  );
  const isDocUploaded = (docName: string) => {
    const key = docName.trim().toLowerCase().replace(/_/g, " ");
    if (normalizedUploaded.has(key)) return true;
    return Array.from(normalizedUploaded).some(
      (u) => u && (key.includes(u) || u.includes(key))
    );
  };
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>
              Destination Market Comparison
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
        <div className="grid gap-4 grid-cols-1">
          {(() => {
            const activeRoutes = comparison.routes.filter(
              (r) => r.destination_country === selectedDest
            );
            return activeRoutes.length > 0 ? activeRoutes : comparison.routes;
          })().map((route) => {
            const destCode = route.destination_country;
            const isSelected = selectedDest === destCode;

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
                    <p className="mt-1 leading-relaxed text-slate-400">
                      {route.compliance_notes}
                    </p>
                    {route.rules_of_origin?.criteria && (
                      <p className="mt-1 font-mono text-xs text-teal-300">
                        RoO: {route.rules_of_origin.criteria} ({route.rules_of_origin.status ?? "CHECK"})
                      </p>
                    )}
                    {route.destination_citations && route.destination_citations.length > 0 && (
                      <div className="mt-1.5 space-y-0.5 text-xs text-slate-400">
                        {route.destination_citations.map((cit) => (
                          <p key={cit.rule_id} className="font-mono text-[11px]">
                            [{cit.verification_status}] {cit.document_reference}
                          </p>
                        ))}
                      </div>
                    )}
                    {route.import_restrictions && route.import_restrictions.length > 0 && (
                      <div className="mt-2 space-y-1 text-xs text-amber-300">
                        {route.import_restrictions.map((rest) => (
                          <p key={rest}>• {rest}</p>
                        ))}
                      </div>
                    )}
                    {route.country_scheme_applicability && route.country_scheme_applicability.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-border pt-2">
                        {route.country_scheme_applicability.map((app) => (
                          <div key={app.scheme} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate text-slate-300">{app.scheme}</span>
                            <span className={app.applicable ? "font-mono text-teal-300" : "font-mono text-amber-300"}>
                              {app.applicable ? "Applicable" : "Not Applicable"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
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
                    <ul className="space-y-1.5 text-slate-300">
                      {route.required_documents.map((doc) => {
                        const uploaded = isDocUploaded(doc);
                        return (
                          <li key={doc} className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  uploaded ? "bg-emerald-400" : "bg-amber-400"
                                }`}
                              />
                              <span>{doc}</span>
                            </span>
                            <Badge
                              variant={uploaded ? "emerald" : "amber"}
                              className="font-mono text-[10px]"
                            >
                              {uploaded ? "Uploaded" : "Pending"}
                            </Badge>
                          </li>
                        );
                      })}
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
