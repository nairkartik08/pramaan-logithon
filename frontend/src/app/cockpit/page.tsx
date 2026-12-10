"use client";

import React, { useState } from "react";

import { LivePassportSnapshot } from "@/components/cockpit/live-passport-snapshot";
import { PipelineArchitecture } from "@/components/cockpit/pipeline-architecture";
import { RoleAndContractsPanel } from "@/components/cockpit/role-and-contracts-panel";
import { ShipmentCommandBar } from "@/components/cockpit/shipment-command-bar";
import type { PassportResponse } from "@/types/pramaan";

export default function CockpitPage() {
  const [livePassport, setLivePassport] = useState<PassportResponse | null>(
    null
  );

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
