"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Award,
  BellRing,
  Calculator,
  ChevronRight,
  FileCheck2,
  FileUp,
  GitBranch,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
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
  shortLabel: string;
  step?: string;
  group: "Control" | "Intake & Gate" | "Specialist Engines" | "Monitor & Export";
  icon: React.ComponentType<{ className?: string }>;
  requiresHs?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/cockpit",
    label: "Cockpit Overview",
    shortLabel: "Cockpit",
    group: "Control",
    icon: LayoutDashboard,
  },
  {
    href: "/intake",
    label: "Smart Intake",
    shortLabel: "Intake",
    step: "01",
    group: "Intake & Gate",
    icon: FileUp,
  },
  {
    href: "/hs-intelligence",
    label: "HS Intelligence",
    shortLabel: "HS Gate",
    step: "02",
    group: "Intake & Gate",
    icon: ScanSearch,
  },
  {
    href: "/tradegraph",
    label: "TradeGraph & MarketRoute",
    shortLabel: "TradeGraph",
    step: "03",
    group: "Specialist Engines",
    icon: GitBranch,
    requiresHs: true,
  },
  {
    href: "/benefitiq",
    label: "BenefitIQ Simulator",
    shortLabel: "BenefitIQ",
    step: "04",
    group: "Specialist Engines",
    icon: Calculator,
    requiresHs: true,
  },
  {
    href: "/document-dna",
    label: "Document DNA & Risk",
    shortLabel: "Doc DNA",
    step: "05",
    group: "Specialist Engines",
    icon: FileCheck2,
  },
  {
    href: "/rulepulse",
    label: "RulePulse",
    shortLabel: "RulePulse",
    step: "06",
    group: "Monitor & Export",
    icon: BellRing,
  },
  {
    href: "/passport",
    label: "Readiness Passport",
    shortLabel: "Passport",
    step: "07",
    group: "Monitor & Export",
    icon: Award,
    requiresHs: true,
  },
];

const NAV_GROUPS: Array<NavItem["group"]> = [
  "Control",
  "Intake & Gate",
  "Specialist Engines",
  "Monitor & Export",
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

  // Preserve the approved full-bleed 3D Maritime Ledger landing page at `/`
  if (pathname === "/") {
    return <>{children}</>;
  }

  const currentRoute =
    NAV_ITEMS.find((item) => pathname.startsWith(item.href)) ?? NAV_ITEMS[0];

  const healthBadgeVariant =
    backendHealth === "online"
      ? "emerald"
      : backendHealth === "offline"
      ? "red"
      : "amber";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#020408] text-slate-100">
      {/* Sidebar Brand Header */}
      <div className="flex h-[72px] items-center justify-between border-b border-slate-800/80 px-5">
        <Link
          href="/"
          className="group flex items-center gap-3"
          onClick={() => setMobileNavOpen(false)}
        >
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 bg-gradient-to-br from-[#60A5FA] to-[#FF6B1A] shadow-[0_0_16px_rgba(24,100,255,0.85)] transition-transform group-hover:scale-110"
          />
          <div>
            <div className="font-[family-name:var(--font-display)] text-base font-bold tracking-[0.1em] text-white uppercase">
              PRAMAAN
            </div>
            <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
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

      {/* Grouped Navigation */}
      <div className="flex-1 space-y-5 overflow-y-auto px-3.5 py-5">
        <Link
          href="/"
          onClick={() => setMobileNavOpen(false)}
          className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-[#060B16] px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-slate-300 transition-colors hover:border-[#60A5FA]/50 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <ArrowLeft className="h-3.5 w-3.5 text-[#FF6B1A]" />
            <span>3D Ledger Home</span>
          </span>
          <span className="text-[10px] text-slate-500">/</span>
        </Link>

        <nav className="space-y-5" aria-label="PRAMAAN workspaces">
          {NAV_GROUPS.map((group) => {
            const items = NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group} className="space-y-1.5">
                <div className="px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                  {group}
                </div>
                <div className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname.startsWith(item.href);
                    const isGated =
                      item.requiresHs && !activeShipment?.hs_confirmed;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setMobileNavOpen(false)}
                        className={cn(
                          "group relative flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                          isActive
                            ? "border border-[#1864FF]/55 bg-gradient-to-r from-[#1864FF]/22 via-[#1864FF]/10 to-transparent text-white shadow-[0_0_24px_rgba(24,100,255,0.18)]"
                            : "border border-transparent text-slate-400 hover:border-slate-800/80 hover:bg-[#060B16] hover:text-slate-100"
                        )}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#FF6B1A] shadow-[0_0_10px_#FF6B1A]"
                          />
                        )}
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors",
                              isActive
                                ? "text-[#FF6B1A]"
                                : "text-slate-500 group-hover:text-[#60A5FA]"
                            )}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="ml-2 flex items-center gap-1.5">
                          {isGated && (
                            <Lock
                              className="h-3 w-3 text-amber-400/80"
                              aria-label="Requires HS confirmation"
                            />
                          )}
                          {item.step && (
                            <span
                              className={cn(
                                "font-mono text-[11px] font-semibold",
                                isActive ? "text-[#60A5FA]" : "text-slate-600"
                              )}
                            >
                              {item.step}
                            </span>
                          )}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

      {/* CHA Decision-Support Disclosure */}
      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3.5">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="text-xs font-semibold text-amber-200">
                Decision support only
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-200/75">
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
    <div className="flex min-h-screen bg-[#020408] text-slate-100">
      {/* Desktop Fixed Obsidian Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-slate-800/80 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-800/80 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column with subtle atmospheric blue radiance */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-[radial-gradient(65%_35%_at_78%_0%,rgba(24,100,255,0.14),transparent_70%)]">
        {/* Dual-Tier Sticky Enterprise Navbar */}
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#020408]/88 backdrop-blur-xl">
          {/* Tier 1: Active Route Breadcrumb + Shipment Twin Context + Role & Health */}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </Button>

              {/* Active Page Breadcrumb */}
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  className="font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.12em] text-slate-400 uppercase hover:text-white lg:hidden"
                >
                  PRAMAAN
                </Link>
                <span className="text-slate-600 lg:hidden">/</span>
                <div className="flex items-center gap-2 rounded-full border border-[#1864FF]/35 bg-[#1864FF]/12 px-3 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF6B1A] shadow-[0_0_8px_#FF6B1A]" />
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-blue-300">
                    {currentRoute.step ? `Step ${currentRoute.step}` : "Control"}
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-500" />
                  <span className="text-xs font-semibold text-white">
                    {currentRoute.label}
                  </span>
                </div>
              </div>

              {/* Active Shipment Twin Strip */}
              {activeShipment ? (
                <div className="flex flex-wrap items-center gap-2 rounded-full border border-slate-700/75 bg-[#060B16] px-3 py-1">
                  <Package className="h-3.5 w-3.5 text-[#60A5FA]" />
                  {recentShipments.length > 1 ? (
                    <select
                      aria-label="Switch active shipment"
                      value={activeShipment.shipment_id}
                      onChange={(e) => selectShipmentById(e.target.value)}
                      className="bg-transparent font-mono text-xs font-semibold text-white focus:outline-none"
                    >
                      {recentShipments.map((shp) => (
                        <option
                          key={shp.shipment_id}
                          value={shp.shipment_id}
                          className="bg-[#060B16] text-slate-100"
                        >
                          {shp.shipment_id} — {shp.destination_country}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono text-xs font-semibold text-white">
                      {activeShipment.shipment_id}
                    </span>
                  )}

                  <Separator orientation="vertical" className="h-3.5 bg-slate-700" />

                  <span className="hidden font-mono text-xs text-slate-300 sm:inline">
                    IN → {activeShipment.destination_country} ·{" "}
                    {formatInr(activeShipment.fob_value_inr)}
                  </span>

                  {activeShipment.hs_confirmed && activeShipment.confirmed_hs8 ? (
                    <Badge variant="emerald" className="font-mono text-[11px]">
                      HS {activeShipment.confirmed_hs8}
                    </Badge>
                  ) : (
                    <Badge variant="amber" className="text-[11px]">
                      HS Pending
                    </Badge>
                  )}
                </div>
              ) : (
                <div className="hidden items-center gap-2 rounded-full border border-dashed border-slate-700/80 bg-[#060B16]/70 px-3 py-1 text-xs text-slate-400 xl:flex">
                  <Package className="h-3.5 w-3.5 text-slate-500" />
                  <span>No active Shipment Twin</span>
                </div>
              )}
            </div>

            {/* Role Switcher & Live API Health */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#060B16] px-3 py-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Role
                </span>
                <select
                  aria-label="Select active persona role"
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as UserRole)}
                  className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
                >
                  {ROLES.map((role) => (
                    <option
                      key={role}
                      value={role}
                      className="bg-[#060B16] text-slate-100"
                    >
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1">
                <Badge variant={healthBadgeVariant} className="font-mono">
                  <Activity className="h-3 w-3" />
                  <span className="hidden sm:inline">API</span>
                  <span>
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
                  className="h-8 w-8"
                  onClick={() => void refreshHealth()}
                  title="Check FastAPI backend health"
                  aria-label="Check FastAPI backend health"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-slate-400" />
                </Button>
              </div>
            </div>
          </div>

          {/* Tier 2: Horizontal Quick Module Switcher (All Existing Internal Routes) */}
          <nav
            aria-label="Quick module switcher"
            className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800/70 bg-[#040710]/90 px-4 py-2 sm:px-6"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = pathname.startsWith(item.href);
              const isGated = item.requiresHs && !activeShipment?.hs_confirmed;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition-all",
                    isActive
                      ? "border-white bg-white font-semibold text-[#020408] shadow-[0_0_16px_rgba(255,255,255,0.16)]"
                      : "border-slate-800/90 bg-[#060B16]/80 text-slate-400 hover:border-[#60A5FA]/60 hover:text-white"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#FF6B1A]"
                    />
                  )}
                  {item.step && (
                    <span
                      className={cn(
                        "text-[10px]",
                        isActive ? "text-[#1864FF]" : "text-slate-500"
                      )}
                    >
                      {item.step}
                    </span>
                  )}
                  <span>{item.shortLabel}</span>
                  {isGated && !isActive && (
                    <Lock className="h-2.5 w-2.5 text-amber-400/75" />
                  )}
                </Link>
              );
            })}
          </nav>
        </header>

        {/* Workspace Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
