"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FolderOpen, PackagePlus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LivePassportSnapshot } from "@/components/cockpit/live-passport-snapshot";
import { PipelineArchitecture } from "@/components/cockpit/pipeline-architecture";
import { RoleAndContractsPanel } from "@/components/cockpit/role-and-contracts-panel";
import { ShipmentCommandBar } from "@/components/cockpit/shipment-command-bar";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import type { PassportResponse } from "@/types/pramaan";

export default function CockpitPage() {
  const router = useRouter();
  const {
    authUser,
    authLoading,
    recentShipments,
    selectShipmentById,
    clearWorkspaceSession,
  } = useShipmentContext();
  const [livePassport, setLivePassport] = useState<PassportResponse | null>(
    null
  );

  useEffect(() => {
    if (!authLoading && !authUser) router.replace("/login");
  }, [authLoading, authUser, router]);

  if (authLoading || !authUser) {
    return (
      <Card className="mx-auto mt-12 max-w-md border-border bg-[#050912]">
        <CardContent className="p-6 text-center text-sm text-slate-400">
          {authLoading ? "Verifying your session..." : "Redirecting to sign in..."}
        </CardContent>
      </Card>
    );
  }

  function handleCreateNewShipment() {
    clearWorkspaceSession();
    setLivePassport(null);
    router.push("/intake");
  }

  function handleOpenShipment(shipmentId: string, status: string) {
    selectShipmentById(shipmentId);
    router.push(status === "approved" ? "/passport" : "/intake");
  }

  return (
    <div className="space-y-8">
      {/* Exporter Shipments Dashboard */}
      <Card className="border-slate-700/70 bg-[#050912]">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 sm:flex-row">
          <div>
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-[#60A5FA]" />
              <CardTitle>Your Shipments</CardTitle>
            </div>
            <CardDescription>
              Select an existing shipment to resume or create a new blank
              Draft.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="cobalt"
            size="sm"
            onClick={handleCreateNewShipment}
          >
            <PackagePlus className="h-4 w-4" />
            <span>Create New Shipment</span>
          </Button>
        </CardHeader>
        <CardContent>
          {recentShipments.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-700 bg-[#020408] p-8 text-center">
              <p className="text-sm font-medium text-slate-200">
                No shipments found for your account yet.
              </p>
              <p className="max-w-md text-xs text-slate-400">
                Start a fresh Draft in Shipment Intake to extract details,
                upload mandatory documents, and run compliance checks.
              </p>
              <Button
                type="button"
                variant="cobalt"
                size="sm"
                onClick={handleCreateNewShipment}
              >
                <PackagePlus className="h-4 w-4" />
                <span>Create New Shipment</span>
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {recentShipments.map((s) => {
                const actionLabel =
                  s.status === "approved"
                    ? "View Shipment"
                    : s.status === "draft"
                    ? "Resume Draft"
                    : "Continue Shipment";
                return (
                  <div
                    key={s.shipment_id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-[#020408] p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#60A5FA]">
                          {s.shipment_id}
                        </span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {s.workflow_state ?? s.status}
                        </Badge>
                      </div>
                      <p className="line-clamp-2 text-sm font-medium text-white">
                        {s.product_description || "Untitled Draft Shipment"}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        Dest: {s.destination_country || "Not set"} · Date:{" "}
                        {s.shipment_date || "Missing"}
                      </p>
                    </div>
                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleOpenShipment(s.shipment_id, s.status)
                        }
                      >
                        <span>{actionLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ShipmentCommandBar onPassportLoaded={setLivePassport} />
      <PipelineArchitecture livePassport={livePassport} />
      <LivePassportSnapshot
        livePassport={livePassport}
        onPassportLoaded={setLivePassport}
      />
      <RoleAndContractsPanel />
    </div>
  );
}
