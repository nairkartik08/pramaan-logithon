"use client";

import React, { useEffect, useState } from "react";
import { Bell, CheckCheck, ExternalLink, MailOpen } from "lucide-react";
import { useShipmentContext } from "@/hooks/use-shipment-context";

interface ExporterNotification {
  id: string;
  exporter_id: string;
  shipment_id: string;
  policy_id: string;
  old_version_id: string | null;
  new_version_id: string;
  hs_code: string;
  scheme: string;
  title: string;
  message: string;
  effective_date: string;
  source_reference: string;
  potential_impact_inr: number;
  is_read: number;
  created_at: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000";

export default function NotificationsPage() {
  const { activeShipment } = useShipmentContext();
  const exporterId = activeShipment?.exporter_name || "Demo Exporter Pvt Ltd";

  const [notifications, setNotifications] = useState<ExporterNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadNotifications() {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(
        `${API_BASE}/api/exporter/notifications?unread_only=${unreadOnly}`,
        {
          headers: { "X-Exporter-Id": exporterId },
        }
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unread_count ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, [exporterId, unreadOnly]);

  async function markRead(id: string) {
    await fetch(`${API_BASE}/api/exporter/notifications/${id}/read`, {
      method: "POST",
      headers: { "X-Exporter-Id": exporterId },
    });
    await loadNotifications();
  }

  async function markAllRead() {
    await fetch(`${API_BASE}/api/exporter/notifications/read-all`, {
      method: "POST",
      headers: { "X-Exporter-Id": exporterId },
    });
    await loadNotifications();
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F1E36] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-[#FFFFFF] border border-[#DCE1E8] rounded-md p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE1E8] pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded bg-[#0F1E36] text-[#FFFFFF] flex items-center justify-center">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-lg font-semibold">Exporter Policy Notifications</h1>
                <p className="text-xs text-[#0F1E36]/65">
                  Account: <strong>{exporterId}</strong> ·{" "}
                  <span className="tabular-num font-medium text-[#0D7A6F]">
                    {unreadCount} unread
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                Unread only
              </label>
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#DCE1E8] hover:bg-[#F7F8FA] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#0D7A6F]" />
                Mark all read
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#DC2626] mb-3">{error}</p>
          )}

          {loading ? (
            <p className="text-xs text-[#0F1E36]/60">Loading notifications...</p>
          ) : notifications.length === 0 ? (
            <p className="text-xs text-[#0F1E36]/60">
              No policy impact notifications for {exporterId} yet.
            </p>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded border ${
                    n.is_read
                      ? "bg-[#FFFFFF] border-[#DCE1E8]"
                      : "bg-[#0D7A6F]/5 border-[#0D7A6F]/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{n.title}</span>
                        {!n.is_read && (
                          <span className="px-2 py-0.5 rounded bg-[#0D7A6F] text-[#FFFFFF] text-[10px] font-medium">
                            UNREAD
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#0F1E36]/80">{n.message}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#0F1E36]/65 tabular-num pt-1">
                        <span>Shipment: {n.shipment_id}</span>
                        <span>HS: {n.hs_code}</span>
                        <span>Scheme: {n.scheme}</span>
                        <span>Effective: {n.effective_date}</span>
                        <span>
                          Impact:{" "}
                          <strong
                            className={
                              n.potential_impact_inr >= 0
                                ? "text-[#0D7A6F]"
                                : "text-[#DC2626]"
                            }
                          >
                            {n.potential_impact_inr >= 0 ? "+" : ""}₹
                            {n.potential_impact_inr.toLocaleString("en-IN")}
                          </strong>
                        </span>
                        <span>Ref: {n.source_reference}</span>
                      </div>
                    </div>

                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#DCE1E8] bg-[#FFFFFF] hover:bg-[#F7F8FA] shrink-0 cursor-pointer"
                      >
                        <MailOpen className="w-3.5 h-3.5" />
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
