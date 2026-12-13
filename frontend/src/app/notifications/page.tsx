"use client";

import React, { useEffect, useState } from "react";
import { Bell, CheckCheck, ExternalLink, MailOpen } from "lucide-react";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";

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
      const data = await api.listNotifications<ExporterNotification>(
        exporterId,
        unreadOnly
      );
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unread_count ?? 0));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
          ? err.message
          : "Failed to load notifications."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadNotifications();
  }, [exporterId, unreadOnly]);

  async function markRead(id: string) {
    try {
      await api.markNotificationRead(id, exporterId);
      await loadNotifications();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update notification."
      );
    }
  }

  async function markAllRead() {
    try {
      await api.markAllNotificationsRead(exporterId);
      await loadNotifications();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to mark all as read."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-slate-50 text-blue-800">
                <Bell className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <div>
                <h1 className="font-[family-name:var(--font-display)] text-lg font-semibold text-[#111827]">
                  Policy Notifications
                </h1>
                <p className="text-xs text-slate-600">
                  Account: <strong className="text-[#111827]">{exporterId}</strong> ·{" "}
                  <span className="tabular-nums font-medium text-blue-800">
                    {unreadCount} unread
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                  className="accent-[#1864FF]"
                />
                Unread only
              </label>
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-500 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-blue-800" strokeWidth={1.5} />
                Mark all read
              </button>
            </div>
          </div>

          {error && (
            <p className="mb-3 rounded-lg border border-red-500/30 bg-slate-50 px-3 py-2 text-xs text-red-900">
              {error}
            </p>
          )}

          {loading ? (
            <p className="text-xs text-slate-600">Loading notifications...</p>
          ) : notifications.length === 0 ? (
            <p className="text-xs text-slate-600">
              No policy impact notifications for {exporterId} yet.
            </p>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-lg border p-4 ${
                    n.is_read
                      ? "border-border bg-white"
                      : "border-[#1864FF]/40 bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#111827]">{n.title}</span>
                        {!n.is_read && (
                          <span className="rounded-md border border-[#1864FF]/30 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
                            Unread
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">{n.message}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 font-mono text-xs text-slate-600 tabular-nums">
                        <span>Shipment: {n.shipment_id}</span>
                        <span>HS: {n.hs_code}</span>
                        <span>Scheme: {n.scheme}</span>
                        <span>Effective: {n.effective_date}</span>
                        <span>
                          Impact:{" "}
                          <strong
                            className={
                              n.potential_impact_inr >= 0
                                ? "text-teal-800"
                                : "text-red-800"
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
                        onClick={() => void markRead(n.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-slate-500 cursor-pointer"
                      >
                        <MailOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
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
  );
}




