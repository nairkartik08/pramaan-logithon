"use client";

import React, { useEffect, useState } from "react";
import { Archive, History, RotateCcw, Search } from "lucide-react";
import { useShipmentContext } from "@/hooks/use-shipment-context";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

interface RepoDocument {
  document_id: string;
  shipment_id: string;
  doc_type: string;
  version: number;
  file_hash: string;
  state: string;
  created_at: string;
  buyer_or_exporter: string | null;
  hs_code: string | null;
  destination: string | null;
  fob_value_inr: number | null;
  shipment_status: string | null;
}

interface HistoricalData {
  hs_code: string;
  sample_count: number;
  baseline_status: string;
  avg_unit_weight_g: number | null;
  weight_delta_g: number | null;
  past_shipments: Array<{
    shipment_id: string;
    exporter_name: string;
    hs_code: string;
    destination: string;
    fob_value_inr: number;
    shipment_date: string;
    status: string;
    unit_weight_g: number;
  }>;
}

export default function RepositoryPage() {
  const { activeShipment } = useShipmentContext();
  const [query, setQuery] = useState("");
  const [hsCode, setHsCode] = useState("");
  const [docType, setDocType] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [results, setResults] = useState<RepoDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoricalData | null>(null);
  const [inspectDoc, setInspectDoc] = useState<{
    document: RepoDocument | null;
    shipment: Record<string, unknown> | null;
    claims: Array<Record<string, unknown>>;
    facts: Array<Record<string, unknown>>;
    audit_logs: Array<Record<string, unknown>>;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function runSearch() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("query", query.trim());
      if (hsCode.trim()) params.set("hs_code", hsCode.trim());
      if (docType) params.set("doc_type", docType);
      if (stateFilter) params.set("state", stateFilter);

      const resp = await fetch(`${API_BASE}/api/repository/search?${params.toString()}`);
      const data = await resp.json();
      setResults(Array.isArray(data.results) ? data.results : []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runSearch();
  }, [docType, stateFilter]);

  async function loadHistory(hs: string) {
    const resp = await fetch(`${API_BASE}/api/repository/history?hs_code=${encodeURIComponent(hs || "61091000")}`);
    setHistory(await resp.json());
  }

  async function openInspect(doc: RepoDocument) {
    const resp = await fetch(`${API_BASE}/api/repository/documents/${doc.document_id}`);
    const data = await resp.json();
    setInspectDoc({
      document: doc,
      shipment: data.shipment || null,
      claims: data.claims || [],
      facts: data.facts || [],
      audit_logs: data.audit_logs || [],
    });
    if (doc.hs_code) {
      await loadHistory(doc.hs_code);
    }
  }

  async function handleApplyBaseline(sourceShipmentId: string) {
    const targetId = activeShipment?.shipment_id || "SHP-DEMO-01";
    const resp = await fetch(`${API_BASE}/api/repository/apply-baseline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_shipment_id: targetId,
        source_shipment_id: sourceShipmentId,
        fields: ["price", "quantity", "net_mass_g"],
        actor: "exporter",
      }),
    });
    const data = await resp.json();
    setFeedback(`Applied baseline from ${sourceShipmentId} to ${targetId}: ${data.applied?.join(", ") || "none"}`);
  }

  function clearFilters() {
    setQuery("");
    setHsCode("");
    setDocType("");
    setStateFilter("");
  }

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-primary" />
            <h1 className="font-display text-lg font-semibold">
              Intelligent Document Repository &amp; Historical Reference
            </h1>
          </div>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border hover:bg-muted/40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>

        <div className="grid w-full grid-cols-1 gap-3 text-sm md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shipment ID, buyer, HS code..."
              className="w-full pl-8 pr-3 py-2 border border-border rounded bg-background"
            />
          </div>
          <input
            value={hsCode}
            onChange={(e) => setHsCode(e.target.value)}
            placeholder="HS Code (e.g. 61091000)"
            className="px-3 py-2 border border-border rounded bg-background tabular-num"
          />
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="px-3 py-2 border border-border rounded bg-background"
          >
            <option value="">All Doc Types</option>
            <option value="accepted_po">accepted_po</option>
            <option value="invoice">invoice</option>
            <option value="packing_list">packing_list</option>
            <option value="weighbridge_slip">weighbridge_slip</option>
          </select>
          <button
            type="button"
            onClick={runSearch}
            className="px-4 py-2 rounded bg-primary text-primary-foreground font-medium cursor-pointer"
          >
            Search Repository
          </button>
        </div>

        {feedback && (
          <div className="p-3 rounded border border-primary/40 bg-primary/10 text-xs text-primary">
            {feedback}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-muted-foreground">Searching repository...</p>
        ) : results.length === 0 ? (
          <div className="p-6 text-center border border-dashed border-border rounded text-sm text-muted-foreground space-y-2">
            <p>No matching documents found.</p>
            <button type="button" onClick={clearFilters} className="underline text-primary cursor-pointer">
              Clear all filters
            </button>
          </div>
        ) : (
          <div className="w-full max-w-full overflow-x-auto border border-border rounded">
            <table className="w-full min-w-[1050px] text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                  <th className="p-2.5">Doc Type</th>
                  <th className="p-2.5">Ver</th>
                  <th className="p-2.5">Shipment</th>
                  <th className="p-2.5">Buyer / Exporter</th>
                  <th className="p-2.5">HS Code</th>
                  <th className="p-2.5">Dest</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">State</th>
                  <th className="p-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr
                    key={r.document_id}
                    onClick={() => openInspect(r)}
                    className="border-b border-border/60 hover:bg-muted/30 cursor-pointer"
                  >
                    <td className="p-2.5 font-medium whitespace-normal break-words">{r.doc_type}</td>
                    <td className="p-2.5 tabular-num">v{r.version}</td>
                    <td className="p-2.5 tabular-num">{r.shipment_id}</td>
                    <td className="p-2.5 whitespace-normal break-words">{r.buyer_or_exporter || "—"}</td>
                    <td className="p-2.5 tabular-num">{r.hs_code || "—"}</td>
                    <td className="p-2.5 tabular-num">{r.destination || "—"}</td>
                    <td className="p-2.5 tabular-num text-muted-foreground">{r.created_at?.slice(0, 10) || "—"}</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded bg-muted text-xs font-medium">
                        {r.state}
                      </span>
                    </td>
                    <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex min-w-[190px] flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openInspect(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-muted/40 cursor-pointer"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => loadHistory(r.hs_code || "61091000")}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-muted/40 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        Historical Ref
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {inspectDoc?.document && (
        <div className="bg-card border border-border rounded-lg p-6 space-y-3 text-sm">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="font-display text-base font-semibold">
              Document Inspection: {inspectDoc.document.doc_type} (v{inspectDoc.document.version}) · {inspectDoc.document.shipment_id}
            </h2>
            <button type="button" onClick={() => setInspectDoc(null)} className="underline cursor-pointer">
              Close
            </button>
          </div>
          <p className="text-muted-foreground tabular-num">
            File Hash: {inspectDoc.document.file_hash ? `${inspectDoc.document.file_hash.slice(0, 16)}...` : "N/A"} · Created: {inspectDoc.document.created_at}
          </p>
          {inspectDoc.shipment && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 rounded border border-border bg-muted/20 p-3">
              <div><span className="text-muted-foreground">Exporter:</span> <strong>{String(inspectDoc.shipment.exporter_name || "—")}</strong></div>
              <div><span className="text-muted-foreground">IEC:</span> <strong className="tabular-num">{String(inspectDoc.shipment.iec_code || "—")}</strong></div>
              <div><span className="text-muted-foreground">HS Code:</span> <strong className="tabular-num">{String(inspectDoc.shipment.hs_code || "—")}</strong></div>
              <div><span className="text-muted-foreground">Destination:</span> <strong>{String(inspectDoc.shipment.destination_country || "—")}</strong></div>
              <div><span className="text-muted-foreground">FOB Value:</span> <strong className="tabular-num">₹{Number(inspectDoc.shipment.fob_value_inr || 0).toLocaleString("en-IN")}</strong></div>
              <div><span className="text-muted-foreground">Net Weight:</span> <strong className="tabular-num">{String(inspectDoc.shipment.net_weight_kg || 0)} kg</strong></div>
              <div><span className="text-muted-foreground">Shipment Date:</span> <strong className="tabular-num">{String(inspectDoc.shipment.shipment_date || "—")}</strong></div>
              <div><span className="text-muted-foreground">Status:</span> <strong>{String(inspectDoc.shipment.status || "—")}</strong></div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h3 className="font-semibold mb-1.5">Extracted Claims ({inspectDoc.claims.length})</h3>
              {inspectDoc.claims.length === 0 ? (
                <p className="text-muted-foreground">No claims recorded for this document.</p>
              ) : (
                <ul className="space-y-1">
                  {inspectDoc.claims.map((c, i) => (
                    <li key={i} className="border border-border rounded p-2 tabular-num">
                      <strong>{String(c.field)}</strong>: {String(c.value)} {String(c.unit || "")} (conf: {String(c.confidence)})
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="font-semibold mb-1.5">Shipment Facts ({inspectDoc.facts.length})</h3>
              {inspectDoc.facts.length === 0 ? (
                <p className="text-muted-foreground">No facts recorded for this shipment.</p>
              ) : (
                <ul className="space-y-1">
                  {inspectDoc.facts.map((f, i) => (
                    <li key={i} className="border border-border rounded p-2 tabular-num">
                      <strong>{String(f.field)}</strong>: {String(f.value)} {String(f.unit || "")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {history && (
        <div className="bg-card border border-border rounded-lg p-6 space-y-3 text-sm">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="font-display text-base font-semibold">
              Historical Reference: HS {history.hs_code} ({history.sample_count} shipments)
            </h2>
            <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-sm">
              {history.baseline_status}
            </span>
          </div>
          {history.avg_unit_weight_g !== null && (
            <p>
              <strong>Baseline Unit Weight:</strong> {history.avg_unit_weight_g} g
            </p>
          )}
          <div className="space-y-2">
            {history.past_shipments.map((s) => (
              <div key={s.shipment_id} className="flex items-center justify-between border border-border rounded p-2.5">
                <div className="tabular-num">
                  <strong>{s.shipment_id}</strong>
                  {s.exporter_name ? ` · ${s.exporter_name}` : ""}
                  {s.destination ? ` · ${s.destination}` : ""}
                  {" · "}
                  {s.unit_weight_g > 0 ? `${s.unit_weight_g} g/unit` : "Weight N/A"}
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyBaseline(s.shipment_id)}
                  className="px-2.5 py-1 rounded bg-primary text-primary-foreground font-medium cursor-pointer"
                >
                  Apply Historical Baseline
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
