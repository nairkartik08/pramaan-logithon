"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/utils";

export interface CalculationOverlayProps {
  open: boolean;
  shipmentId: string;
  exporterName: string;
  destination: string;
  hsCode: string;
  fobValueInr: number;
  quantity: number;
  apiDone: boolean;
  verifiedTotalInr: number | null;
  error: string | null;
  onComplete: () => void;
  onRetry: () => void;
  onDismissError: () => void;
}

const PHASE_MESSAGES = [
  "Validating shipment information...",
  "Evaluating applicable incentive schemes...",
  "Applying applicable caps and exclusions...",
  "Finalizing your incentive calculation...",
];

const DISCOVERY_SCHEMES = [
  { id: "rosctl", name: "RoSCTL", sub: "Apparel Rebate" },
  { id: "rodtep", name: "RoDTEP", sub: "Appendix 4R / 4RE" },
  { id: "dbk", name: "Duty Drawback", sub: "AIR Customs DBK" },
];

const RULE_CHECKS = [
  { id: "rate", label: "Rate Validation", sub: "Official DGFT / CBIC schedules" },
  { id: "cap", label: "Per-Unit Cap Check", sub: "OR-Tools CP-SAT cap enforcement" },
  { id: "excl", label: "Exclusion Analysis", sub: "Mutual exclusion constraints" },
];

export function CalculationEngineOverlay({
  open,
  shipmentId,
  exporterName,
  destination,
  hsCode,
  fobValueInr,
  quantity,
  apiDone,
  verifiedTotalInr,
  error,
  onComplete,
  onRetry,
  onDismissError,
}: CalculationOverlayProps) {
  const [phase, setPhase] = useState<1 | 2 | 3 | 4>(1);
  const [minTimelineDone, setMinTimelineDone] = useState(false);
  const [displayCounter, setDisplayCounter] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      setReducedMotion(
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }
  }, []);

  // Reset and advance 4-phase timeline (~4.6s normal sequence)
  useEffect(() => {
    if (!open) {
      setPhase(1);
      setMinTimelineDone(false);
      setDisplayCounter(0);
      return;
    }

    if (reducedMotion) {
      setPhase(4);
      setMinTimelineDone(true);
      return;
    }

    setPhase(1);
    setMinTimelineDone(false);
    setDisplayCounter(0);

    const t1 = window.setTimeout(() => setPhase(2), 1100);
    const t2 = window.setTimeout(() => setPhase(3), 2300);
    const t3 = window.setTimeout(() => setPhase(4), 3500);
    const t4 = window.setTimeout(() => setMinTimelineDone(true), 4600);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [open, reducedMotion]);

  // Animate verified counter ONLY when real API value is available in Phase 4
  useEffect(() => {
    if (!open || !apiDone || verifiedTotalInr === null || phase < 4) return;
    if (reducedMotion) {
      setDisplayCounter(verifiedTotalInr);
      return;
    }
    const start = performance.now();
    const duration = 700;
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayCounter(Math.round(verifiedTotalInr * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, apiDone, verifiedTotalInr, phase, reducedMotion]);

  // Complete only when BOTH minimum cinematic timeline AND real API response have finished
  useEffect(() => {
    if (!open || error) return;
    if (minTimelineDone && apiDone) {
      const exitTimer = window.setTimeout(() => {
        onComplete();
      }, reducedMotion ? 150 : 650);
      return () => window.clearTimeout(exitTimer);
    }
  }, [open, error, minTimelineDone, apiDone, onComplete, reducedMotion]);

  if (!open) return null;

  // Honest progress: never 100% until apiDone is true
  const rawPct =
    phase === 1
      ? 22
      : phase === 2
      ? 48
      : phase === 3
      ? 72
      : apiDone && minTimelineDone
      ? 100
      : 90;

  const circumference = 2 * Math.PI * 44;
  const strokeOffset = circumference * (1 - rawPct / 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PRAMAAN Incentive Calculation Engine"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#02050D]/95 p-4 backdrop-blur-xl"
    >
      {/* Subtle electric blue & violet ambient radial glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-[#1864FF]/15 blur-3xl" />
        <div className="absolute -right-24 bottom-1/4 h-80 w-80 rounded-full bg-violet-600/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-3xl rounded-2xl border border-[#1864FF]/30 bg-[#060C1A]/90 p-5 shadow-2xl sm:p-7">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1864FF]/20 text-[#60A5FA]">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-wide text-[#F8FAFC]">
                PRAMAAN INCENTIVE ENGINE
              </p>
              <p className="font-mono text-[11px] text-slate-400">
                OR-Tools CP-SAT + Versioned Statutory Rules
              </p>
            </div>
          </div>

          <Badge
            variant={error ? "red" : apiDone && minTimelineDone ? "emerald" : "blue"}
            className="font-mono text-[11px]"
          >
            {error
              ? "ENGINE ERROR"
              : apiDone && minTimelineDone
              ? "VERIFIED"
              : "ENGINE ACTIVE"}
          </Badge>
        </div>

        {/* Immediate Honest Error View */}
        {error ? (
          <div className="my-6 space-y-4 rounded-xl border border-red-500/35 bg-red-500/10 p-5 text-sm text-red-100">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Incentive calculation could not be completed
                </p>
                <p className="text-xs text-red-200/85">{error}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="cobalt" onClick={onRetry}>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Calculation</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onDismissError}
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Central Circular Progress + Active Status */}
            <div className="flex flex-col items-center text-center">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <div className="animate-pramaan-pulse-ring absolute inset-1 rounded-full bg-gradient-to-tr from-[#1864FF]/20 to-violet-500/20 blur-md" />
                <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="rgba(148,163,184,0.16)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="url(#pramaanGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                    className="transition-all duration-500 ease-out"
                  />
                  <defs>
                    <linearGradient id="pramaanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#3B82F6" />
                      <stop offset="100%" stopColor="#8B5CF6" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-lg font-bold text-[#F8FAFC] tabular-nums">
                    {rawPct}%
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    PHASE 0{phase}
                  </span>
                </div>
              </div>

              <h2 className="mt-2 font-[family-name:var(--font-display)] text-lg font-semibold text-[#F8FAFC]">
                {phase === 4 && apiDone && verifiedTotalInr !== null
                  ? formatInr(displayCounter)
                  : "Analysing your shipment"}
              </h2>
              <p className="mt-1 font-mono text-xs text-[#60A5FA]">
                {PHASE_MESSAGES[phase - 1]}
              </p>
            </div>

            {/* Phase 1: Shipment Validation Card with Scanning Line */}
            <div className="relative overflow-hidden rounded-xl border border-[#1864FF]/30 bg-[#0A1326] p-3.5">
              {phase === 1 && (
                <div className="animate-pramaan-scan pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-transparent via-[#60A5FA]/25 to-transparent" />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[#F8FAFC]">
                    {shipmentId}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-300">{exporterName}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
                  <span>IN → {destination}</span>
                  <span>·</span>
                  <span>HS {hsCode}</span>
                  <span>·</span>
                  <span>{formatInr(fobValueInr)}</span>
                  <span>·</span>
                  <span>{quantity} units</span>
                </div>
              </div>
            </div>

            {/* Phase 2: Sequential Incentive Discovery Cards */}
            <div className="grid gap-3 sm:grid-cols-3">
              {DISCOVERY_SCHEMES.map((scheme, idx) => {
                const active = phase >= 2;
                return (
                  <div
                    key={scheme.id}
                    style={{ transitionDelay: `${idx * 140}ms` }}
                    className={`rounded-xl border p-3 transition-all duration-500 ${
                      active
                        ? "scale-100 border-[#1864FF]/45 bg-[#0C1830] opacity-100 shadow-[0_0_20px_rgba(24,100,255,0.12)]"
                        : "scale-95 border-border/40 bg-[#070E1D] opacity-40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#F8FAFC]">
                        {scheme.name}
                      </span>
                      {phase >= 3 ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" />
                      ) : active ? (
                        <Sparkles className="h-3.5 w-3.5 text-[#60A5FA]" />
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {scheme.sub}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Phase 3 & 4: Rules, Cap & Exclusion Pipeline */}
            <div className="space-y-2 rounded-xl border border-border/80 bg-[#050B18] p-3.5">
              {RULE_CHECKS.map((step, idx) => {
                const completed =
                  phase >= 4 || (phase === 3 && idx === 0);
                const checking = phase === 3 && idx > 0;
                return (
                  <div
                    key={step.id}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                          completed
                            ? "bg-teal-500/20 text-teal-300"
                            : checking
                            ? "bg-[#1864FF]/25 text-[#60A5FA]"
                            : "bg-slate-800 text-slate-500"
                        }`}
                      >
                        0{idx + 1}
                      </span>
                      <div>
                        <span className="font-medium text-slate-200">
                          {step.label}
                        </span>
                        <span className="ml-2 hidden text-[11px] text-slate-500 sm:inline">
                          {step.sub}
                        </span>
                      </div>
                    </div>
                    {completed ? (
                      <CheckCircle2 className="h-4 w-4 text-teal-400" />
                    ) : checking ? (
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#60A5FA]" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full border border-slate-600" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
              <span>
                Your verified incentive breakdown is computed deterministically.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
