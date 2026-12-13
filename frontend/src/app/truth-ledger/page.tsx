"use client";

import React, { useState } from "react";
import {
  BookOpenCheck,
  CheckCircle2,
  GitPullRequest,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

interface LedgerFact {
  id: string;
  field: string;
  value: string;
  unit: string;
  source_doc_type: string;
  source_page: number;
  source_bbox: string;
  source_confidence: number;
  approved_by: string | null;
}

interface RippleResult {
  change_id: string;
  old_qty: number;
  new_qty: number;
  new_cartons: number | null;
  whole_cartons: boolean;
  new_net_mass_g: number;
  new_gross_mass_g: number;
  new_vgm_g: number;
  new_invoice_value_cents: number;
  affected_documents: Array<{ type: string; state: string }>;
}

interface GateResult {
  decision: string;
  reasons: string[];
  leo_date: string;
  shipping_bill_claim_declared: boolean;
  active_schemes: Array<{ scheme: string; code: string; rate_pct: number }>;
}

export default function TruthLedgerPage() {
  const [shipmentId, setShipmentId] = useState("SHP-DEMO-01");
  const [docType, setDocType] = useState("accepted_po");
  const [field, setField] = useState("price");
  const [value, setValue] = useState("340");
  const [unit, setUnit] = useState("INR");
  const [confidence, setConfidence] = useState("0.98");
  const [ledger, setLedger] = useState<{ facts: LedgerFact[] } | null>(null);
  const [selectedFact, setSelectedFact] = useState<LedgerFact | null>(null);

  const [oldQty, setOldQty] = useState("12000");
  const [newQty, setNewQty] = useState("10800");
  const [ripple, setRipple] = useState<RippleResult | null>(null);

  const [leoDate, setLeoDate] = useState("2026-12-30");
  const [claimDeclared, setClaimDeclared] = useState(true);
  const [gateResult, setGateResult] = useState<GateResult | null>(null);

  async function handleIngestClaim(e: React.FormEvent) {
    e.preventDefault();
    await fetch(`${API_BASE}/api/v1/truth-ledger/shipments/${shipmentId}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doc_type: docType,
        claims: [
          {
            field,
            value,
            unit,
            page: 1,
            bbox: [48, 120, 260, 148],
            confidence: parseFloat(confidence),
          },
        ],
      }),
    });
    const res = await fetch(`${API_BASE}/api/v1/truth-ledger/shipments/${shipmentId}/ledger`);
    const data = await res.json();
    setLedger(data);
    if (data.facts?.length) setSelectedFact(data.facts[0]);
  }

  async function handlePreviewRipple() {
    const res = await fetch(
      `${API_BASE}/api/v1/amendments/shipments/${shipmentId}/changes/preview`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          old_qty: parseInt(oldQty, 10),
          new_qty: parseInt(newQty, 10),
          units_per_carton: 24,
          unit_price_cents: 34000, // ₹340.00 in paise (exact integer)
        }),
      }
    );
    setRipple(await res.json());
  }

  async function handleIncentiveGate() {
    const res = await fetch(`${API_BASE}/api/v1/amendments/incentive-gate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmed_hs8: "61091000",
        dest_country: "DE",
        leo_date: leoDate,
        shipping_bill_claim_declared: claimDeclared,
      }),
    });
    setGateResult(await res.json());
  }

  function handleDemoReset() {
    setLedger(null);
    setSelectedFact(null);
    setRipple(null);
    setGateResult(null);
  }

  return (
    <div className="space-y-6">
      {/* Header Bar with DEMO badge & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-lg px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-[#D97706]/15 text-[#D97706] text-[11px] font-semibold">
            DEMO
          </span>
          <span className="text-xs text-muted-foreground">
            All currency values in <strong>INR (₹)</strong>, mass in <strong>grams (g)</strong>, exact integer math.
          </span>
        </div>
        <button
          type="button"
          onClick={handleDemoReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-border hover:bg-muted/40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Demo Reset
        </button>
      </div>

      {/* 4.1 Truth Ledger */}
      <div className="bg-card border border-border rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <BookOpenCheck className="w-4 h-4 text-primary" />
          <h1 className="font-display text-lg font-semibold">4.1 Shipment Truth Ledger</h1>
        </div>
        <form onSubmit={handleIngestClaim} className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
          <input value={shipmentId} onChange={(e) => setShipmentId(e.target.value)} placeholder="Shipment ID" className="px-2.5 py-2 border border-border rounded bg-background tabular-num" />
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className="px-2.5 py-2 border border-border rounded bg-background">
            <option value="accepted_po">accepted_po</option>
            <option value="invoice">invoice</option>
            <option value="packing_list">packing_list</option>
            <option value="weighbridge_slip">weighbridge_slip</option>
          </select>
          <input value={field} onChange={(e) => setField(e.target.value)} placeholder="Field" className="px-2.5 py-2 border border-border rounded bg-background" />
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Value (₹ / g)" className="px-2.5 py-2 border border-border rounded bg-background tabular-num" />
          <input value={confidence} onChange={(e) => setConfidence(e.target.value)} placeholder="Confidence" className="px-2.5 py-2 border border-border rounded bg-background tabular-num" />
          <button type="submit" className="px-3 py-2 rounded bg-primary text-primary-foreground font-medium cursor-pointer">
            Record Claim
          </button>
        </form>

        {ledger && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div className="overflow-x-auto border border-border rounded">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                    <th className="p-2.5">Field</th>
                    <th className="p-2.5">Value</th>
                    <th className="p-2.5">Source</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.facts.map((f) => (
                    <tr
                      key={f.id}
                      onClick={() => setSelectedFact(f)}
                      className="border-b border-border/60 hover:bg-muted/30 cursor-pointer"
                    >
                      <td className="p-2.5 font-medium">{f.field}</td>
                      <td className="p-2.5 tabular-num">
                        {f.unit === "INR" ? `₹${Number(f.value).toLocaleString("en-IN")}` : `${f.value} ${f.unit}`}
                      </td>
                      <td className="p-2.5">{f.source_doc_type} (p.{f.source_page})</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${f.approved_by ? "bg-[#0D7A6F]/15 text-[#0D7A6F]" : "bg-[#D97706]/15 text-[#D97706]"}`}>
                          {f.approved_by ? "APPROVED" : "NEEDS REVIEW"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedFact && (
              <div className="border border-border rounded p-4 bg-muted/20 space-y-2 text-xs">
                <div className="font-semibold">Source Document Highlight</div>
                <p className="text-muted-foreground">
                  Document: <strong>{selectedFact.source_doc_type}</strong> · Page {selectedFact.source_page} · Confidence {(selectedFact.source_confidence * 100).toFixed(0)}%
                </p>
                <div className="border border-dashed border-primary/50 rounded p-4 bg-card relative">
                  <span className="inline-block px-2 py-1 rounded bg-primary/15 border border-primary text-primary font-mono text-[11px]">
                    {selectedFact.field}: {selectedFact.unit === "INR" ? `₹${selectedFact.value}` : `${selectedFact.value} ${selectedFact.unit}`}
                  </span>
                  <div className="mt-2 text-[11px] text-muted-foreground tabular-num">
                    Bounding Box: {selectedFact.source_bbox || "[48, 120, 260, 148]"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4.3 Amendment Ripple */}
      <div className="bg-card border border-border rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <GitPullRequest className="w-4 h-4 text-primary" />
          <h2 className="font-display text-base font-semibold">4.3 Amendment Ripple Preview</h2>
        </div>
        <div className="flex flex-wrap gap-3 text-xs items-center">
          <input value={oldQty} onChange={(e) => setOldQty(e.target.value)} className="px-2.5 py-2 border border-border rounded bg-background tabular-num w-28" />
          <span>→</span>
          <input value={newQty} onChange={(e) => setNewQty(e.target.value)} className="px-2.5 py-2 border border-border rounded bg-background tabular-num w-28" />
          <button type="button" onClick={handlePreviewRipple} className="px-3 py-2 rounded bg-primary text-primary-foreground font-medium cursor-pointer">
            Preview Ripple
          </button>
        </div>
        {ripple && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded border border-border bg-muted/20">
              <div className="text-muted-foreground">Cartons</div>
              <div className="text-base font-semibold tabular-num">{ripple.new_cartons ?? "Fractional"}</div>
            </div>
            <div className="p-3 rounded border border-border bg-muted/20">
              <div className="text-muted-foreground">Net Mass</div>
              <div className="text-base font-semibold tabular-num">{(ripple.new_net_mass_g / 1000).toLocaleString("en-IN")} kg</div>
            </div>
            <div className="p-3 rounded border border-border bg-muted/20">
              <div className="text-muted-foreground">VGM (incl. Tare)</div>
              <div className="text-base font-semibold tabular-num">{(ripple.new_vgm_g / 1000).toLocaleString("en-IN")} kg</div>
            </div>
            <div className="p-3 rounded border border-border bg-muted/20">
              <div className="text-muted-foreground">Invoice Value (INR)</div>
              <div className="text-base font-semibold tabular-num">₹{(ripple.new_invoice_value_cents / 100).toLocaleString("en-IN")}</div>
            </div>
          </div>
        )}
      </div>

      {/* 4.5 Incentive Money Gate */}
      <div className="bg-card border border-border rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <ShieldCheck className="w-4 h-4 text-primary" />
          <h2 className="font-display text-base font-semibold">4.5 Incentive Money Gate</h2>
        </div>
        <div className="flex flex-wrap gap-3 text-xs items-center">
          <input type="date" value={leoDate} onChange={(e) => setLeoDate(e.target.value)} className="px-2.5 py-2 border border-border rounded bg-background tabular-num" />
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={claimDeclared} onChange={(e) => setClaimDeclared(e.target.checked)} />
            Shipping Bill Claim Declared
          </label>
          <button type="button" onClick={handleIncentiveGate} className="px-3 py-2 rounded bg-primary text-primary-foreground font-medium cursor-pointer">
            Check Money Gate
          </button>
        </div>
        {gateResult && (
          <div className={`p-4 rounded border text-xs space-y-2 ${gateResult.decision === "PASS" ? "bg-[#0D7A6F]/10 border-[#0D7A6F]/40" : "bg-[#DC2626]/10 border-[#DC2626]/40"}`}>
            <div className="flex items-center gap-2 font-semibold text-sm">
              {gateResult.decision === "PASS" ? <CheckCircle2 className="w-4 h-4 text-[#0D7A6F]" /> : <ShieldAlert className="w-4 h-4 text-[#DC2626]" />}
              <span>Gate Status: {gateResult.active_schemes.length === 0 ? "NOT NOTIFIED" : gateResult.decision}</span>
            </div>
            {gateResult.reasons.length > 0 && (
              <ul className="list-disc pl-5 space-y-1">
                {gateResult.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            )}
            <p className="text-muted-foreground">Estimate only, not a statutory guarantee. LEO Date: {gateResult.leo_date}</p>
          </div>
        )}
      </div>
    </div>
  );
}


