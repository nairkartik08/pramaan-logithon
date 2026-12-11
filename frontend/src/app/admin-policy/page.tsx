"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  FileText,
  History,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { useShipmentContext } from "@/hooks/use-shipment-context";

interface PolicyRecord {
  version_id: string;
  policy_id: string;
  version_number: number;
  policy_name: string;
  scheme: string;
  code: string;
  hs_prefix: string;
  rate_pct: number;
  cap_inr_per_unit: number | null;
  valid_from: string;
  valid_to: string | null;
  notification_no: string;
  notification_date: string | null;
  source_url: string;
  verification_status: string;
  status: string;
  created_by: string;
  verified_by: string | null;
  verified_at: string | null;
  published_by: string | null;
  published_at: string | null;
  created_at: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

export default function AdminPolicyPage() {
  const { userRole, setUserRole } = useShipmentContext();
  const isAdmin = userRole === "Policy Admin";

  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [schemeFilter, setSchemeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Create / Edit form state
  const [editingVersionId, setEditingVersionId] = useState<string | null>(null);
  const [policyName, setPolicyName] = useState("");
  const [scheme, setScheme] = useState("RoSCTL");
  const [code, setCode] = useState("610901");
  const [hsPrefix, setHsPrefix] = useState("6109");
  const [ratePct, setRatePct] = useState("3.1");
  const [capInrPerUnit, setCapInrPerUnit] = useState("18");
  const [validFrom, setValidFrom] = useState("2026-12-20");
  const [validTo, setValidTo] = useState("");
  const [notificationNo, setNotificationNo] = useState("");
  const [notificationDate, setNotificationDate] = useState("2026-12-15");
  const [sourceUrl, setSourceUrl] = useState("https://dgft.gov.in/CP/?opt=rosctl");
  const [submitting, setSubmitting] = useState(false);

  // Detail & History drawers
  const [selectedPolicy, setSelectedPolicy] = useState<PolicyRecord | null>(null);
  const [historyVersions, setHistoryVersions] = useState<PolicyRecord[] | null>(null);

  async function loadPolicies() {
    setLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/policies`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      setPolicies(Array.isArray(data.policies) ? data.policies : []);
    } catch (err) {
      setFeedback({
        type: "error",
        message: `Failed to load policies from backend: ${err instanceof Error ? err.message : "Unknown error"}`,
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPolicies();
  }, []);

  const filteredPolicies = useMemo(() => {
    return policies.filter((p) => {
      const q = search.trim().toLowerCase();
      if (
        q &&
        !p.policy_name.toLowerCase().includes(q) &&
        !p.hs_prefix.toLowerCase().includes(q) &&
        !p.notification_no.toLowerCase().includes(q) &&
        !p.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (schemeFilter && p.scheme !== schemeFilter) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      return true;
    });
  }, [policies, search, schemeFilter, statusFilter]);

  function resetForm() {
    setEditingVersionId(null);
    setPolicyName("");
    setScheme("RoSCTL");
    setCode("610901");
    setHsPrefix("6109");
    setRatePct("3.1");
    setCapInrPerUnit("18");
    setValidFrom("2026-12-20");
    setValidTo("");
    setNotificationNo("");
    setNotificationDate("2026-12-15");
    setSourceUrl("https://dgft.gov.in/CP/?opt=rosctl");
  }

  function startEdit(p: PolicyRecord) {
    setEditingVersionId(p.version_id);
    setPolicyName(p.policy_name);
    setScheme(p.scheme);
    setCode(p.code);
    setHsPrefix(p.hs_prefix);
    setRatePct(String(p.rate_pct));
    setCapInrPerUnit(p.cap_inr_per_unit !== null ? String(p.cap_inr_per_unit) : "");
    setValidFrom(p.valid_from);
    setValidTo(p.valid_to || "");
    setNotificationNo(p.notification_no);
    setNotificationDate(p.notification_date || p.valid_from);
    setSourceUrl(p.source_url);
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSubmitting(true);
    setFeedback(null);

    const payload = {
      policy_name: policyName,
      scheme,
      code,
      hs_prefix: hsPrefix,
      rate_pct: parseFloat(ratePct),
      cap_inr_per_unit: capInrPerUnit.trim() ? parseFloat(capInrPerUnit) : null,
      valid_from: validFrom,
      valid_to: validTo.trim() || null,
      notification_no: notificationNo,
      notification_date: notificationDate || validFrom,
      source_url: sourceUrl,
    };

    try {
      const url = editingVersionId
        ? `${API_BASE}/api/v1/policies/${editingVersionId}`
        : `${API_BASE}/api/v1/policies`;
      const method = editingVersionId ? "PUT" : "POST";
      const resp = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-User-Role": "policy_admin",
          "X-User-Id": "admin_user",
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
      await loadPolicies();
      resetForm();
      setFeedback({
        type: "success",
        message: editingVersionId
          ? `Saved draft version ${data.version_id} (v${data.version_number}).`
          : `Created draft policy ${data.version_id}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save policy.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(versionId: string) {
    setFeedback(null);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/policies/${versionId}/verify`, {
        method: "POST",
        headers: { "X-User-Role": "policy_admin", "X-User-Id": "admin_user" },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
      await loadPolicies();
      setFeedback({ type: "success", message: `Verified source for ${versionId}.` });
    } catch (err) {
      setFeedback({ type: "error", message: err instanceof Error ? err.message : "Verification failed." });
    }
  }

  async function handlePublish(versionId: string) {
    setFeedback(null);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/policies/${versionId}/publish`, {
        method: "POST",
        headers: { "X-User-Role": "policy_admin", "X-User-Id": "admin_user" },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
      await loadPolicies();
      setFeedback({
        type: "success",
        message: `Published ${versionId}. ${data.notifications_created ?? 0} exporter notification(s) generated.`,
      });
    } catch (err) {
      setFeedback({ type: "error", message: err instanceof Error ? err.message : "Publish failed." });
    }
  }

  async function handleViewHistory(policyId: string) {
    try {
      const resp = await fetch(`${API_BASE}/api/v1/policies/${policyId}/history`);
      const data = await resp.json();
      setHistoryVersions(data.versions || []);
    } catch {
      setHistoryVersions([]);
    }
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] text-[#0F1E36] p-6">
        <div className="max-w-xl mx-auto bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#DC2626]">
            <ShieldAlert className="w-5 h-5" />
            <h1 className="text-lg font-semibold">Policy Admin Role Required</h1>
          </div>
          <p className="text-sm text-[#0F1E36]/75">
            Current role is <strong>{userRole}</strong>. Policy creation, verification, and publishing are restricted to authorized Policy Administrators.
          </p>
          <button
            type="button"
            onClick={() => setUserRole("Policy Admin")}
            className="px-4 py-2 text-sm font-medium rounded bg-[#0F1E36] text-[#FFFFFF] hover:bg-[#0D7A6F] cursor-pointer"
          >
            Switch to Policy Admin Role
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F1E36] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Create / Edit Policy Form */}
        <div className="bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-6">
          <div className="flex items-center justify-between border-b border-[#DCE1E8] pb-4 mb-5">
            <div>
              <p className="tabular-num text-xs uppercase tracking-wider text-[#0D7A6F] font-medium">
                Policy Admin Dashboard
              </p>
              <h1 className="text-xl font-semibold text-[#0F1E36] mt-0.5">
                {editingVersionId ? `Edit Policy Draft (${editingVersionId})` : "Create New Policy Draft"}
              </h1>
            </div>
            {editingVersionId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs px-3 py-1.5 rounded border border-[#DCE1E8] hover:bg-[#F7F8FA] cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSavePolicy} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Policy Name *</label>
              <input
                type="text"
                required
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                placeholder="e.g. RoSCTL Cotton T-Shirt Rate"
                className="w-full px-3 py-2 text-sm border border-[#DCE1E8] rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Scheme *</label>
              <select
                value={scheme}
                onChange={(e) => setScheme(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCE1E8] rounded"
              >
                <option value="RoSCTL">RoSCTL</option>
                <option value="RoDTEP">RoDTEP</option>
                <option value="AIR Drawback">AIR Drawback</option>
                <option value="Special Advance Authorisation">Special Advance Authorisation</option>
                <option value="APEDA / Phytosanitary Compliance">APEDA / Phytosanitary Compliance</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Scheme Code *</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">HS Prefix (4-8 digits) *</label>
                <input
                  type="text"
                  required
                  pattern="\d{4,8}"
                  value={hsPrefix}
                  onChange={(e) => setHsPrefix(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Rate (%) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={ratePct}
                  onChange={(e) => setRatePct(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cap (₹/unit)</label>
                <input
                  type="number"
                  step="0.01"
                  value={capInrPerUnit}
                  onChange={(e) => setCapInrPerUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Effective Start Date *</label>
              <input
                type="date"
                required
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Effective End Date</label>
              <input
                type="date"
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Notification Ref *</label>
              <input
                type="text"
                required
                value={notificationNo}
                onChange={(e) => setNotificationNo(e.target.value)}
                placeholder="DGFT Notification No. 99/2026"
                className="w-full px-3 py-2 text-sm border border-[#DCE1E8] rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Notification Date</label>
              <input
                type="date"
                value={notificationDate}
                onChange={(e) => setNotificationDate(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-num border border-[#DCE1E8] rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Official Source URL *</label>
              <input
                type="url"
                required
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCE1E8] rounded"
              />
            </div>

            <div className="md:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded bg-[#0F1E36] text-[#FFFFFF] hover:bg-[#0D7A6F] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {submitting ? "Saving..." : editingVersionId ? "Save New Draft Version" : "Create Draft Policy"}
              </button>
            </div>
          </form>

          {feedback && (
            <div
              className={`mt-4 p-3 rounded border text-xs flex items-center gap-2 ${
                feedback.type === "success"
                  ? "bg-[#0D7A6F]/10 border-[#0D7A6F]/30 text-[#0D7A6F]"
                  : "bg-[#DC2626]/10 border-[#DC2626]/30 text-[#DC2626]"
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback.message}</span>
            </div>
          )}
        </div>

        {/* Searchable & Filterable Policy Table */}
        <div className="bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0D7A6F]" />
              <h2 className="text-sm font-semibold">Active &amp; Draft Policy Repository ({filteredPolicies.length})</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#0F1E36]/50" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search HS, name, ref..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-[#DCE1E8] rounded"
                />
              </div>
              <select
                value={schemeFilter}
                onChange={(e) => setSchemeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#DCE1E8] rounded"
              >
                <option value="">All Schemes</option>
                <option value="RoSCTL">RoSCTL</option>
                <option value="RoDTEP">RoDTEP</option>
                <option value="AIR Drawback">AIR Drawback</option>
                <option value="Special Advance Authorisation">Special Advance Authorisation</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#DCE1E8] rounded"
              >
                <option value="">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="verified">Verified</option>
                <option value="published">Published</option>
                <option value="superseded">Superseded</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-[#0F1E36]/60">Loading policies...</p>
          ) : filteredPolicies.length === 0 ? (
            <p className="text-xs text-[#0F1E36]/60">No policies match the current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE1E8] text-[#0F1E36]/70">
                    <th className="py-2 pr-3">Policy</th>
                    <th className="py-2 pr-3">Scheme / Code</th>
                    <th className="py-2 pr-3">HS</th>
                    <th className="py-2 pr-3">Rate / Cap</th>
                    <th className="py-2 pr-3">Effective</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPolicies.map((p) => (
                    <tr key={p.version_id} className="border-b border-[#DCE1E8]/60">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{p.policy_name}</div>
                        <div className="text-[11px] text-[#0F1E36]/60 tabular-num">
                          v{p.version_number} · {p.notification_no}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {p.scheme} <span className="tabular-num text-[#0F1E36]/60">({p.code})</span>
                      </td>
                      <td className="py-2.5 pr-3 tabular-num">{p.hs_prefix}</td>
                      <td className="py-2.5 pr-3 tabular-num">
                        {p.rate_pct}%
                        {p.cap_inr_per_unit !== null ? ` / ₹${p.cap_inr_per_unit}` : ""}
                      </td>
                      <td className="py-2.5 pr-3 tabular-num">
                        {p.valid_from} {p.valid_to ? `→ ${p.valid_to}` : "→ ∞"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="px-2 py-0.5 rounded bg-[#F7F8FA] border border-[#DCE1E8] text-[11px] font-medium">
                          {p.status} ({p.verification_status})
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          title={p.status === "published" ? "Create new draft version" : "Edit draft"}
                          className="p-1.5 rounded border border-[#DCE1E8] hover:bg-[#F7F8FA] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {p.verification_status !== "verified" && (
                          <button
                            type="button"
                            onClick={() => handleVerify(p.version_id)}
                            title="Verify Source"
                            className="p-1.5 rounded border border-[#DCE1E8] text-[#0D7A6F] hover:bg-[#0D7A6F]/10 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {p.verification_status === "verified" && p.status !== "published" && (
                          <button
                            type="button"
                            onClick={() => handlePublish(p.version_id)}
                            title="Publish Policy"
                            className="p-1.5 rounded border border-[#0D7A6F] bg-[#0D7A6F] text-[#FFFFFF] hover:opacity-90 cursor-pointer"
                          >
                            <UploadCloud className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleViewHistory(p.policy_id)}
                          title="Version History"
                          className="p-1.5 rounded border border-[#DCE1E8] hover:bg-[#F7F8FA] cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedPolicy(p)}
                          title="View Details"
                          className="p-1.5 rounded border border-[#DCE1E8] hover:bg-[#F7F8FA] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Policy Details & Version History */}
        {selectedPolicy && (
          <div className="bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-5 text-xs space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-sm">Policy Details: {selectedPolicy.policy_name}</h3>
              <button onClick={() => setSelectedPolicy(null)} className="underline cursor-pointer">Close</button>
            </div>
            <p><strong>Version ID:</strong> {selectedPolicy.version_id} (v{selectedPolicy.version_number})</p>
            <p><strong>Created By:</strong> {selectedPolicy.created_by} at {selectedPolicy.created_at}</p>
            <p><strong>Verified By:</strong> {selectedPolicy.verified_by || "Pending"} {selectedPolicy.verified_at ? `at ${selectedPolicy.verified_at}` : ""}</p>
            <p><strong>Published By:</strong> {selectedPolicy.published_by || "Not published"} {selectedPolicy.published_at ? `at ${selectedPolicy.published_at}` : ""}</p>
            <p><strong>Source:</strong> <a href={selectedPolicy.source_url} target="_blank" rel="noreferrer" className="text-[#0D7A6F] underline">{selectedPolicy.source_url}</a></p>
          </div>
        )}

        {historyVersions && (
          <div className="bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-5 text-xs space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-sm">Version History ({historyVersions.length} versions)</h3>
              <button onClick={() => setHistoryVersions(null)} className="underline cursor-pointer">Close</button>
            </div>
            {historyVersions.map((v) => (
              <div key={v.version_id} className="border-t border-[#DCE1E8]/60 pt-2 flex justify-between">
                <span>v{v.version_number} · {v.version_id} · {v.rate_pct}% ({v.status})</span>
                <span className="tabular-num text-[#0F1E36]/60">{v.created_at}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
