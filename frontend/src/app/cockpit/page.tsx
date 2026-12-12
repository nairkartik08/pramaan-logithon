"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Card, CardContent } from "@/components/ui/card";
import { LivePassportSnapshot } from "@/components/cockpit/live-passport-snapshot";
import { PipelineArchitecture } from "@/components/cockpit/pipeline-architecture";
import { RoleAndContractsPanel } from "@/components/cockpit/role-and-contracts-panel";
import { ShipmentCommandBar } from "@/components/cockpit/shipment-command-bar";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import type { PassportResponse } from "@/types/pramaan";

export default function CockpitPage() {
  const router = useRouter();
  const { authUser, authLoading } = useShipmentContext();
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

  return (
    <div className="space-y-8">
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
