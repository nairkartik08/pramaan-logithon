"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BellRing,
  Calculator,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FileUp,
  GitBranch,
  LayoutDashboard,
  Lock,
  Menu,
  Package,
  ScanSearch,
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
  requiresHs?: boolean;
  adminOnly?: boolean;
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
    href: "/repository",
    label: "Repository",
    shortLabel: "Repo",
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
  {
    href: "/admin-policy",
    label: "Admin Policy",
    shortLabel: "Admin",
    step: "10",
    group: "Monitor & Export",
    icon: BellRing,
    adminOnly: true,
  },
];

const NAV_GROUPS: Array<NavItem["group"]> = [
  "Control",
  "Intake & Gate",
  "Specialist Engines",
  "Monitor & Export",
];

const HIDDEN_NAV_HREFS = new Set([
  "/rulepulse",
  "/repository",
  "/notifications",
  "/admin-policy",
]);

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const {
    activeShipment,
    recentShipments,
    workflowGate,
    authUser,
    authLoading,
    logout,
    selectShipmentById,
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

  const sidebarContent = (collapsed = false) => (
    <div className="flex h-full flex-col bg-white text-slate-800">
      {/* Sidebar Brand Header */}
      <div className={cn("flex h-16 items-center justify-between border-b border-border", collapsed ? "px-3" : "px-5")}>
        <Link
          href="/"
          className={cn("group flex min-w-0 items-center", collapsed ? "justify-center" : "gap-3")}
          onClick={() => setMobileNavOpen(false)}
          aria-label="PRAMAAN home"
        >
          <span
            aria-hidden="true"
            className="h-3 w-3 shrink-0 rounded-xs bg-[#1D4ED8]"
          />
          {!collapsed && <div>
            <div className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#0F2942] uppercase">
              PRAMAAN
            </div>
            <div className="font-mono text-xs text-slate-600">
              Every export, proven.
            </div>
          </div>}
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          onClick={() => setSidebarCollapsed((value) => !value)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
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
          title={collapsed ? "Back to Home" : undefined}
          aria-label="Back to Home"
          className={cn("flex items-center rounded-lg border border-border bg-white py-2 font-mono text-xs text-slate-600 transition-[color,background-color,border-color] duration-150 hover:border-slate-600 hover:bg-blue-50 hover:text-[#0F2942]", collapsed ? "justify-center px-2" : "justify-between px-3")}
        >
          <span className="flex items-center gap-2">
            <ArrowLeft className="h-4 w-4 text-slate-600" strokeWidth={1.5} />
            {!collapsed && <span>Back to Home</span>}
          </span>
        </Link>

        <nav className="space-y-6" aria-label="PRAMAAN workspaces">
          {NAV_GROUPS.map((group) => {
            const items = NAV_ITEMS.filter(
              (item) => item.group === group && !HIDDEN_NAV_HREFS.has(item.href)
            );
            return (
              <div key={group} className="space-y-1">
                {!collapsed && <div className="px-3 pb-1 text-xs font-medium text-slate-600">
                  {GROUP_LABELS[group]}
                </div>}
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
                        title={collapsed ? item.label : isGated ? lockReason : undefined}
                        aria-label={item.label}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => setMobileNavOpen(false)}
                        className={cn(
                          "group relative flex h-9 items-center rounded-lg border text-sm font-medium transition-[color,background-color,border-color] duration-150",
                          collapsed ? "justify-center px-2" : "justify-between px-3",
                          isActive
                            ? "border-border bg-blue-50 text-[#0F2942] shadow-sm"
                            : isGated
                            ? "border-transparent text-slate-600 hover:bg-white hover:text-slate-600"
                            : "border-transparent text-slate-600 hover:bg-white hover:text-slate-800"
                        )}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-[#1D4ED8]"
                          />
                        )}
                        <span className={cn("flex min-w-0 items-center", collapsed ? "justify-center" : "gap-2.5")}>
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors duration-150",
                              isActive
                                ? "text-[#0F2942]"
                                : "text-slate-600 group-hover:text-slate-600"
                            )}
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!collapsed && <span className="ml-2 flex items-center gap-1.5">
                          {isGated && (
                            <Lock
                              strokeWidth={1.5}
                              className="h-3.5 w-3.5 text-amber-800/80"
                              aria-label={lockReason}
                            />
                          )}
                          {item.step && (
                            <span
                              className={cn(
                                "font-mono text-xs tabular-nums",
                                isActive ? "text-[#1D4ED8]" : "text-slate-600"
                              )}
                            >
                              {item.step}
                            </span>
                          )}
                        </span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FA] text-[#1E293B]">
      {/* Desktop Fixed Obsidian Sidebar */}
      <aside className={cn("hidden shrink-0 border-r border-border transition-[width] duration-200 lg:block", sidebarCollapsed ? "w-16" : "w-64")}>
        <div className="sticky top-0 h-screen">{sidebarContent(sidebarCollapsed)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] border-r border-border">
            {sidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-[#F6F8FB]">
        {/* Shipment context and workspace navigation */}
        <header className="sticky top-0 z-30 border-b border-border bg-white">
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
                  className="font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.08em] text-slate-600 uppercase hover:text-[#0F2942] lg:hidden"
                >
                  PRAMAAN
                </Link>
                <span className="text-slate-600 lg:hidden">/</span>
                <div className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1D4ED8]" />
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    {currentRoute.step ? `Step ${currentRoute.step}` : "Overview"}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
                  <span className="text-xs font-medium text-[#0F2942]">
                    {currentRoute.label}
                  </span>
                </div>
              </div>

              {/* Active Shipment Strip */}
              {activeShipment ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-white px-3 py-1">
                  <Package className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
                  {recentShipments.length > 1 ? (
                    <select
                      aria-label="Switch active shipment"
                      value={activeShipment.shipment_id}
                      onChange={(e) => selectShipmentById(e.target.value)}
                      className="bg-transparent font-mono text-xs font-medium text-[#0F2942] focus:outline-none"
                    >
                      {recentShipments.map((shp) => (
                        <option
                          key={shp.shipment_id}
                          value={shp.shipment_id}
                          className="bg-white text-slate-800"
                        >
                          {shp.shipment_id} — {shp.destination_country}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-mono text-xs font-medium text-[#0F2942]">
                      {activeShipment.shipment_id}
                    </span>
                  )}

                  <Separator orientation="vertical" className="h-3.5 bg-slate-100" />

                  <span className="hidden font-mono text-xs text-slate-600 tabular-nums sm:inline">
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
                <div className="hidden items-center gap-2 rounded-lg border border-dashed border-border bg-white px-3 py-1 text-xs text-slate-600 xl:flex">
                  <Package className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.5} />
                  <span>No active shipment</span>
                </div>
              )}
            </div>

            {/* Role Switcher & Live Connection Status */}
            <div className="flex items-center gap-2">
              {authUser ? (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1">
                  <span className="font-mono text-xs text-slate-600">
                    {authUser.username}
                  </span>
                  <Badge variant={authUser.role === "Compliance Reviewer" || authUser.role === "CHA" ? "emerald" : "outline"} className="font-mono">
                    {authUser.role}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      router.replace("/login");
                    }}
                    className="text-xs text-primary underline hover:opacity-80 cursor-pointer"
                  >
                    Switch Role
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      router.replace("/login");
                    }}
                    className="text-xs text-slate-600 hover:text-slate-800"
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

            </div>
          </div>
        </header>

        {/* Workspace Main Viewport */}
        <main className="w-full max-w-full flex-1 px-4 py-6 sm:px-6 lg:px-8 [&>div]:w-full [&>div]:max-w-full">
          {children}
        </main>
      </div>
    </div>
  );
}




