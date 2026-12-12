"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  step?: string;
  stageKey?: string;
  group: "Control" | "Intake & Gate" | "Specialist Engines" | "Monitor & Export";
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/cockpit",
    label: "Cockpit",
    shortLabel: "Cockpit",
    group: "Control",
    icon: LayoutDashboard,
  },
  {
    href: "/intake",
    label: "Shipment Intake",
    shortLabel: "Intake",
    step: "01",
    stageKey: "intake",
    group: "Intake & Gate",
    icon: FileUp,
  },
  {
    href: "/document-dna",
    label: "Document Check",
    shortLabel: "Documents",
    step: "02",
    stageKey: "document_dna",
    group: "Intake & Gate",
    icon: FileCheck2,
  },
  {
    href: "/hs-intelligence",
    label: "HS Code Gate",
    shortLabel: "HS Code",
    step: "03",
    stageKey: "hs_intelligence",
    group: "Intake & Gate",
    icon: ScanSearch,
  },
  {
    href: "/tradegraph",
    label: "Rules & Markets",
    shortLabel: "Rules",
    step: "04",
    stageKey: "tradegraph",
    group: "Specialist Engines",
    icon: GitBranch,
  },
  {
    href: "/benefitiq",
    label: "Incentive Calculator",
    shortLabel: "Incentives",
    step: "05",
    stageKey: "benefitiq",
    group: "Specialist Engines",
    icon: Calculator,
  },
  {
    href: "/rulepulse",
    label: "Policy Updates",
    shortLabel: "Updates",
    step: "06",
    stageKey: "rulepulse",
    group: "Monitor & Export",
    icon: BellRing,
  },
  {
    href: "/passport",
    label: "Approval & Export",
    shortLabel: "Export",
    step: "07",
    stageKey: "passport",
    group: "Monitor & Export",
    icon: Award,
  },
  {
    href: "/admin-policy",
    label: "Admin Policy",
    shortLabel: "Admin",
    step: "08",
    group: "Monitor & Export",
    icon: BellRing,
  },
  {
    href: "/notifications",
    label: "Notifications",
    shortLabel: "Alerts",
    step: "09",
    group: "Monitor & Export",
    icon: BellRing,
  },
];

const NAV_GROUPS: Array<NavItem["group"]> = [
  "Control",
  "Intake & Gate",
  "Specialist Engines",
  "Monitor & Export",
];

const GROUP_LABELS: Record<NavItem["group"], string> = {
  Control: "Overview",
  "Intake & Gate": "1. Intake, Docs & HS Gate",
  "Specialist Engines": "2. Rules & Incentives",
  "Monitor & Export": "3. Updates & Export",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const {
    activeShipment,
    recentShipments,
    workflowGate,
    authUser,
    authLoading,
    logout,
    selectShipmentById,
    backendHealth,
    refreshHealth,
  } = useShipmentContext();

  useEffect(() => {
    if (
      pathname !== "/login" &&
      pathname !== "/" &&
      !authLoading &&
      !authUser
    ) {
      router.replace("/login");
    }
  }, [pathname, authLoading, authUser, router]);

  if (pathname === "/login") {
    return <>{children}</>;
  }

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
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link
          href="/"
          className="group flex items-center gap-3"
          onClick={() => setMobileNavOpen(false)}
        >
          <span
            aria-hidden="true"
            className="h-3 w-3 shrink-0 rounded-xs bg-[#FF6B1A]"
          />
          <div>
            <div className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#F8FAFC] uppercase">
              PRAMAAN
            </div>
            <div className="font-mono text-xs text-slate-400">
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
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <Link
          href="/"
          onClick={() => setMobileNavOpen(false)}
          className="flex items-center justify-between rounded-lg border border-border bg-[#050912] px-3 py-2 font-mono text-xs text-slate-300 transition-[color,background-color,border-color] duration-150 hover:border-slate-600 hover:bg-[#091020] hover:text-white"
        >
          <span className="flex items-center gap-2">
            <ArrowLeft className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <span>Back to Home</span>
          </span>
        </Link>

        <nav className="space-y-6" aria-label="PRAMAAN workspaces">
          {NAV_GROUPS.map((group) => {
            const items = NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group} className="space-y-1">
                <div className="px-3 pb-1 text-xs font-medium text-slate-500">
                  {GROUP_LABELS[group]}
                </div>
                <div className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname.startsWith(item.href);
                    const stageInfo =
                      item.stageKey && workflowGate?.stages
                        ? workflowGate.stages[item.stageKey]
                        : undefined;
                    const isGated = Boolean(
                      activeShipment &&
                        item.stageKey &&
                        item.stageKey !== "intake" &&
                        item.stageKey !== "rulepulse" &&
                        (stageInfo
                          ? !stageInfo.unlocked
                          : item.stageKey === "document_dna"
                          ? (activeShipment.source_documents ?? []).filter((d) => d.is_active !== false).length < 8
                          : item.stageKey === "hs_intelligence"
                          ? !activeShipment.doc_dna_passed
                          : !activeShipment.hs_confirmed || !activeShipment.doc_dna_passed)
                    );
                    const lockReason =
                      stageInfo?.blocking_reasons?.[0] ??
                      (item.stageKey === "document_dna"
                        ? "Complete Shipment Intake and upload all 8 mandatory documents first"
                        : item.stageKey === "hs_intelligence"
                        ? "Pass Document Check first"
                        : "Requires Document Check and HS confirmation");
                    const href =
                      item.href === "/cockpit" && !authUser
                        ? "/login"
                        : item.href;

                    return (
                      <Link
                        key={item.href}
                        href={href}
                        title={isGated ? lockReason : undefined}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setMobileNavOpen(false)}
                        className={cn(
                          "group relative flex h-9 items-center justify-between rounded-lg border px-3 text-sm font-medium transition-[color,background-color,border-color] duration-150",
                          isActive
                            ? "border-border bg-[#091020] text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                            : isGated
                            ? "border-transparent text-slate-500 hover:bg-[#050912] hover:text-slate-300"
                            : "border-transparent text-slate-400 hover:bg-[#050912] hover:text-slate-100"
                        )}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-[#FF6B1A]"
                          />
                        )}
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors duration-150",
                              isActive
                                ? "text-[#F8FAFC]"
                                : "text-slate-500 group-hover:text-slate-300"
                            )}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="ml-2 flex items-center gap-1.5">
                          {isGated && (
                            <Lock
                              strokeWidth={1.5}
                              className="h-3.5 w-3.5 text-amber-400/80"
                              aria-label={lockReason}
                            />
                          )}
                          {item.step && (
                            <span
                              className={cn(
                                "font-mono text-xs tabular-nums",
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
      <div className="border-t border-border p-4">
        <div className="rounded-lg border border-border bg-[#050912] p-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert strokeWidth={1.5} className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="text-xs font-medium text-slate-200">
                Decision support only
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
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
      <aside className="hidden w-64 shrink-0 border-r border-border lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/80"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] border-r border-border">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-[#020408]">
        {/* Dual-Tier Sticky Enterprise Navbar */}
        <header className="sticky top-0 z-30 border-b border-border bg-[#020408]/95 backdrop-blur-md">
          {/* Tier 1: Active Route Breadcrumb + Shipment Twin Context + Role & Health */}
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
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
              <div className="relative flex items-center gap-2">
                <Link
                  href="/"
                  className="font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.08em] text-slate-400 uppercase hover:text-white lg:hidden"
                >
                  PRAMAAN
                </Link>
                <span className="text-slate-600 lg:hidden">/</span>
                <div className="flex items-center gap-2 rounded-lg border border-border bg-[#050912] px-3 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF6B1A]" />
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {currentRoute.step ? `Step ${currentRoute.step}` : "Overview"}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
                  <span className="text-xs font-medium text-[#F8FAFC]">
                    {currentRoute.label}
                  </span>
                </div>
              </div>

              {/* Active Shipment Strip */}
              {activeShipment ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-[#050912] px-3 py-1">
                  <Package className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
                  {recentShipments.length > 1 ? (
                    <select
                      aria-label="Switch active shipment"
                      value={activeShipment.shipment_id}
                      onChange={(e) => selectShipmentById(e.target.value)}
                      className="bg-transparent font-mono text-xs font-medium text-[#F8FAFC] focus:outline-none"
                    >
                      {recentShipments.map((shp) => (
                        <option
                          key={shp.shipment_id}
                          value={shp.shipment_id}
                          className="bg-[#050912] text-slate-100"
                        >
                          {shp.shipment_id} — {shp.destination_country}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono text-xs font-medium text-[#F8FAFC]">
                      {activeShipment.shipment_id}
                    </span>
                  )}

                  <Separator orientation="vertical" className="h-3.5 bg-slate-800" />

                  <span className="hidden font-mono text-xs text-slate-400 tabular-nums sm:inline">
                    IN → {activeShipment.destination_country} ·{" "}
                    {formatInr(activeShipment.fob_value_inr)}
                  </span>

                  {activeShipment.hs_confirmed && activeShipment.confirmed_hs8 ? (
                    <Badge variant="emerald" className="font-mono">
                      HS {activeShipment.confirmed_hs8}
                    </Badge>
                  ) : (
                    <Badge variant="amber">
                      HS Pending
                    </Badge>
                  )}
                </div>
              ) : (
                <div className="hidden items-center gap-2 rounded-lg border border-dashed border-border bg-[#050912] px-3 py-1 text-xs text-slate-400 xl:flex">
                  <Package className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.5} />
                  <span>No active shipment</span>
                </div>
              )}
            </div>

            {/* Role Switcher & Live Connection Status */}
            <div className="flex items-center gap-2">
              {authUser ? (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-[#050912] px-3 py-1">
                  <span className="font-mono text-xs text-slate-400">
                    {authUser.username}
                  </span>
                  <Badge variant={authUser.role === "Compliance Reviewer" ? "emerald" : "outline"} className="font-mono">
                    {authUser.role}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      router.replace("/login");
                    }}
                    className="text-xs text-slate-400 hover:text-slate-100"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link href="/login">
                    <Lock className="h-3.5 w-3.5" />
                    Sign in
                  </Link>
                </Button>
              )}

              <div className="flex items-center gap-1">
                <Badge variant={healthBadgeVariant} className="font-mono">
                  <Activity className="h-3 w-3" strokeWidth={1.5} />
                  <span>
                    {backendHealth === "online"
                      ? "Live Sync"
                      : backendHealth === "offline"
                      ? "Local Mode"
                      : "Checking"}
                  </span>
                </Badge>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => void refreshHealth()}
                  title="Check live server connection"
                  aria-label="Check live server connection"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.5} />
                </Button>
              </div>
            </div>
          </div>
        </header>

        {/* Workspace Main Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
