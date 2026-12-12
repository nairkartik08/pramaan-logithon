"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Award,
  BellRing,
  Calculator,
  FileCheck2,
  FileUp,
  GitBranch,
  LayoutDashboard,
  Menu,
  Package,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { cn, formatInr } from "@/lib/utils";
import type { UserRole } from "@/types/pramaan";

interface NavItem {
  href: string;
  label: string;
  step?: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresHs?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Cockpit Overview",
    icon: LayoutDashboard,
  },
  {
    href: "/intake",
    label: "Smart Intake",
    step: "01",
    icon: FileUp,
  },
  {
    href: "/hs-intelligence",
    label: "HS Intelligence",
    step: "02",
    icon: ScanSearch,
  },
  {
    href: "/tradegraph",
    label: "TradeGraph & MarketRoute",
    step: "03",
    icon: GitBranch,
    requiresHs: true,
  },
  {
    href: "/benefitiq",
    label: "BenefitIQ Simulator",
    step: "04",
    icon: Calculator,
    requiresHs: true,
  },
  {
    href: "/document-dna",
    label: "Document DNA & Risk",
    step: "05",
    icon: FileCheck2,
  },
  {
    href: "/rulepulse",
    label: "RulePulse",
    step: "06",
    icon: BellRing,
  },
  {
    href: "/passport",
    label: "Readiness Passport",
    step: "07",
    icon: Award,
    requiresHs: true,
  },
];

const ROLES: UserRole[] = [
  "MSME Exporter",
  "CHA / Freight Forwarder",
  "Compliance Reviewer",
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const {
    activeShipment,
    recentShipments,
    userRole,
    setUserRole,
    selectShipmentById,
    backendHealth,
    refreshHealth,
  } = useShipmentContext();

  const healthBadgeVariant =
    backendHealth === "online"
      ? "emerald"
      : backendHealth === "offline"
      ? "red"
      : "amber";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link
          href="/"
          className="flex items-center gap-2.5"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">
              PRAMAAN
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              Every export, proven.
            </div>
          </div>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Compliance Workspaces
        </div>
        <nav className="space-y-1" aria-label="PRAMAAN workspaces">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  "group flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive
                        ? "text-emerald-400"
                        : "text-slate-400 group-hover:text-slate-700"
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.step && (
                  <span
                    className={cn(
                      "ml-2 font-mono text-[10px] font-semibold",
                      isActive ? "text-slate-300" : "text-slate-400"
                    )}
                  >
                    {item.step}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border p-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="text-xs font-semibold text-amber-900">
                Decision support only
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
                Confirm HS codes, scheme eligibility, and filings with a
                licensed CHA before ICEGATE submission.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden w-68 shrink-0 border-r border-border lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-border shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Enterprise Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-white/95 backdrop-blur-xs">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </Button>

              {/* Active Shipment Twin Context Strip */}
              {activeShipment ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-slate-50 px-3 py-1.5">
                  <Package className="h-4 w-4 text-slate-500" />
                  {recentShipments.length > 1 ? (
                    <select
                      aria-label="Switch active shipment"
                      value={activeShipment.shipment_id}
                      onChange={(e) => selectShipmentById(e.target.value)}
                      className="bg-transparent font-mono text-xs font-semibold text-slate-900 focus:outline-none"
                    >
                      {recentShipments.map((shp) => (
                        <option key={shp.shipment_id} value={shp.shipment_id}>
                          {shp.shipment_id} — {shp.destination_country}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {activeShipment.shipment_id}
                    </span>
                  )}

                  <Separator orientation="vertical" className="h-4" />

                  <span className="text-xs font-medium text-slate-600">
                    {activeShipment.destination_country} ·{" "}
                    {formatInr(activeShipment.fob_value_inr)}
                  </span>

                  {activeShipment.hs_confirmed && activeShipment.confirmed_hs8 ? (
                    <Badge variant="emerald" className="font-mono">
                      HS {activeShipment.confirmed_hs8}
                    </Badge>
                  ) : (
                    <Badge variant="amber">HS Pending Gate</Badge>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                  <Package className="h-3.5 w-3.5" />
                  <span>No active Shipment Twin — start in Smart Intake</span>
                </div>
              )}
            </div>

            {/* Role Switcher & Backend Health */}
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1">
                <span className="text-[11px] font-medium text-slate-500">
                  Role:
                </span>
                <select
                  aria-label="Select active persona role"
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as UserRole)}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1">
                <Badge variant={healthBadgeVariant}>
                  <Activity className="h-3 w-3" />
                  <span>
                    API{" "}
                    {backendHealth === "online"
                      ? "Connected"
                      : backendHealth === "offline"
                      ? "Offline"
                      : "Checking"}
                  </span>
                </Badge>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => void refreshHealth()}
                  title="Check FastAPI backend health"
                  aria-label="Check FastAPI backend health"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
                </Button>
              </div>
            </div>
          </div>
        </header>

        {/* Workspace Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
