"use client";

import React, { useState } from "react";
import { CheckCircle2, Container, ShieldAlert } from "lucide-react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

export default function CargoGatePage() {
  const [containerNo, setContainerNo] = useState("MSCU1234567");
  const [containerType, setContainerType] = useState("20FT");
  const [cargoWeightKg, setCargoWeightKg] = useState("12000");
  const [packingWeightKg, setPackingWeightKg] = useState("500");
  const [tareWeightKg, setTareWeightKg] = useState("2200");
  const [weighbridgeSlipKg, setWeighbridgeSlipKg] = useState("14700");
  const [cargoVolumeCbm, setCargoVolumeCbm] = useState("28.5");
  const [result, setResult] = useState<{
    decision: string;
    reasons: string[];
    calculated_total_kg: number;
    weighbridge_slip_kg: number;
    container_capacity_cbm: number;
    photo_limitation_note: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/cargo-gate/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          container_no: containerNo,
          container_type: containerType,
          cargo_weight_kg: parseFloat(cargoWeightKg),
          packing_weight_kg: parseFloat(packingWeightKg),
          tare_weight_kg: parseFloat(tareWeightKg),
          weighbridge_slip_kg: parseFloat(weighbridgeSlipKg),
          cargo_volume_cbm: parseFloat(cargoVolumeCbm),
        }),
      });
      const data = await resp.json();
      setResult(data);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border rounded-lg p-6">
        <div className="flex items-center gap-3 border-b border-border pb-4 mb-5">
          <div className="w-9 h-9 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
            <Container className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold">
              4.2 Paper-to-Cargo Gate
            </h1>
            <p className="text-xs text-muted-foreground">
              ISO 6346 check digit, weighbridge slip match, and container CBM fit verification.
            </p>
          </div>
        </div>

        <form onSubmit={handleCheck} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Container Number (ISO 6346)</label>
            <input
              type="text"
              required
              value={containerNo}
              onChange={(e) => setContainerNo(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Container Type</label>
            <select
              value={containerType}
              onChange={(e) => setContainerType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded bg-background"
            >
              <option value="20FT">20FT (33.2 CBM)</option>
              <option value="40FT">40FT (67.7 CBM)</option>
              <option value="40HC">40HC (76.3 CBM)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Cargo Volume (CBM)</label>
            <input
              type="number"
              step="0.1"
              required
              value={cargoVolumeCbm}
              onChange={(e) => setCargoVolumeCbm(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Cargo Weight (kg)</label>
            <input
              type="number"
              step="0.1"
              required
              value={cargoWeightKg}
              onChange={(e) => setCargoWeightKg(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Packing Weight (kg)</label>
            <input
              type="number"
              step="0.1"
              required
              value={packingWeightKg}
              onChange={(e) => setPackingWeightKg(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Container Tare (kg)</label>
            <input
              type="number"
              step="0.1"
              required
              value={tareWeightKg}
              onChange={(e) => setTareWeightKg(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Weighbridge Slip (kg)</label>
            <input
              type="number"
              step="0.1"
              required
              value={weighbridgeSlipKg}
              onChange={(e) => setWeighbridgeSlipKg(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular-num border border-border rounded bg-background"
            />
          </div>
          <div className="md:col-span-2 flex items-end justify-end">
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-sm font-medium rounded bg-primary text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              {loading ? "Checking..." : "Run Cargo Gate Check"}
            </button>
          </div>
        </form>

        {result && (
          <div
            className={`mt-5 p-4 rounded border text-xs space-y-2 ${
              result.decision === "RELEASE"
                ? "bg-[#0D7A6F]/10 border-[#0D7A6F]/40"
                : "bg-[#DC2626]/10 border-[#DC2626]/40"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold text-sm">
              {result.decision === "RELEASE" ? (
                <CheckCircle2 className="w-4 h-4 text-[#0D7A6F]" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
              )}
              <span>Gate Decision: {result.decision}</span>
            </div>
            {result.reasons.length > 0 && (
              <ul className="list-disc pl-5 space-y-1">
                {result.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
            <p className="text-muted-foreground">{result.photo_limitation_note}</p>
          </div>
        )}
      </div>
    </div>
  );
}


