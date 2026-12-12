"use client";

import Link from "next/link";
import {
  Component,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, Line, OrbitControls } from "@react-three/drei";
import { SafeHtml } from "@/components/three/safe-html";
import * as THREE from "three";

const CSS = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap");

:root {
  --void: #020408;
  --obsidian: #050912;
  --elevated: #091020;
  --rule: rgba(148, 163, 184, 0.16);
  --rule-strong: rgba(148, 163, 184, 0.34);
  --ink: #F8FAFC;
  --ink-muted: #CBD5E1;
  --ink-dim: #94A3B8;
  --blue: #1864FF;
  --blue-bright: #60A5FA;
  --orange: #FF6B1A;
  --amber: #F59E0B;
  --teal: #14B8A6;
  --crimson: #EF4444;
  --font-display: "Space Grotesk", "Inter", system-ui, -apple-system, sans-serif;
  --font-body: "Inter", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
}

* { box-sizing: border-box; }

html {
  scroll-behavior: smooth;
  scroll-padding-top: 92px;
  background: var(--void);
  color-scheme: dark;
}

body {
  margin: 0;
  background: var(--void);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 16px;
  overflow-x: hidden;
}

.num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.display {
  font-family: var(--font-display);
  letter-spacing: -0.03em;
}

:focus-visible {
  outline: 2px solid var(--blue-bright);
  outline-offset: 2px;
}

.cosmos-shell {
  position: relative;
  min-height: 100vh;
  background: var(--void);
  color: var(--ink);
}

/* ---------------- Horizontal Enterprise Navbar ---------------- */
.topbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 60;
  height: 78px;
  display: flex;
  align-items: center;
  background: rgba(2, 4, 8, 0.72);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  transition: background-color 0.3s ease, border-color 0.3s ease;
}

.topbar.is-scrolled {
  background: rgba(2, 4, 8, 0.9);
  border-bottom-color: rgba(148, 163, 184, 0.24);
}

.nav-in {
  width: 100%;
  max-width: 1380px;
  margin: 0 auto;
  padding: 0 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
}

.brand {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.38rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #FFFFFF;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 11px;
  flex-shrink: 0;
}

.brand-mark {
  width: 14px;
  height: 14px;
  background: linear-gradient(135deg, var(--blue-bright), var(--orange));
  box-shadow: 0 0 14px rgba(24, 100, 255, 0.75);
  display: inline-block;
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 26px;
  flex: 1;
  justify-content: center;
}

.nav-links a {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #CBD5E1;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.18s ease;
}

.nav-links a:hover {
  color: #FFFFFF;
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

/* Pill Buttons */
.pill {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 13px 26px;
  border-radius: 999px;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: transform 0.2s ease, background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.pill:hover {
  transform: translateY(-1px);
}

.pill-white {
  background: #FFFFFF;
  color: #020408;
  border: 1px solid #FFFFFF;
  box-shadow: 0 8px 28px rgba(255, 255, 255, 0.14);
}

.pill-white:hover {
  background: #E2E8F0;
  box-shadow: 0 10px 30px rgba(24, 100, 255, 0.3);
}

.pill-outline {
  background: rgba(9, 16, 32, 0.7);
  color: #FFFFFF;
  border: 1px solid var(--rule-strong);
}

.pill-outline:hover {
  border-color: var(--blue-bright);
  background: rgba(24, 100, 255, 0.16);
}

.pill-nav {
  padding: 10px 20px;
  font-size: 0.8rem;
}

/* ---------------- Act I: Balanced 2-Column Hero & Uncropped Rotating Earth ---------------- */
.hero {
  position: relative;
  min-height: 100svh;
  padding: 108px 32px 64px;
  display: flex;
  align-items: center;
  overflow: hidden;
  background:
    radial-gradient(48% 54% at 74% 52%, rgba(24, 100, 255, 0.16), transparent 68%),
    radial-gradient(32% 30% at 62% 28%, rgba(255, 107, 26, 0.07), transparent 70%),
    var(--void);
}

.hero-grid {
  width: 100%;
  max-width: 1380px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  gap: 24px;
  align-items: center;
}

.hero-copy {
  position: relative;
  z-index: 5;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-family: var(--font-mono);
  font-size: 0.88rem;
  font-weight: 500;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--blue-bright);
  margin: 0 0 18px;
}

.eyebrow-line {
  width: 26px;
  height: 1.5px;
  background: var(--orange);
  box-shadow: 0 0 8px rgba(255, 107, 26, 0.85);
}

.dot-orange {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--orange);
  box-shadow: 0 0 10px rgba(255, 107, 26, 0.95);
  display: inline-block;
  flex-shrink: 0;
}

.hero-h1 {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(3.6rem, 6.8vw, 6.1rem);
  line-height: 0.94;
  letter-spacing: -0.035em;
  text-transform: uppercase;
  color: #FFFFFF;
  margin: 0 0 24px;
}

.hero-lede {
  max-width: 50ch;
  font-size: 1.2rem;
  line-height: 1.65;
  color: #CBD5E1;
  margin: 0 0 34px;
}

.cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.hero-globe-stage {
  position: relative;
  width: 100%;
  height: min(600px, 74vh);
  min-height: 460px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.hero-globe-stage canvas,
.atlas-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.globe-label {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #F8FAFC;
  background: rgba(2, 4, 8, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.36);
  padding: 4px 9px;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.75);
  transition: opacity 0.2s ease;
}

/* ---------------- Atmospheric Scroll Transitions Between Acts ---------------- */
.atmosphere-transition {
  position: relative;
  height: 150px;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    var(--void) 0%,
    rgba(24, 100, 255, 0.16) 48%,
    var(--obsidian) 100%
  );
  transition: opacity 0.5s ease;
}

.atmosphere-transition-reverse {
  position: relative;
  height: 130px;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    var(--obsidian) 0%,
    rgba(24, 100, 255, 0.12) 50%,
    var(--void) 100%
  );
}

/* ---------------- Shared Editorial Sections ---------------- */
.band {
  position: relative;
  background: var(--obsidian);
  padding: 96px 32px;
}

.band-void {
  background: var(--void);
}

.band-inner {
  position: relative;
  max-width: 1380px;
  margin: 0 auto;
}

.watermark {
  pointer-events: none;
  user-select: none;
  position: absolute;
  top: -48px;
  left: -6px;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(3.8rem, 10vw, 8.5rem);
  line-height: 0.88;
  letter-spacing: -0.04em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.032);
  white-space: nowrap;
  z-index: 0;
}

.section-title {
  position: relative;
  z-index: 1;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(2.4rem, 4.8vw, 3.85rem);
  line-height: 0.98;
  letter-spacing: -0.03em;
  text-transform: uppercase;
  color: #FFFFFF;
  margin: 0 0 18px;
}

.section-lede {
  position: relative;
  z-index: 1;
  max-width: 60ch;
  font-size: 1.15rem;
  line-height: 1.65;
  color: var(--ink-muted);
  margin: 0;
}

/* ---------------- Act II: The Compliance Problem (Sticky Split Narrative) ---------------- */
.sticky-split {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 72px;
  align-items: start;
}

.sticky-col {
  position: sticky;
  top: 112px;
}

.narrative-stream {
  display: flex;
  flex-direction: column;
  gap: 56px;
}

.narrative-beat {
  border-top: 1px solid var(--rule-strong);
  padding-top: 28px;
}

.beat-kicker {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--orange);
  margin: 0 0 10px;
}

.beat-metric {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: clamp(2.4rem, 4.4vw, 3.6rem);
  line-height: 1.02;
  letter-spacing: -0.03em;
  color: #FFFFFF;
  margin: 0 0 12px;
}

.beat-body {
  font-size: 1.1rem;
  line-height: 1.65;
  color: var(--ink-muted);
  margin: 0;
}

/* ---------------- Act III: Corridor Verification ---------------- */
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 28px 0 24px;
}

.chip-btn,
.gate-btn,
.toggle-btn,
.flat-stack button {
  font-family: var(--font-mono);
  font-size: 0.88rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: transparent;
  color: var(--ink-muted);
  border: 1px solid var(--rule-strong);
  border-radius: 999px;
  padding: 10px 18px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.chip-btn:hover,
.gate-btn:hover,
.toggle-btn:hover,
.flat-stack button:hover {
  border-color: var(--blue-bright);
  color: #FFFFFF;
}

.chip-btn[aria-pressed="true"],
.toggle-btn[aria-pressed="true"],
.flat-stack button[aria-pressed="true"] {
  background: #FFFFFF;
  color: #020408;
  border-color: #FFFFFF;
}

.gate-rail {
  list-style: none;
  padding: 0;
  margin: 0;
  border-top: 1px solid var(--rule);
}

.gate-rail li {
  border-bottom: 1px solid var(--rule);
}

.gate-btn {
  width: 100%;
  border: 0;
  border-radius: 0;
  padding: 18px 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  font-size: 0.95rem;
}

.gate-btn[aria-pressed="true"] {
  color: var(--orange);
  padding-left: 12px;
}

.corridor-detail {
  border-top: 1px solid var(--rule-strong);
  padding-top: 28px;
}

.corridor-name {
  font-family: var(--font-display);
  font-size: clamp(1.9rem, 3.2vw, 2.6rem);
  font-weight: 700;
  color: #FFFFFF;
  margin: 8px 0 8px;
}

.corridor-meta {
  font-family: var(--font-mono);
  font-size: 1rem;
  color: var(--blue-bright);
  margin: 0 0 18px;
}

.checks-list,
.never-list {
  margin: 16px 0 0;
  padding-left: 20px;
  line-height: 1.75;
  font-size: 1.02rem;
}

.checks-list li { color: #5EEAD4; }
.never-list li { color: #FCA5A5; }

.note-line {
  border-top: 1px solid var(--rule);
  padding-top: 16px;
  margin-top: 18px;
  font-size: 0.98rem;
  color: var(--ink-dim);
  line-height: 1.6;
}

/* ---------------- Act IV & V: Unboxed 3D Interactive Stages ---------------- */
.stage-split {
  display: grid;
  grid-template-columns: minmax(0, 1.32fr) minmax(320px, 1fr);
  gap: 48px;
  margin-top: 38px;
  align-items: center;
}

.stage-open {
  position: relative;
  height: 480px;
  min-height: 420px;
  background: radial-gradient(62% 62% at 50% 50%, rgba(24, 100, 255, 0.16), transparent 72%);
  border-top: 1px solid var(--rule);
  border-bottom: 1px solid var(--rule);
}

.stage-open canvas {
  width: 100%;
  height: 100%;
  display: block;
}

.stage-caption {
  position: absolute;
  top: 16px;
  left: 0;
  z-index: 5;
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-dim);
}

.editorial-inspector {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.editorial-inspector h3 {
  font-family: var(--font-display);
  font-size: 1.75rem;
  margin: 6px 0 0;
  color: #FFFFFF;
}

.editorial-inspector h3 small {
  font: 600 0.85rem var(--font-mono);
  letter-spacing: 0.08em;
  margin-left: 10px;
}

.editorial-inspector p {
  margin: 0;
  color: var(--ink-muted);
  line-height: 1.65;
  font-size: 1.05rem;
}

.flat-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 28px 0;
  justify-content: center;
  height: 100%;
}

.flat-stack button {
  border-radius: 8px;
  text-align: left;
  padding: 18px 20px;
  font-size: 0.96rem;
}

/* Reconciliation Controls & Table */
.toggle-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.toggle-label {
  font-family: var(--font-mono);
  font-size: 0.82rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-dim);
  min-width: 126px;
}

.toggle-btn {
  padding: 8px 14px;
  font-size: 0.82rem;
}

.recon-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 1rem;
  margin: 10px 0;
}

.recon-table th,
.recon-table td {
  text-align: left;
  padding: 11px 8px;
  border-bottom: 1px solid var(--rule);
}

.recon-table th {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-dim);
}

.recon-status {
  padding-top: 14px;
  border-top: 1px solid var(--rule);
  font-size: 1.02rem;
  line-height: 1.65;
}

.recon-status.ok { color: #5EEAD4; }
.recon-status.bad { color: #FCA5A5; }
.recon-status.warn { color: #FDE68A; }

.flat-recon {
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 100%;
  padding: 28px;
}

.gauge {
  height: 12px;
  background: rgba(148, 163, 184, 0.18);
  border-radius: 999px;
  overflow: hidden;
  margin-bottom: 16px;
}

.gauge div {
  height: 100%;
  transition: width 0.35s ease, background-color 0.35s ease;
}

/* ---------------- Act VI: Passport Flow Rail ---------------- */
.flow-rail {
  list-style: none;
  padding: 0;
  margin: 44px 0 28px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border-top: 1px solid var(--rule-strong);
  border-bottom: 1px solid var(--rule);
}

.flow-rail li {
  padding: 32px 24px;
  border-right: 1px solid var(--rule);
  transition: background-color 0.25s ease;
}

.flow-rail li:first-child { padding-left: 0; }
.flow-rail li:last-child { border-right: 0; }
.flow-rail li:hover { background: rgba(24, 100, 255, 0.06); }

.flow-index {
  font-family: var(--font-display);
  font-size: 2.6rem;
  font-weight: 700;
  line-height: 1;
  color: var(--blue-bright);
  display: block;
  margin-bottom: 16px;
}

.flow-rail h3 {
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 600;
  color: #FFFFFF;
  margin: 0 0 10px;
}

.flow-rail p {
  font-size: 0.98rem;
  line-height: 1.6;
  color: var(--ink-muted);
  margin: 0;
}

/* ---------------- Atmospheric Horizon Footer ---------------- */
.footer {
  position: relative;
  border-top: 1px solid var(--rule);
  background:
    radial-gradient(85% 110% at 50% 100%, rgba(24, 100, 255, 0.42), rgba(2, 4, 8, 0.98) 68%),
    var(--void);
  padding: 96px 32px 72px;
}

.footer-in {
  max-width: 1380px;
  margin: 0 auto;
}

.footer-top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding-bottom: 48px;
  border-bottom: 1px solid var(--rule);
}

.footer-headline {
  font-family: var(--font-display);
  font-size: clamp(2.5rem, 5.2vw, 4.4rem);
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: -0.03em;
  text-transform: uppercase;
  color: #FFFFFF;
  margin: 0;
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  padding: 28px 0 20px;
}

.footer-links a {
  font-family: var(--font-mono);
  font-size: 0.88rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
  text-decoration: none;
}

.footer-links a:hover {
  color: #FFFFFF;
}

.footer-note {
  max-width: 78ch;
  font-size: 0.95rem;
  line-height: 1.65;
  color: var(--ink-dim);
  margin: 0;
}

/* Scroll Reveal */
.reveal {
  opacity: 0;
  transform: translateY(28px);
  transition: opacity 0.75s cubic-bezier(0.22, 1, 0.36, 1), transform 0.75s cubic-bezier(0.22, 1, 0.36, 1);
}

.reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  * { animation: none !important; transition: none !important; }
  .reveal { opacity: 1; transform: none; }
}

@media (max-width: 1100px) {
  .nav-links {
    display: none;
  }
  .hero-grid,
  .sticky-split,
  .stage-split {
    grid-template-columns: 1fr;
    gap: 36px;
  }
  .sticky-col {
    position: static;
  }
  .hero-globe-stage {
    height: 440px;
    min-height: 400px;
  }
  .flow-rail {
    grid-template-columns: 1fr;
  }
  .flow-rail li {
    padding: 22px 0;
    border-right: 0;
    border-bottom: 1px solid var(--rule);
  }
  .flow-rail li:last-child {
    border-bottom: 0;
  }
}

@media (max-width: 640px) {
  .nav-in { padding: 0 20px; }
  .hero { padding: 100px 20px 48px; }
  .band { padding: 72px 20px; }
  .footer { padding: 72px 20px 56px; }
  .hero-globe-stage { height: 360px; min-height: 340px; }
  .stage-open { height: 360px; min-height: 340px; }
}
`;

// ---------- Verified PRAMAAN Pilot Data (SRS, README & rules_seed.yaml) ----------
type Corridor = {
  id: string;
  hub: string;
  dest: "DE" | "AE" | "US";
  hs: string;
  goods: string;
  checks: string[];
  note: string;
};

const CORRIDORS: Corridor[] = [
  {
    id: "tirupur-de",
    hub: "Tirupur",
    dest: "DE",
    hs: "61091000",
    goods: "Cotton knit T-shirts",
    checks: ["HS confirmation by human", "Scheme Code 60 RoSCTL", "AIR Drawback stack"],
    note: "RoSCTL and AIR Drawback are evaluated together by CP-SAT, never by the LLM.",
  },
  {
    id: "mumbai-us",
    hub: "Mumbai",
    dest: "US",
    hs: "62052000",
    goods: "Men's cotton shirts",
    checks: ["HS confirmation by human", "Temporal rule window", "Document DNA check"],
    note: "Rule validity is checked against the shipment date.",
  },
  {
    id: "nhava-ae",
    hub: "Nhava Sheva",
    dest: "AE",
    hs: "08045020",
    goods: "Alphonso mangoes",
    checks: ["APEDA registration", "Phytosanitary certificate", "Document DNA check"],
    note: "Perishable corridor: agency checks come before incentives.",
  },
  {
    id: "nhava-de",
    hub: "Nhava Sheva",
    dest: "DE",
    hs: "84191110",
    goods: "Instantaneous gas water heaters",
    checks: ["HS confirmation by human", "Temporal rule window", "CP-SAT incentive stack"],
    note: "Stack is computed deterministically and cited.",
  },
];

const GATES = [
  "HS Confirmation Gate",
  "Temporal Rule Window",
  "CP-SAT Incentive Stack",
  "Document DNA Check",
] as const;

const WINDOW = { before: "2026-12-18", after: "2027-01-05" };
const STACK = {
  capped: "₹2,29,000",
  infeasible: "RoSCTL + RoDTEP",
  readiness: { before: 72, after: 96 },
};
const INVOICE = { qty: 5000, kg: 1250, origin: "Present" };
const PACKING = { qty: 4950, kg: 1238, origin: "Missing" };

const BRAINS = [
  {
    id: "intake",
    title: "Layer 1: Intake & Grounded Explanation",
    accent: "#FF6B1A",
    does: [
      "Reads unstructured prompts and PDFs",
      "Explains rules that were already retrieved, with their citations",
    ],
    never: [
      "Calculates duties, incentives or rupee payouts",
      "Invents a regulation",
    ],
  },
  {
    id: "graph",
    title: "Layer 2: Temporal TradeGraph & Citations",
    accent: "#14B8A6",
    does: [
      "Returns the exact rule, its validity window and its official citation",
      "Keeps dated snapshots of every rule",
    ],
    never: [
      "Overwrites a historical snapshot when a rule updates",
      "Answers without a source",
    ],
  },
  {
    id: "solver",
    title: "Layer 3: OR-Tools CP-SAT & Document DNA",
    accent: "#1864FF",
    does: [
      "Computes every incentive payout, cap and exclusion",
      "Scores Export Readiness",
      "Compares Invoice against Packing List",
    ],
    never: ["Accepts a number from the language model"],
  },
] as const;

const GATE_TEXT = [
  "A person confirms the HS code. The AI suggests candidates; it never decides.",
  `Each rule is matched to its validity window. A shipment dated ${WINDOW.before} and one dated ${WINDOW.after} can meet different rules.`,
  "OR-Tools CP-SAT computes the incentive stack, caps and exclusions. The language model never produces a rupee figure.",
  "The Commercial Invoice and Packing List are compared field by field before approval.",
];

const NAV_LINKS = [
  ["The Problem", "#problem"],
  ["Corridors", "#corridors"],
  ["Three Brains", "#how-it-works"],
  ["Reconciliation", "#gates"],
  ["Passport Flow", "#workflow"],
  ["Cockpit", "/cockpit"],
] as const;

const STEPS = [
  ["Smart Intake & HS Gate", "Prompts and PDFs are read. A person confirms the HS code."],
  ["Temporal TradeGraph", "Rules are matched to the shipment date, with citations."],
  ["BenefitIQ CP-SAT", "The solver computes the stack, caps and exclusions."],
  ["Document DNA (72 -> 96)", "Invoice and Packing List differences are found and fixed as a draft."],
  ["Reviewer Approval & IMPEX Export", "A reviewer approves. The Passport exports for IMPEX."],
] as const;

// ---------- Capability, Scroll Reveal & Error Boundary ----------
function useSceneCapability() {
  const [cap, setCap] = useState<{ webgl: boolean; reduced: boolean } | null>(null);
  useEffect(() => {
    let webgl = false;
    try {
      const c = document.createElement("canvas");
      webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      webgl = false;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCap({ webgl, reduced });
  }, []);
  return cap;
}

function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}

type BoundaryProps = { fallback: ReactNode; children: ReactNode };
class SceneBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("3D scene disabled:", e);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const setCursor = (on: boolean) => {
  document.body.style.cursor = on ? "pointer" : "auto";
};

// ---------- Uncropped, Fixed-Position, Continuously Rotating 3D Earth ----------
const GLOBE_R = 1.46;

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

const CONTINENTS: Array<Array<[number, number]>> = [
  [[-168, 65], [-152, 71], [-125, 71], [-95, 72], [-78, 63], [-64, 60], [-55, 52], [-66, 44], [-75, 36], [-81, 26], [-88, 21], [-97, 25], [-105, 19], [-90, 14], [-83, 9], [-88, 16], [-105, 21], [-115, 31], [-124, 41], [-131, 54], [-148, 60], [-162, 58]],
  [[-52, 60], [-42, 61], [-22, 70], [-18, 80], [-45, 83], [-68, 76], [-56, 68]],
  [[-80, 10], [-71, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -14], [-40, -22], [-53, -33], [-63, -41], [-67, -54], [-74, -52], [-75, -40], [-71, -18], [-81, -5]],
  [[-9, 37], [-9, 43], [-2, 48], [2, 51], [8, 55], [5, 61], [16, 69], [28, 71], [42, 68], [56, 68], [52, 52], [41, 46], [29, 41], [23, 37], [15, 38], [8, 44], [2, 42], [-5, 36]],
  [[-10, 52], [-6, 58], [1, 57], [1, 51], [-5, 50]],
  [[-17, 15], [-13, 28], [-6, 35], [10, 37], [24, 32], [33, 31], [43, 12], [51, 11], [41, -2], [40, -15], [33, -27], [20, -35], [15, -24], [12, -6], [8, 4], [-7, 5]],
  [[44, -25], [49, -12], [50, -18], [46, -25]],
  [[34, 31], [36, 37], [48, 40], [58, 44], [66, 56], [72, 69], [105, 74], [140, 71], [174, 66], [162, 56], [141, 52], [134, 42], [126, 35], [121, 38], [122, 30], [115, 22], [108, 17], [109, 11], [103, 2], [99, 9], [96, 16], [91, 22], [86, 20], [80, 13], [77, 8], [73, 19], [68, 24], [61, 25], [56, 23], [59, 21], [54, 17], [44, 13], [39, 21]],
  [[96, 5], [105, -6], [107, -7], [102, 1]],
  [[109, -3], [118, -3], [118, 6], [111, 2]],
  [[120, 6], [126, 7], [122, 18], [119, 14]],
  [[130, 31], [135, 34], [141, 40], [145, 44], [140, 42], [136, 36], [131, 33]],
  [[114, -22], [129, -14], [142, -11], [153, -26], [149, -38], [137, -35], [124, -34], [115, -32]],
  [[167, -46], [178, -37], [174, -42]],
];

function pointInPoly(lon: number, lat: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLandCoord(lon: number, lat: number): boolean {
  for (let i = 0; i < CONTINENTS.length; i++) {
    if (pointInPoly(lon, lat, CONTINENTS[i])) return true;
  }
  return false;
}

const GLOBE_COORDS: Record<string, { lat: number; lon: number; label: string }> = {
  Tirupur: { lat: 11.1, lon: 77.3, label: "TIRUPUR" },
  Mumbai: { lat: 20.6, lon: 70.8, label: "MUMBAI" },
  "Nhava Sheva": { lat: 17.5, lon: 74.2, label: "NHAVA SHEVA" },
  DE: { lat: 51.2, lon: 10.4, label: "DE" },
  AE: { lat: 24.5, lon: 54.4, label: "AE" },
  US: { lat: 40.7, lon: -74.0, label: "US" },
};

const GATE_T = [0.2, 0.4, 0.6, 0.8];

function GlobeDotsAndParticles({ reduced }: { reduced: boolean }) {
  const { landGeo, whiteDustGeo, warmDustGeo } = useMemo(() => {
    const landPositions: number[] = [];
    const landColors: number[] = [];
    const total = 10500;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const cWhite = new THREE.Color("#E2EEFF");
    const cSky = new THREE.Color("#93C5FD");

    for (let i = 0; i < total; i++) {
      const y = 1 - (i / (total - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      const lat = Math.asin(y) * (180 / Math.PI);
      const lon = ((Math.atan2(z, -x) * (180 / Math.PI) - 180 + 540) % 360) - 180;

      if (isLandCoord(lon, lat)) {
        const p = latLonToVec3(lat, lon, GLOBE_R + 0.008);
        landPositions.push(p.x, p.y, p.z);
        const col = i % 3 === 0 ? cSky : cWhite;
        landColors.push(col.r, col.g, col.b);
      }
    }

    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(landPositions, 3));
    lg.setAttribute("color", new THREE.Float32BufferAttribute(landColors, 3));

    // Delicate floating white & warm-yellow space particles surrounding the globe
    const whiteDust: number[] = [];
    const warmDust: number[] = [];
    for (let i = 0; i < 220; i++) {
      const u = ((i * 0.6180339887) % 1) * 2 - 1;
      const t = i * 2.3999632;
      const rad = GLOBE_R + 0.28 + ((i * 17) % 100) * 0.015;
      const sr = Math.sqrt(Math.max(0, 1 - u * u));
      const px = rad * sr * Math.cos(t);
      const py = rad * u * 0.88;
      const pz = rad * sr * Math.sin(t);
      if (i % 3 === 0) {
        warmDust.push(px, py, pz);
      } else {
        whiteDust.push(px, py, pz);
      }
    }

    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(whiteDust, 3));

    const ylg = new THREE.BufferGeometry();
    ylg.setAttribute("position", new THREE.Float32BufferAttribute(warmDust, 3));

    return { landGeo: lg, whiteDustGeo: wg, warmDustGeo: ylg };
  }, []);

  const particleGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    return () => {
      landGeo.dispose();
      whiteDustGeo.dispose();
      warmDustGeo.dispose();
    };
  }, [landGeo, whiteDustGeo, warmDustGeo]);

  useFrame((_, delta) => {
    if (!reduced && particleGroupRef.current) {
      particleGroupRef.current.rotation.y -= delta * 0.035;
      particleGroupRef.current.rotation.x += delta * 0.006;
    }
  });

  return (
    <>
      <points geometry={landGeo}>
        <pointsMaterial
          size={0.017}
          vertexColors
          sizeAttenuation
          transparent
          opacity={0.9}
        />
      </points>
      <group ref={particleGroupRef}>
        <points geometry={whiteDustGeo}>
          <pointsMaterial color="#F8FAFC" size={0.016} sizeAttenuation transparent opacity={0.65} />
        </points>
        <points geometry={warmDustGeo}>
          <pointsMaterial color="#FDE68A" size={0.02} sizeAttenuation transparent opacity={0.72} />
        </points>
      </group>
    </>
  );
}

function RefinedLimbAtmosphere() {
  // Tight, realistic surface Fresnel rim (no oversized blurred ring)
  const rimMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uBlue: { value: new THREE.Color("#1864FF") },
          uOrange: { value: new THREE.Color("#FF7A2E") },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          varying vec3 vObjPos;
          void main() {
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            vObjPos = normalize(position);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uBlue;
          uniform vec3 uOrange;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          varying vec3 vObjPos;
          void main() {
            float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 4.0);
            float warmArc = smoothstep(0.15, 0.85, vObjPos.y * 0.72 - vObjPos.x * 0.65);
            vec3 col = mix(uBlue, uOrange, warmArc * 0.78);
            gl_FragColor = vec4(col, clamp(fresnel * 0.82, 0.0, 0.82));
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  // Subtle thin outer atmospheric crescent (tight 1.045 scale)
  const outerMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uBlue: { value: new THREE.Color("#1864FF") },
          uOrange: { value: new THREE.Color("#FF6B1A") },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          varying vec3 vWorldNormal;
          void main() {
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uBlue;
          uniform vec3 uOrange;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          varying vec3 vWorldNormal;
          void main() {
            float rim = pow(0.62 - dot(vNormal, vViewDir), 4.2);
            float warmMask = smoothstep(0.15, 0.8, vWorldNormal.y * 0.75 - vWorldNormal.x * 0.65);
            vec3 col = mix(uBlue, uOrange, warmMask * 0.65);
            gl_FragColor = vec4(col, clamp(rim * 0.55, 0.0, 0.42));
          }
        `,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  useEffect(() => {
    return () => {
      rimMat.dispose();
      outerMat.dispose();
    };
  }, [rimMat, outerMat]);

  return (
    <group>
      <mesh scale={1.045}>
        <sphereGeometry args={[GLOBE_R, 64, 64]} />
        <primitive object={outerMat} attach="material" />
      </mesh>
      <mesh scale={1.004}>
        <sphereGeometry args={[GLOBE_R, 64, 64]} />
        <primitive object={rimMat} attach="material" />
      </mesh>
    </group>
  );
}

function GlobeArc({
  c,
  selected,
  gate,
  onSelect,
  reduced,
}: {
  c: Corridor;
  selected: boolean;
  gate: number;
  onSelect: (id: string, g: number) => void;
  reduced: boolean;
}) {
  const src = GLOBE_COORDS[c.hub];
  const dst = GLOBE_COORDS[c.dest];

  const { curve, tube } = useMemo(() => {
    const start = latLonToVec3(src.lat, src.lon, GLOBE_R + 0.018);
    const end = latLonToVec3(dst.lat, dst.lon, GLOBE_R + 0.018);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dist = start.distanceTo(end);
    mid.normalize().multiplyScalar(GLOBE_R + 0.22 + dist * 0.22);

    const crv = new THREE.CatmullRomCurve3([start, mid, end]);
    const tb = new THREE.TubeGeometry(crv, 56, selected ? 0.012 : 0.005, 8, false);
    return { curve: crv, tube: tb };
  }, [src.lat, src.lon, dst.lat, dst.lon, selected]);

  const pulseRef = useRef<THREE.Mesh>(null);

  useEffect(() => () => tube.dispose(), [tube]);

  useFrame(({ clock }) => {
    if (!selected || reduced || !pulseRef.current) return;
    const t = (clock.getElapsedTime() * 0.3) % 1;
    pulseRef.current.position.copy(curve.getPointAt(t));
  });

  return (
    <group>
      <mesh
        geometry={tube}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(c.id, gate);
        }}
        onPointerOver={() => setCursor(true)}
        onPointerOut={() => setCursor(false)}
      >
        <meshStandardMaterial
          color={selected ? "#FF6B1A" : "#FB923C"}
          emissive={selected ? "#FF6B1A" : "#C2410C"}
          emissiveIntensity={selected ? 1.6 : 0.5}
          transparent
          opacity={selected ? 0.96 : 0.35}
        />
      </mesh>

      {selected && !reduced && (
        <mesh ref={pulseRef}>
          <sphereGeometry args={[0.032, 12, 12]} />
          <meshBasicMaterial color="#FFF7ED" />
        </mesh>
      )}

      {selected &&
        GATE_T.map((t, i) => {
          const p = curve.getPointAt(t);
          const on = gate === i;
          return (
            <mesh
              key={i}
              position={p}
              scale={on ? 1.35 : 0.9}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(c.id, i);
              }}
              onPointerOver={() => setCursor(true)}
              onPointerOut={() => setCursor(false)}
            >
              <boxGeometry args={[0.048, 0.048, 0.048]} />
              <meshStandardMaterial
                color={on ? "#FFFFFF" : "#FF6B1A"}
                emissive={on ? "#FF6B1A" : "#1864FF"}
                emissiveIntensity={on ? 1.8 : 0.9}
              />
            </mesh>
          );
        })}
    </group>
  );
}

function GlobeHub({
  name,
  lat,
  lon,
  label,
  active,
  onClick,
}: {
  name: string;
  lat: number;
  lon: number;
  label: string;
  active: boolean;
  onClick?: () => void;
}) {
  const pos = useMemo(() => latLonToVec3(lat, lon, GLOBE_R + 0.018), [lat, lon]);
  const labelPos = useMemo(() => latLonToVec3(lat, lon, GLOBE_R + 0.14), [lat, lon]);
  const markerRef = useRef<THREE.Mesh>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const worldVec = useMemo(() => new THREE.Vector3(), []);
  const globeCenter = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }) => {
    if (!markerRef.current || !badgeRef.current) return;
    markerRef.current.getWorldPosition(worldVec);
    if (markerRef.current.parent?.parent) {
      markerRef.current.parent.parent.getWorldPosition(globeCenter);
    }
    const normal = worldVec.clone().sub(globeCenter).normalize();
    const toCam = camera.position.clone().sub(worldVec).normalize();
    const facing = normal.dot(toCam);
    badgeRef.current.style.opacity = facing > 0.16 ? (active ? "1" : "0.78") : "0";
  });

  return (
    <group>
      <mesh
        ref={markerRef}
        position={pos}
        onClick={
          onClick
            ? (e) => {
                e.stopPropagation();
                onClick();
              }
            : undefined
        }
        onPointerOver={onClick ? () => setCursor(true) : undefined}
        onPointerOut={onClick ? () => setCursor(false) : undefined}
      >
        <sphereGeometry args={[active ? 0.036 : 0.025, 12, 12]} />
        <meshBasicMaterial color={active ? "#FF6B1A" : "#FB923C"} />
      </mesh>
      <SafeHtml position={labelPos} center style={{ pointerEvents: "none" }}>
        <span ref={badgeRef} className="globe-label" aria-label={name}>
          <span className="dot-orange" />
          {label}
        </span>
      </SafeHtml>
    </group>
  );
}

function FixedRotatingEarth({
  cid,
  gate,
  onSelect,
  reduced,
}: {
  cid: string;
  gate: number;
  onSelect: (id: string, g: number) => void;
  reduced: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);
  const current = CORRIDORS.find((c) => c.id === cid) ?? CORRIDORS[0];

  useFrame((_, delta) => {
    if (!reduced && spinRef.current) {
      spinRef.current.rotation.y += delta * 0.14;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      <RefinedLimbAtmosphere />

      {/* Continuously rotating sphere fixed at center of hero right column */}
      <group ref={spinRef} rotation={[0.16, -2.25, 0.06]}>
        <mesh>
          <sphereGeometry args={[GLOBE_R, 64, 64]} />
          <meshStandardMaterial color="#03060E" roughness={0.94} metalness={0.08} />
        </mesh>

        <GlobeDotsAndParticles reduced={reduced} />

        {Object.entries(GLOBE_COORDS).map(([name, info]) => {
          const isActive = current.hub === name || current.dest === name;
          const match = CORRIDORS.find((c) => c.hub === name || c.dest === name);
          return (
            <GlobeHub
              key={name}
              name={name}
              lat={info.lat}
              lon={info.lon}
              label={info.label}
              active={isActive}
              onClick={match ? () => onSelect(match.id, gate) : undefined}
            />
          );
        })}

        {CORRIDORS.map((c) => (
          <GlobeArc
            key={c.id}
            c={c}
            selected={c.id === cid}
            gate={gate}
            onSelect={onSelect}
            reduced={reduced}
          />
        ))}
      </group>
    </group>
  );
}

function HeroEarthCanvas({
  cid,
  gate,
  onSelect,
  reduced,
}: {
  cid: string;
  gate: number;
  onSelect: (id: string, g: number) => void;
  reduced: boolean;
}) {
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={reduced ? "demand" : "always"}
      camera={{ position: [0, 0.25, 5.8], fov: 38 }}
      aria-label="Continuously rotating 3D Earth showing PRAMAAN trade corridors"
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[-5, 4, 4]} intensity={1.05} color="#FED7AA" />
      <pointLight position={[3, -4, 4]} intensity={1.5} color="#1864FF" />
      <FixedRotatingEarth cid={cid} gate={gate} onSelect={onSelect} reduced={reduced} />
    </Canvas>
  );
}

function CorridorAtlas2D({
  cid,
  gate,
  onSelect,
}: {
  cid: string;
  gate: number;
  onSelect: (id: string, g: number) => void;
}) {
  const HUB_2D: Record<string, [number, number]> = {
    Tirupur: [155, 240],
    Mumbai: [130, 140],
    "Nhava Sheva": [168, 195],
  };
  const DEST_2D: Record<string, [number, number]> = {
    DE: [495, 88],
    AE: [380, 250],
    US: [500, 200],
  };
  const q = (a: number, c: number, b: number, t: number) =>
    (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;

  return (
    <svg viewBox="0 0 640 360" role="group" aria-label="Corridor atlas, 2D view" className="atlas-svg">
      <defs>
        <radialGradient id="earthFallback" cx="50%" cy="50%" r="48%">
          <stop offset="0%" stopColor="#1864FF" stopOpacity="0.28" />
          <stop offset="70%" stopColor="#050912" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#020408" stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="640" height="360" fill="url(#earthFallback)" />
      <circle cx="320" cy="180" r="138" fill="none" stroke="rgba(96,165,250,0.4)" strokeWidth="1.5" />
      {Object.entries(HUB_2D).map(([n, [x, y]]) => (
        <g key={n}>
          <circle cx={x} cy={y} r="6" fill="#020408" stroke="#FF6B1A" strokeWidth="1.8" />
          <text x={x} y={y + 20} textAnchor="middle" fill="#CBD5E1" fontSize="11" fontFamily="monospace">
            {n}
          </text>
        </g>
      ))}
      {Object.entries(DEST_2D).map(([n, [x, y]]) => (
        <g key={n}>
          <rect x={x - 16} y={y - 16} width="32" height="32" rx="6" fill="#020408" stroke="#60A5FA" />
          <text x={x} y={y + 4} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontFamily="monospace">
            {n}
          </text>
        </g>
      ))}
      {CORRIDORS.map((c) => {
        const [x1, y1] = HUB_2D[c.hub];
        const [x2, y2] = DEST_2D[c.dest];
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2 - 44;
        const sel = c.id === cid;
        return (
          <g key={c.id}>
            <path
              d={`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`}
              fill="none"
              stroke={sel ? "#FF6B1A" : "#3B82F6"}
              strokeWidth={sel ? 2.4 : 1.1}
              opacity={sel ? 1 : 0.35}
            />
            {sel &&
              GATE_T.map((t, i) => {
                const on = gate === i;
                return (
                  <rect
                    key={i}
                    x={q(x1, cx, x2, t) - 6}
                    y={q(y1, cy, y2, t) - 6}
                    width="12"
                    height="12"
                    rx="2"
                    fill={on ? "#FFFFFF" : "#FF6B1A"}
                    style={{ cursor: "pointer" }}
                    onClick={() => onSelect(c.id, i)}
                  />
                );
              })}
          </g>
        );
      })}
    </svg>
  );
}

// ---------- Act II: The Export Compliance Problem (Storytelling Section) ----------
function ProblemSection() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      id="problem"
      className={`band reveal ${visible ? "is-visible" : ""}`}
    >
      <div className="band-inner">
        <span className="watermark" aria-hidden="true">
          WHY VERIFY
        </span>

        <div className="sticky-split">
          <div className="sticky-col">
            <p className="eyebrow">
              <span className="eyebrow-line" />
              Why Verification Fails Today
            </p>
            <h2 className="section-title">
              Chatbots guess.
              <br />
              Customs holds.
            </h2>
            <p className="section-lede">
              Generic AI prototypes break down under domain scrutiny: they invent
              rebate rates, ignore notification effective windows, overlook
              statutory exclusions, and miss Invoice vs. Packing List mismatches
              until cargo reaches the port.
            </p>
          </div>

          <div className="narrative-stream">
            <div className="narrative-beat">
              <p className="beat-kicker">01 · Statutory Per-Unit Caps</p>
              <p className="beat-metric num">
                {STACK.capped}{" "}
                <span style={{ fontSize: "0.48em", color: "var(--ink-dim)" }}>
                  vs ₹4,00,000 uncapped illusion
                </span>
              </p>
              <p className="beat-body">
                Naive calculators multiply headline rates by ₹50,00,000 FOB and
                overstate entitlements. PRAMAAN enforces per-unit CBIC and Ministry
                of Textiles caps on 5,000 knit T-shirts—computing ₹1,69,000 RoSCTL
                + ₹60,000 AIR Drawback under Scheme Code 60.
              </p>
            </div>

            <div className="narrative-beat">
              <p className="beat-kicker">02 · Temporal Expiry Cliff</p>
              <p className="beat-metric num">2026-12-31</p>
              <p className="beat-body">
                RoSCTL and RoDTEP notifications expire on 31 December 2026. Every
                TradeGraph rule is filtered against the actual shipment date:
                evaluating {WINDOW.before} confirms active entitlements, while{" "}
                {WINDOW.after} immediately flags statutory expiry uncertainty.
              </p>
            </div>

            <div className="narrative-beat">
              <p className="beat-kicker">03 · Pre-Filing Document DNA</p>
              <p className="beat-metric num">72 → 96</p>
              <p className="beat-body">
                A Commercial Invoice showing 5,000 PCS / 1,250 kg against a Packing
                List showing 4,950 PCS / 1,238 kg with a missing origin declaration
                triggers ACTION REQUIRED before filing—and reconciles via a
                non-destructive draft.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- Act III: Corridor Verification ----------
function CorridorProofSection({
  cid,
  gate,
  onSelect,
}: {
  cid: string;
  gate: number;
  onSelect: (id: string, g: number) => void;
}) {
  const c = CORRIDORS.find((x) => x.id === cid) ?? CORRIDORS[0];
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      id="corridors"
      className={`band band-void reveal ${visible ? "is-visible" : ""}`}
    >
      <div className="band-inner">
        <span className="watermark" aria-hidden="true">
          CORRIDORS
        </span>

        <div className="sticky-split">
          <div className="sticky-col">
            <p className="eyebrow">
              <span className="eyebrow-line" />
              3 Products × 3 Destinations Seed Scope
            </p>
            <h2 className="section-title">
              Every product.
              <br />
              Every destination rule.
            </h2>
            <p className="section-lede">
              Choose an Indian export corridor and inspect the four deterministic
              compliance gates enforced before filing.
            </p>

            <div role="group" aria-label="Choose a corridor" className="chip-row">
              {CORRIDORS.map((x) => (
                <button
                  key={x.id}
                  className="chip-btn"
                  aria-pressed={x.id === cid}
                  onClick={() => onSelect(x.id, gate)}
                >
                  {x.hub} → {x.dest}
                </button>
              ))}
            </div>

            <ol className="gate-rail">
              {GATES.map((g, i) => (
                <li key={g}>
                  <button
                    className="gate-btn"
                    aria-pressed={i === gate}
                    onClick={() => onSelect(c.id, i)}
                  >
                    <span>{g}</span>
                    <span className="num" style={{ opacity: 0.7 }}>
                      0{i + 1}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <div className="corridor-detail" aria-live="polite">
            <p className="beat-kicker">
              Active Corridor · {c.hub} → {c.dest}
            </p>
            <h3 className="corridor-name">{c.goods}</h3>
            <p className="corridor-meta">
              ITC-HS {c.hs} · {GATES[gate]}
            </p>
            <p className="beat-body" style={{ marginBottom: "18px" }}>
              {GATE_TEXT[gate]}
            </p>
            <ul className="checks-list">
              {c.checks.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
            <p className="note-line">{c.note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- Act IV: Three Brains, One Rule (Preserved 3D Animation) ----------
function IntakeLayerGeo() {
  return (
    <group position={[0, 0.2, 0]}>
      {[-1.5, -1.1, -0.7].map((x, i) => (
        <mesh key={i} position={[x, 0.025 * i, 0]} rotation={[0, 0.12 * i, 0]}>
          <boxGeometry args={[0.9, 0.04, 1.3]} />
          <meshStandardMaterial color="#1E293B" />
          <Edges color="#FF6B1A" />
        </mesh>
      ))}
      <mesh position={[0.9, 0.05, 0.3]}>
        <boxGeometry args={[1.8, 0.08, 0.3]} />
        <meshStandardMaterial color="#FF6B1A" emissive="#FF6B1A" emissiveIntensity={0.75} />
      </mesh>
      <mesh position={[0.9, 0.05, -0.2]}>
        <boxGeometry args={[1.3, 0.08, 0.3]} />
        <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}

const BRAIN_NODES: [number, number][] = [
  [-1.5, -0.6],
  [-0.5, 0.5],
  [0.6, -0.5],
  [1.5, 0.6],
  [0, -1],
];
const BRAIN_EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [1, 4],
];

function GraphLayerGeo() {
  return (
    <group position={[0, 0.2, 0]}>
      {BRAIN_EDGES.map(([a, b], i) => (
        <Line
          key={i}
          color="#14B8A6"
          lineWidth={2.2}
          points={[
            [BRAIN_NODES[a][0], 0.05, BRAIN_NODES[a][1]],
            [BRAIN_NODES[b][0], 0.05, BRAIN_NODES[b][1]],
          ]}
        />
      ))}
      {BRAIN_NODES.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.09, z]}>
          <boxGeometry args={[0.28, 0.18, 0.28]} />
          <meshStandardMaterial color="#0F172A" />
          <Edges color="#2DD4BF" />
        </mesh>
      ))}
      <mesh position={[-0.9, 0.04, 1.15]}>
        <boxGeometry args={[1.6, 0.06, 0.16]} />
        <meshStandardMaterial color="#14B8A6" emissive="#0D9488" emissiveIntensity={0.7} />
      </mesh>
      <mesh position={[0.9, 0.04, 1.15]}>
        <boxGeometry args={[1, 0.06, 0.16]} />
        <meshStandardMaterial color="#FF6B1A" emissive="#FF6B1A" emissiveIntensity={0.65} />
      </mesh>
    </group>
  );
}

const CHOSEN_CELLS = new Set([1, 4, 7, 10, 13]);
function SolverLayerGeo() {
  return (
    <group position={[0, 0.2, 0]}>
      {Array.from({ length: 15 }, (_, i) => {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const isRed = i === 8;
        const isChosen = CHOSEN_CELLS.has(i);
        const color = isRed ? "#EF4444" : isChosen ? "#1864FF" : "#1E293B";
        return (
          <mesh key={i} position={[(col - 2) * 0.6, 0.055, (row - 1) * 0.6]}>
            <boxGeometry args={[0.42, 0.11, 0.42]} />
            <meshStandardMaterial
              color={color}
              emissive={isRed ? "#EF4444" : isChosen ? "#1864FF" : "#000000"}
              emissiveIntensity={isRed || isChosen ? 0.65 : 0}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function BrainLayer({
  i,
  active,
  any,
  reduced,
  onPick,
  children,
}: {
  i: number;
  active: boolean;
  any: boolean;
  reduced: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const target = (1 - i) * (any ? 1.72 : 1.05) + (active ? 0.22 : 0);
  const dim = any && !active;

  useFrame(() => {
    const o = g.current;
    if (!o) return;
    const d = target - o.position.y;
    if (reduced || Math.abs(d) < 0.003) {
      o.position.y = target;
      return;
    }
    o.position.y += d * 0.18;
    invalidate();
  });

  return (
    <group ref={g}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onPick();
        }}
        onPointerOver={() => setCursor(true)}
        onPointerOut={() => setCursor(false)}
      >
        <boxGeometry args={[4.4, 0.22, 3]} />
        <meshStandardMaterial
          color="#0B1222"
          metalness={0.35}
          roughness={0.5}
          transparent
          opacity={dim ? 0.32 : 0.96}
        />
        <Edges color={active ? BRAINS[i].accent : "#334155"} />
      </mesh>
      <mesh position={[0, 0, 1.52]}>
        <boxGeometry args={[4.4, 0.22, 0.06]} />
        <meshStandardMaterial
          color={BRAINS[i].accent}
          emissive={BRAINS[i].accent}
          emissiveIntensity={active ? 1.4 : 0.65}
        />
      </mesh>
      <group visible={!dim}>{children}</group>
    </group>
  );
}

function ThreeBrainsScene({
  step,
  onPick,
  reduced,
}: {
  step: number | null;
  onPick: (i: number) => void;
  reduced: boolean;
}) {
  const any = step !== null;
  const parts = [
    <IntakeLayerGeo key="a" />,
    <GraphLayerGeo key="b" />,
    <SolverLayerGeo key="c" />,
  ];
  return (
    <Canvas
      orthographic
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ position: [6.2, 5.2, 7.2], zoom: 60 }}
      aria-label="Exploded 3D stack of the three PRAMAAN layers"
    >
      <ambientLight intensity={0.95} />
      <directionalLight position={[4, 8, 5]} intensity={1.35} color="#E0E7FF" />
      <pointLight position={[-4, 2, -3]} intensity={1.1} color="#1864FF" />
      {parts.map((p, i) => (
        <BrainLayer
          key={i}
          i={i}
          active={step === i}
          any={any}
          reduced={reduced}
          onPick={() => onPick(i)}
        >
          {p}
        </BrainLayer>
      ))}
    </Canvas>
  );
}

function BrainsFlat({
  step,
  onPick,
}: {
  step: number | null;
  onPick: (i: number) => void;
}) {
  return (
    <div className="flat-stack">
      {BRAINS.map((b, i) => (
        <button
          key={b.id}
          aria-pressed={step === i}
          onClick={() => onPick(i)}
          style={{
            borderLeft: `4px solid ${b.accent}`,
            opacity: step === null || step === i ? 1 : 0.45,
          }}
        >
          {b.title}
        </button>
      ))}
    </div>
  );
}

function ThreeBrainsSection() {
  const cap = useSceneCapability();
  const [step, setStep] = useState<number | null>(null);
  const pick = (i: number) => setStep((s) => (s === i ? null : i));
  const flat = <BrainsFlat step={step} onPick={pick} />;
  const b = step === null ? null : BRAINS[step];
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      id="how-it-works"
      className={`band reveal ${visible ? "is-visible" : ""}`}
    >
      <div className="band-inner">
        <span className="watermark" aria-hidden="true">
          THREE BRAINS
        </span>
        <p className="eyebrow">
          <span className="eyebrow-line" />
          Core Architectural Rule
        </p>
        <h2 className="section-title">Three Brains, One Rule</h2>
        <p className="section-lede">
          The language model explains. The graph cites. The solver computes. Select
          a layer to separate it from the stack.
        </p>

        <div className="stage-split">
          <div className="stage-open">
            <div className="stage-caption">
              <span className="dot-orange" />
              Click any 3D layer to isolate
            </div>
            {cap?.webgl ? (
              <SceneBoundary fallback={flat}>
                <ThreeBrainsScene step={step} onPick={pick} reduced={cap.reduced} />
              </SceneBoundary>
            ) : (
              flat
            )}
          </div>

          <aside className="editorial-inspector" aria-live="polite">
            <div role="group" aria-label="Choose a layer" className="chip-row" style={{ margin: 0 }}>
              {BRAINS.map((x, i) => (
                <button
                  key={x.id}
                  className="chip-btn"
                  aria-pressed={step === i}
                  onClick={() => pick(i)}
                >
                  Layer {i + 1}
                </button>
              ))}
            </div>
            {b ? (
              <>
                <h3 className="display">{b.title}</h3>
                <ul className="checks-list">
                  {b.does.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                <ul className="never-list">
                  {b.never.map((d) => (
                    <li key={d}>Never: {d}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                All three layers are stacked. Pick one to see what it does and what
                it must never do.
              </p>
            )}
            <p className="note-line">
              The language model never computes a rupee payout. Historical
              snapshots stay untouched when a rule updates.
            </p>
          </aside>
        </div>
      </div>
    </section>
  );
}

// ---------- Act V: Document & Incentive Reconciliation (Preserved 3D Stage) ----------
const barLen = (v: number, max: number) => (1.8 * v) / max;

function ReconBar({
  z,
  w,
  color,
  emissive,
}: {
  z: number;
  w: number;
  color: string;
  emissive?: string;
}) {
  return (
    <mesh position={[-0.9 + w / 2, 0.11, z]}>
      <boxGeometry args={[w, 0.06, 0.3]} />
      <meshStandardMaterial
        color={color}
        emissive={emissive ?? color}
        emissiveIntensity={0.45}
      />
    </mesh>
  );
}

function ReconSheet({
  x,
  label,
  qty,
  kg,
  originOk,
  onClick,
}: {
  x: number;
  label: string;
  qty: number;
  kg: number;
  originOk: boolean;
  onClick?: () => void;
}) {
  return (
    <group
      position={[x, 0, 0]}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      onPointerOver={onClick ? () => setCursor(true) : undefined}
      onPointerOut={onClick ? () => setCursor(false) : undefined}
    >
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[2.4, 0.08, 3.2]} />
        <meshStandardMaterial color="#0B1222" metalness={0.25} roughness={0.6} />
        <Edges color={originOk ? "#1864FF" : "#FF6B1A"} />
      </mesh>
      <ReconBar z={-0.9} w={barLen(qty, INVOICE.qty)} color="#60A5FA" emissive="#1864FF" />
      <ReconBar z={0} w={barLen(kg, INVOICE.kg)} color="#93C5FD" emissive="#1864FF" />
      <ReconBar
        z={0.9}
        w={originOk ? 1.8 : 0.35}
        color={originOk ? "#14B8A6" : "#EF4444"}
      />
      <SafeHtml position={[0, 0.32, -1.9]} center style={{ pointerEvents: "none" }}>
        <span className="globe-label">{label}</span>
      </SafeHtml>
    </group>
  );
}

function ReconSlab({
  y,
  color,
  x = 0,
  opacity = 1,
}: {
  y: number;
  color: string;
  x?: number;
  opacity?: number;
}) {
  return (
    <mesh position={[x, y, 0]}>
      <boxGeometry args={[1.6, 0.5, 1.4]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.4}
        transparent
        opacity={opacity}
      />
      <Edges color="#E2E8F0" />
    </mesh>
  );
}

function ReconBenefit({
  forced,
  expired,
  onClick,
}: {
  forced: boolean;
  expired: boolean;
  onClick: () => void;
}) {
  return (
    <group
      position={[2.6, 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={() => setCursor(true)}
      onPointerOut={() => setCursor(false)}
    >
      {forced ? (
        <>
          <ReconSlab y={0.25} x={-1} color="#EF4444" />
          <ReconSlab y={0.25} x={1} color="#EF4444" />
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[0.1, 1.2, 1.6]} />
            <meshStandardMaterial color="#F8FAFC" />
          </mesh>
        </>
      ) : (
        <>
          <ReconSlab
            y={0.25}
            color={expired ? "#F59E0B" : "#14B8A6"}
            opacity={expired ? 0.65 : 1}
          />
          <ReconSlab y={0.8} color="#1864FF" />
          <mesh position={[0, 1.3, 0]}>
            <boxGeometry args={[1.9, 0.04, 1.7]} />
            <meshStandardMaterial
              color="#FF6B1A"
              emissive="#FF6B1A"
              emissiveIntensity={0.8}
              transparent
              opacity={0.75}
            />
          </mesh>
        </>
      )}
      <SafeHtml position={[0, 1.8, 0]} center style={{ pointerEvents: "none" }}>
        <span className="globe-label">
          {forced ? "INFEASIBLE" : expired ? "Recompute" : "BenefitIQ stack"}
        </span>
      </SafeHtml>
    </group>
  );
}

function ReconciliationScene({
  draft,
  forced,
  expired,
  score,
  onDraft,
  onForced,
  reduced,
}: {
  draft: boolean;
  forced: boolean;
  expired: boolean;
  score: number;
  onDraft: () => void;
  onForced: () => void;
  reduced: boolean;
}) {
  return (
    <Canvas
      orthographic
      dpr={[1, 2]}
      frameloop="demand"
      camera={{ position: [7, 7, 9], zoom: 48 }}
      aria-label="3D reconciliation of invoice, packing list and incentive stack"
    >
      <ambientLight intensity={0.95} />
      <directionalLight position={[5, 8, 4]} intensity={1.3} color="#E0E7FF" />
      <pointLight position={[0, 3, 2]} intensity={1.2} color="#1864FF" />
      <mesh position={[-0.3, -0.06, 0]}>
        <boxGeometry args={[11.5, 0.12, 6.8]} />
        <meshStandardMaterial color="#060A13" />
        <Edges color="#1E293B" />
      </mesh>
      <ReconSheet
        x={-4.3}
        label="Commercial Invoice"
        qty={INVOICE.qty}
        kg={INVOICE.kg}
        originOk
      />
      <ReconSheet
        x={-1.4}
        label={draft ? "Packing List (draft)" : "Packing List"}
        qty={draft ? INVOICE.qty : PACKING.qty}
        kg={draft ? INVOICE.kg : PACKING.kg}
        originOk={draft}
        onClick={onDraft}
      />
      <ReconBenefit forced={forced} expired={expired} onClick={onForced} />
      <mesh position={[-0.3, 0.04, 2.7]}>
        <boxGeometry args={[8, 0.08, 0.3]} />
        <meshStandardMaterial color="#1E293B" />
      </mesh>
      <mesh position={[-4.3 + 0.04 * score, 0.1, 2.7]}>
        <boxGeometry args={[0.08 * score, 0.08, 0.3]} />
        <meshStandardMaterial
          color={score >= 90 ? "#14B8A6" : "#FF6B1A"}
          emissive={score >= 90 ? "#14B8A6" : "#FF6B1A"}
          emissiveIntensity={0.6}
        />
      </mesh>
      <SafeHtml position={[3.9, 0.3, 2.7]} center style={{ pointerEvents: "none" }}>
        <span className="globe-label num">{score}</span>
      </SafeHtml>
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableDamping={!reduced}
        minPolarAngle={0.7}
        maxPolarAngle={1.2}
        minAzimuthAngle={-0.5}
        maxAzimuthAngle={0.9}
      />
    </Canvas>
  );
}

const fmt = (n: number) => n.toLocaleString("en-IN");

function ReconFlat({ score, forced }: { score: number; forced: boolean }) {
  return (
    <div className="flat-recon">
      <div className="gauge" role="img" aria-label={`Readiness ${score} of 100`}>
        <div
          style={{
            width: `${score}%`,
            background: score >= 90 ? "var(--teal)" : "var(--orange)",
          }}
        />
      </div>
      <p className="num" style={{ fontSize: "1.15rem", color: "#FFFFFF" }}>
        Readiness {score} / 100
      </p>
      <p style={{ color: "var(--ink-muted)" }}>
        {forced ? "Benefit stack: INFEASIBLE" : "Benefit stack: capped, feasible"}
      </p>
    </div>
  );
}

function Toggle({
  label,
  a,
  b,
  on,
  set,
}: {
  label: string;
  a: string;
  b: string;
  on: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} className="toggle-row">
      <span className="toggle-label">{label}</span>
      <button className="toggle-btn num" aria-pressed={!on} onClick={() => set(false)}>
        {a}
      </button>
      <button className="toggle-btn num" aria-pressed={on} onClick={() => set(true)}>
        {b}
      </button>
    </div>
  );
}

function ReconSection() {
  const cap = useSceneCapability();
  const [draft, setDraft] = useState(false);
  const [forced, setForced] = useState(false);
  const [expired, setExpired] = useState(false);
  const score = draft ? STACK.readiness.after : STACK.readiness.before;
  const status = draft ? "READY FOR APPROVAL" : "ACTION REQUIRED";
  const pl = draft ? INVOICE : PACKING;
  const flat = <ReconFlat score={score} forced={forced} />;
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      id="gates"
      className={`band band-void reveal ${visible ? "is-visible" : ""}`}
    >
      <div className="band-inner">
        <span className="watermark" aria-hidden="true">
          DOCUMENT DNA
        </span>
        <p className="eyebrow">
          <span className="eyebrow-line" />
          Live Pre-Filing Reconciliation
        </p>
        <h2 className="section-title">Document &amp; incentive reconciliation</h2>
        <p className="section-lede">
          Compare the Commercial Invoice with the Packing List, then see the legal
          incentive stack. Click a document or the stack in the scene, or use the
          controls.
        </p>

        <div className="stage-split">
          <div className="stage-open">
            <div className="stage-caption">
              <span className="dot-orange" />
              Click Packing List or BenefitIQ stack
            </div>
            {cap?.webgl ? (
              <SceneBoundary fallback={flat}>
                <ReconciliationScene
                  draft={draft}
                  forced={forced}
                  expired={expired}
                  score={score}
                  onDraft={() => setDraft((d) => !d)}
                  onForced={() => setForced((f) => !f)}
                  reduced={cap.reduced}
                />
              </SceneBoundary>
            ) : (
              flat
            )}
          </div>

          <aside className="editorial-inspector" aria-live="polite">
            <Toggle
              label="Packing List"
              a="Original"
              b="Draft fix"
              on={draft}
              set={setDraft}
            />
            <Toggle
              label="Schemes"
              a="Legal stack"
              b="Force RoSCTL + RoDTEP"
              on={forced}
              set={setForced}
            />
            <Toggle
              label="Shipment date"
              a={WINDOW.before}
              b={WINDOW.after}
              on={expired}
              set={setExpired}
            />

            <h3 className="display">
              Readiness <span className="num">{score}</span>
              <small style={{ color: draft ? "var(--teal)" : "var(--amber)" }}>
                {status}
              </small>
            </h3>

            <table className="recon-table">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Invoice</th>
                  <th>Packing List</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Quantity</td>
                  <td className="num">{fmt(INVOICE.qty)} PCS</td>
                  <td className="num">{fmt(pl.qty)} PCS</td>
                </tr>
                <tr>
                  <td>Gross weight</td>
                  <td className="num">{fmt(INVOICE.kg)} kg</td>
                  <td className="num">{fmt(pl.kg)} kg</td>
                </tr>
                <tr>
                  <td>Origin</td>
                  <td>{INVOICE.origin}</td>
                  <td>{draft ? "Present (draft)" : PACKING.origin}</td>
                </tr>
              </tbody>
            </table>

            {draft && (
              <p className="note-line" style={{ marginTop: 0 }}>
                The draft is non-destructive. The original Packing List (
                {fmt(PACKING.qty)} PCS, {PACKING.kg} kg, origin missing) is kept,
                and a reviewer approves any change.
              </p>
            )}

            {forced ? (
              <div className="recon-status bad">
                <strong className="num">INFEASIBLE</strong>: RoSCTL and RoDTEP
                cannot be claimed together under the exclusion rule in the loaded
                rule snapshot. The solver returns the rule and its citation. It
                does not pick a number.
              </div>
            ) : expired ? (
              <div className="recon-status warn">
                Demo case, shipment dated <span className="num">{WINDOW.after}</span>
                : a rule in this stack reaches the end of its validity window.
                CP-SAT re-runs on the new snapshot and the stack shows as pending
                recompute. The <span className="num">{WINDOW.before}</span>{" "}
                snapshot is unchanged.
              </div>
            ) : (
              <div className="recon-status ok">
                <strong className="num">{STACK.capped}</strong> capped stack,
                computed by CP-SAT with caps and exclusions applied.
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}

// ---------- Act VI: Passport Flow ----------
function WorkflowSection() {
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section
      ref={ref}
      id="workflow"
      className={`band reveal ${visible ? "is-visible" : ""}`}
    >
      <div className="band-inner">
        <span className="watermark" aria-hidden="true">
          PASSPORT FLOW
        </span>
        <p className="eyebrow">
          <span className="eyebrow-line" />
          From Intake to IMPEX Handoff
        </p>
        <h2 className="section-title">Passport flow</h2>
        <p className="section-lede">
          Five deterministic stages turn raw shipment inputs into an auditable
          Export Readiness Passport locked behind human sign-off.
        </p>

        <ol className="flow-rail">
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span className="flow-index num">0{i + 1}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </li>
          ))}
        </ol>

        <p className="note-line" style={{ borderTop: 0, paddingTop: 0 }}>
          Each action (confirm HS, run solver, approve, export) is tied to a role
          and written to an audit log. The demo runs offline on the bundled pilot
          data.
        </p>
      </div>
    </section>
  );
}

// ---------- Horizontal Navbar & Footer ----------
function Nav() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`topbar ${scrolled ? "is-scrolled" : ""}`}>
      <div className="nav-in">
        <a href="#top" className="brand">
          <span className="brand-mark" aria-hidden="true" />
          PRAMAAN
        </a>
        <nav aria-label="Primary sections" className="nav-links">
          {NAV_LINKS.map(([label, href]) =>
            href.startsWith("/") ? (
              <Link key={href} href={href}>
                {label}
              </Link>
            ) : (
              <a key={href} href={href}>
                {label}
              </a>
            )
          )}
        </nav>
        <div className="nav-actions">
          <Link href="/intake" className="pill pill-white pill-nav">
            Launch Cockpit
          </Link>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-in">
        <div className="footer-top">
          <div>
            <p className="eyebrow" style={{ marginBottom: "12px" }}>
              <span className="eyebrow-line" />
              PRAMAAN — Export Readiness Passport
            </p>
            <h2 className="footer-headline">Every export, proven.</h2>
          </div>
          <Link href="/intake" className="pill pill-white">
            Launch Passport Cockpit
          </Link>
        </div>

        <nav className="footer-links" aria-label="Cockpit workspaces">
          <Link href="/cockpit">Cockpit Overview</Link>
          <Link href="/intake">Smart Intake</Link>
          <Link href="/hs-intelligence">HS Intelligence</Link>
          <Link href="/tradegraph">TradeGraph</Link>
          <Link href="/benefitiq">BenefitIQ</Link>
          <Link href="/document-dna">Document DNA</Link>
          <Link href="/rulepulse">RulePulse</Link>
          <Link href="/passport">Passport</Link>
        </nav>

        <p className="footer-note">
          PRAMAAN is a hackathon decision-support prototype built for LogiTHON 3.0.
          It is not customs-certified and does not file anything. Verify all
          statutory rates, scheme eligibility and filings against official sources
          before you act.
        </p>
      </div>
    </footer>
  );
}

// ---------- Page Root ----------
export default function Page() {
  const cap = useSceneCapability();
  const [cid, setCid] = useState(CORRIDORS[0].id);
  const [gate, setGate] = useState(0);

  const select = (id: string, g: number) => {
    setCid(id);
    setGate(g);
  };

  useEffect(() => {
    return () => {
      document.body.style.cursor = "auto";
    };
  }, []);

  const fallbackGlobe = <CorridorAtlas2D cid={cid} gate={gate} onSelect={select} />;

  return (
    <div className="cosmos-shell">
      <style>{CSS}</style>
      <Nav />

      <main id="top">
        {/* Act I: Balanced 2-Column Hero + Uncropped Continuously Rotating 3D Earth */}
        <section className="hero">
          <div className="hero-grid">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="eyebrow-line" />
                Export Readiness Passport
              </p>
              <h1 className="hero-h1">
                Every
                <br />
                Export,
                <br />
                Proven.
              </h1>
              <p className="hero-lede">
                A person confirms the HS code. A rules graph returns the dated,
                cited rule. OR-Tools CP-SAT computes the incentive stack. You get
                an audit-ready Passport you can export for IMPEX.
              </p>
              <div className="cta-row">
                <Link href="/intake" className="pill pill-white">
                  Launch Passport Cockpit
                </Link>
                <a href="#problem" className="pill pill-outline">
                  Explore the Story
                </a>
              </div>
            </div>

            <div className="hero-globe-stage">
              {cap?.webgl ? (
                <SceneBoundary fallback={fallbackGlobe}>
                  <HeroEarthCanvas
                    cid={cid}
                    gate={gate}
                    onSelect={select}
                    reduced={cap.reduced}
                  />
                </SceneBoundary>
              ) : (
                fallbackGlobe
              )}
            </div>
          </div>
        </section>

        {/* Atmospheric Horizon Transition */}
        <div className="atmosphere-transition" aria-hidden="true" />

        {/* Act II: The Compliance Problem */}
        <ProblemSection />

        {/* Atmospheric Transition */}
        <div className="atmosphere-transition-reverse" aria-hidden="true" />

        {/* Act III: Corridor Verification */}
        <CorridorProofSection cid={cid} gate={gate} onSelect={select} />

        {/* Atmospheric Transition */}
        <div className="atmosphere-transition" aria-hidden="true" />

        {/* Act IV: Three Brains, One Rule */}
        <ThreeBrainsSection />

        {/* Atmospheric Transition */}
        <div className="atmosphere-transition-reverse" aria-hidden="true" />

        {/* Act V: Document & Incentive Reconciliation */}
        <ReconSection />

        {/* Atmospheric Transition */}
        <div className="atmosphere-transition" aria-hidden="true" />

        {/* Act VI: Passport Flow */}
        <WorkflowSection />
      </main>

      <Footer />
    </div>
  );
}
