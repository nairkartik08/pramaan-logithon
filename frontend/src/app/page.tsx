"use client";
// PRAMAAN landing page: single-file version. Put this at frontend/src/app/page.tsx
import Link from "next/link";
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

const CSS = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=JetBrains+Mono:wght@400;600&family=Space+Grotesk:wght@500;700&display=swap");
:root{
  --canvas:#F7F8FA; --card:#FFFFFF; --rule:#DCE1E8;
  --navy:#0F1E36; --teal:#0D7A6F; --amber:#D97706; --crimson:#DC2626;
  --font-display:"Space Grotesk",system-ui,sans-serif;
  --font-body:"Inter",system-ui,sans-serif;
  --font-mono:"JetBrains Mono",ui-monospace,monospace;
}
.num{font-family:var(--font-mono);font-variant-numeric:tabular-nums}
:focus-visible{outline:2px solid var(--teal);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
*{box-sizing:border-box}
body{margin:0;background:var(--canvas);color:var(--navy);font-family:var(--font-body)}
.display{font-family:var(--font-display);letter-spacing:-0.02em}
main{max-width:1200px;margin:0 auto;padding:48px 24px}
h1.display{font-size:clamp(2.4rem,6vw,4.4rem);margin:0 0 16px;line-height:1.05}
.lede{max-width:62ch;font-size:1.1rem;line-height:1.6;margin:0 0 32px}
.brains{margin-top:96px}
.brains h2{font-size:2rem;margin:0 0 8px}
.atlas{display:grid;grid-template-columns:minmax(0,3fr) minmax(260px,2fr);gap:24px;margin-top:24px}
.stage{background:var(--card);border:1px solid var(--rule);min-height:380px;height:440px;position:relative}
.stage canvas,.atlas-svg{width:100%;height:100%;display:block}
.inspector{background:var(--card);border:1px solid var(--rule);padding:20px;line-height:1.55}
.inspector h3{margin:12px 0 4px;font-size:1.3rem}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chips button,.gate-list button,.flat-stack button{font:inherit;font-size:.85rem;background:var(--card);color:var(--navy);border:1px solid var(--rule);padding:6px 10px;cursor:pointer}
.chips button[aria-pressed=true],.gate-list button[aria-pressed=true],.flat-stack button[aria-pressed=true]{background:var(--navy);color:#fff;border-color:var(--navy)}
.gate-list{list-style:none;padding:0;margin:12px 0;display:flex;flex-direction:column;gap:6px}
.gate-list button{width:100%;text-align:left}
.checks li{color:var(--teal)}
.never li{color:var(--crimson)}
.note{border-top:1px solid var(--rule);padding-top:10px;font-size:.9rem}
.atlas-label{font-family:var(--font-mono);font-size:11px;background:#fff;border:1px solid var(--rule);padding:1px 5px;white-space:nowrap}
.svg-label{font:11px var(--font-mono);fill:var(--navy)}
.svg-mono{font:600 12px var(--font-mono);fill:var(--navy)}
.flat-stack{display:flex;flex-direction:column;gap:10px;padding:24px;justify-content:center;height:100%}
.flat-stack button{text-align:left;padding:18px}
@media (max-width:820px){.atlas{grid-template-columns:1fr}.stage{height:340px}}
html{scroll-behavior:smooth;scroll-padding-top:72px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
.nav{position:sticky;top:0;z-index:10;background:var(--card);border-bottom:1px solid var(--rule)}
.nav-in{max-width:1200px;margin:0 auto;padding:12px 24px;display:flex;align-items:center;gap:24px}
.brand{font-weight:700;font-size:1.2rem;color:var(--navy);text-decoration:none;display:flex;align-items:center;gap:8px}
.mark{width:14px;height:14px;background:var(--teal);display:inline-block}
.nav-links{display:flex;gap:18px;flex:1}
.nav-links a{color:var(--navy);text-decoration:none;font-size:.92rem}
.nav-links a:hover{color:var(--teal)}
.nav-cta{display:flex;gap:8px}
.btn{font:inherit;font-size:.92rem;padding:10px 16px;text-decoration:none;border:1px solid var(--navy);display:inline-block}
.btn.solid{background:var(--navy);color:#fff}
.btn.ghost{background:var(--card);color:var(--navy)}
.btn:hover{border-color:var(--teal)}
.cta-row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:32px}
.recon,.workflow{margin-top:96px}
.recon h2,.workflow h2{font-size:2rem;margin:0 0 8px}
.toggle{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.toggle span{font-size:.85rem;min-width:92px}
.toggle button{font-size:.8rem;background:var(--card);color:var(--navy);border:1px solid var(--rule);padding:5px 9px;cursor:pointer}
.toggle button[aria-pressed=true]{background:var(--navy);color:#fff;border-color:var(--navy)}
.inspector h3 small{font:600 .75rem var(--font-body);color:var(--amber);margin-left:6px}
.recon-table{width:100%;border-collapse:collapse;font-size:.9rem;margin:8px 0}
.recon-table th,.recon-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--rule)}
.flat-recon{padding:24px}
.gauge{height:14px;background:var(--rule)}
.gauge div{height:100%}
.steps{list-style:none;padding:0;margin:24px 0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;border:1px solid var(--rule);background:var(--card)}
.steps li{padding:18px;border-right:1px solid var(--rule)}
.steps li:last-child{border-right:0}
.steps h3{font-size:1rem;margin:8px 0 6px}
.steps p{font-size:.88rem;line-height:1.5;margin:0}
.step-n{color:var(--teal);font-weight:600}
.footer{margin-top:96px;border-top:1px solid var(--rule);background:var(--card)}
.footer-in{max-width:1200px;margin:0 auto;padding:32px 24px}
.footer p{margin:6px 0}
.footer .note{max-width:75ch;border:0;padding:0}
@media (max-width:980px){.nav-links{display:none}.nav-in{justify-content:space-between}.steps{grid-template-columns:1fr}.steps li{border-right:0;border-bottom:1px solid var(--rule)}}
@media (max-width:560px){.nav-cta .ghost{display:none}}
`;

// ---------- data.ts ----------
// Pilot demo data only. No official URLs, no certification claims.
type Corridor = {
  id: string; hub: string; dest: "DE" | "AE" | "US"; hs: string; goods: string;
  checks: string[]; note: string;
};
const CORRIDORS: Corridor[] = [
  { id: "tirupur-de", hub: "Tirupur", dest: "DE", hs: "61091000", goods: "Cotton knit T-shirts",
    checks: ["HS confirmation by human", "Scheme Code 60 RoSCTL", "AIR Drawback stack"],
    note: "RoSCTL and AIR Drawback are evaluated together by CP-SAT, never by the LLM." },
  { id: "mumbai-us", hub: "Mumbai", dest: "US", hs: "62052000", goods: "Men's cotton shirts",
    checks: ["HS confirmation by human", "Temporal rule window", "Document DNA check"],
    note: "Rule validity is checked against the shipment date." },
  { id: "nhava-ae", hub: "Nhava Sheva", dest: "AE", hs: "08045020", goods: "Alphonso mangoes",
    checks: ["APEDA registration", "Phytosanitary certificate", "Document DNA check"],
    note: "Perishable corridor: agency checks come before incentives." },
  { id: "nhava-de", hub: "Nhava Sheva", dest: "DE", hs: "84191110", goods: "Solar water heaters",
    checks: ["HS confirmation by human", "Temporal rule window", "CP-SAT incentive stack"],
    note: "Stack is computed deterministically and cited." },
];
const GATES = ["HS Confirmation Gate", "Temporal Rule Window", "CP-SAT Incentive Stack", "Document DNA Check"] as const;
const WINDOW = { before: "2026-12-18", after: "2027-01-05" };
const STACK = { capped: "₹2,29,000", infeasible: "RoSCTL + RoDTEP", readiness: { before: 72, after: 96 } };
const INVOICE = { qty: 5000, kg: 1250, origin: "Present" };
const PACKING = { qty: 4950, kg: 1238, origin: "Missing" };

// ---------- brainsData.ts ----------
const BRAINS = [
  { id: "intake", title: "Layer 1: Intake & Grounded Explanation", accent: "#D97706",
    does: ["Reads unstructured prompts and PDFs", "Explains rules that were already retrieved, with their citations"],
    never: ["Calculates duties, incentives or rupee payouts", "Invents a regulation"] },
  { id: "graph", title: "Layer 2: Temporal TradeGraph & Citations", accent: "#0D7A6F",
    does: ["Returns the exact rule, its validity window and its official citation", "Keeps dated snapshots of every rule"],
    never: ["Overwrites a historical snapshot when a rule updates", "Answers without a source"] },
  { id: "solver", title: "Layer 3: OR-Tools CP-SAT & Document DNA", accent: "#0F1E36",
    does: ["Computes every incentive payout, cap and exclusion", "Scores Export Readiness", "Compares Invoice against Packing List"],
    never: ["Accepts a number from the language model"] },
] as const;

// ---------- SceneBoundary.tsx ----------
function useSceneCapability() {
  const [cap, setCap] = useState<{ webgl: boolean; reduced: boolean } | null>(null);
  useEffect(() => {
    let webgl = false;
    try {
      const c = document.createElement("canvas");
      webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch { webgl = false; }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCap({ webgl, reduced });
  }, []);
  return cap; // null during SSR / first paint -> render fallback
}

type P = { fallback: ReactNode; children: ReactNode };
class SceneBoundary extends Component<P, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn("3D scene disabled:", e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// ---------- CorridorAtlas.tsx ----------
type V = [number, number, number];
const HUBS: Record<string, V> = { Tirupur: [-4, 0, 2], Mumbai: [-4.4, 0, -0.4], "Nhava Sheva": [-3.6, 0, -1.4] };
const DESTS: Record<string, V> = { DE: [4, 0, -2.4], AE: [1.8, 0, 1.6], US: [4.4, 0, 2.4] };
const GATE_T = [0.2, 0.4, 0.6, 0.8];
const setCursor = (on: boolean) => { document.body.style.cursor = on ? "pointer" : "auto"; };

function Route({ c, selected, gate, onSelect }: {
  c: Corridor; selected: boolean; gate: number; onSelect: (id: string, g: number) => void;
}) {
  const a = HUBS[c.hub], b = DESTS[c.dest];
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(a[0], 0.35, a[2]),
    new THREE.Vector3((a[0] + b[0]) / 2, 1.3, (a[2] + b[2]) / 2),
    new THREE.Vector3(b[0], 0.35, b[2]),
  ]), [a, b]);
  const tube = useMemo(() => new THREE.TubeGeometry(curve, 48, selected ? 0.07 : 0.035, 8, false), [curve, selected]);
  useEffect(() => () => tube.dispose(), [tube]);
  return (
    <group>
      <mesh geometry={tube}
        onClick={(e) => { e.stopPropagation(); onSelect(c.id, gate); }}
        onPointerOver={() => setCursor(true)} onPointerOut={() => setCursor(false)}>
        <meshStandardMaterial color={selected ? "#0D7A6F" : "#9AA6B8"} transparent opacity={selected ? 1 : 0.55} />
      </mesh>
      {GATE_T.map((t, i) => {
        const p = curve.getPoint(t);
        const on = selected && gate === i;
        return (
          <mesh key={i} position={p} scale={on ? 1.35 : 1}
            onClick={(e) => { e.stopPropagation(); onSelect(c.id, i); }}
            onPointerOver={() => setCursor(true)} onPointerOut={() => setCursor(false)}>
            <boxGeometry args={[0.24, 0.24, 0.24]} />
            <meshStandardMaterial color={on ? "#D97706" : selected ? "#0F1E36" : "#B7C0CE"} />
          </mesh>
        );
      })}
    </group>
  );
}

function Block({ pos, size, label }: { pos: V; size: V; label: string }) {
  return (
    <group position={[pos[0], size[1] / 2, pos[2]]}>
      <mesh><boxGeometry args={size} /><meshStandardMaterial color="#FFFFFF" /><Edges color="#0F1E36" /></mesh>
      <Html position={[0, size[1] / 2 + 0.35, 0]} center style={{ pointerEvents: "none" }}>
        <span className="atlas-label">{label}</span>
      </Html>
    </group>
  );
}

function CorridorAtlas({ cid, gate, onSelect, reduced }: {
  cid: string; gate: number; onSelect: (id: string, g: number) => void; reduced: boolean;
}) {
  return (
    <Canvas orthographic dpr={[1, 2]} frameloop="demand" camera={{ position: [7, 7, 9], zoom: 52 }}
      aria-label="3D corridor atlas from Indian export hubs to Germany, UAE and USA">
      <ambientLight intensity={1.1} />
      <directionalLight position={[5, 8, 4]} intensity={1.2} />
      <mesh position={[0, -0.06, 0]}><boxGeometry args={[12, 0.12, 7.5]} /><meshStandardMaterial color="#F7F8FA" /><Edges color="#DCE1E8" /></mesh>
      <mesh position={[-4.1, 0.05, 0.3]}><boxGeometry args={[2.4, 0.1, 4.6]} /><meshStandardMaterial color="#E8ECF2" /></mesh>
      {Object.entries(HUBS).map(([n, p]) => <Block key={n} pos={p} size={[0.7, 0.35, 0.7]} label={n} />)}
      {Object.entries(DESTS).map(([n, p]) => <Block key={n} pos={p} size={[0.9, 0.5, 0.9]} label={n} />)}
      {CORRIDORS.map((c) => <Route key={c.id} c={c} selected={c.id === cid} gate={gate} onSelect={onSelect} />)}
      <OrbitControls enableZoom={false} enablePan={false} enableDamping={!reduced}
        minPolarAngle={0.7} maxPolarAngle={1.2} minAzimuthAngle={-0.5} maxAzimuthAngle={0.9} />
    </Canvas>
  );
}

// ---------- CorridorAtlas2D.tsx ----------
const HUB: Record<string, [number, number]> = { Tirupur: [80, 260], Mumbai: [60, 120], "Nhava Sheva": [100, 190] };
const DEST: Record<string, [number, number]> = { DE: [560, 70], AE: [400, 275], US: [560, 215] };

function q(a: number, c: number, b: number, t: number) { return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b; }

function CorridorAtlas2D({ cid, gate, onSelect }: {
  cid: string; gate: number; onSelect: (id: string, g: number) => void;
}) {
  return (
    <svg viewBox="0 0 640 340" role="group" aria-label="Corridor atlas, 2D view" className="atlas-svg">
      <rect x="1" y="1" width="638" height="338" fill="#F7F8FA" stroke="#DCE1E8" />
      {Object.entries(HUB).map(([n, [x, y]]) => (
        <g key={n}><rect x={x - 14} y={y - 14} width="28" height="28" fill="#fff" stroke="#0F1E36" />
          <text x={x} y={y + 32} textAnchor="middle" className="svg-label">{n}</text></g>
      ))}
      {Object.entries(DEST).map(([n, [x, y]]) => (
        <g key={n}><rect x={x - 18} y={y - 18} width="36" height="36" fill="#fff" stroke="#0F1E36" />
          <text x={x} y={y + 5} textAnchor="middle" className="svg-mono">{n}</text></g>
      ))}
      {CORRIDORS.map((c) => {
        const [x1, y1] = HUB[c.hub], [x2, y2] = DEST[c.dest];
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 - 50, sel = c.id === cid;
        return (
          <g key={c.id}>
            <path d={`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`} fill="none"
              stroke={sel ? "#0D7A6F" : "#9AA6B8"} strokeWidth={sel ? 3 : 1.5} opacity={sel ? 1 : 0.7} />
            {GATE_T.map((t, i) => {
              const on = sel && gate === i;
              return (
                <rect key={i} x={q(x1, cx, x2, t) - 7} y={q(y1, cy, y2, t) - 7} width="14" height="14"
                  fill={on ? "#D97706" : sel ? "#0F1E36" : "#B7C0CE"} tabIndex={0} role="button"
                  aria-label={`${c.hub} to ${c.dest}: ${GATES[i]}`} style={{ cursor: "pointer" }}
                  onClick={() => onSelect(c.id, i)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(c.id, i); } }} />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

// ---------- Inspector.tsx ----------
const GATE_TEXT = [
  "A person confirms the HS code. The AI suggests candidates; it never decides.",
  `Each rule is matched to its validity window. A shipment dated ${WINDOW.before} and one dated ${WINDOW.after} can meet different rules.`,
  "OR-Tools CP-SAT computes the incentive stack, caps and exclusions. The language model never produces a rupee figure.",
  "The Commercial Invoice and Packing List are compared field by field before approval.",
];

function Inspector({ cid, gate, onSelect }: {
  cid: string; gate: number; onSelect: (id: string, g: number) => void;
}) {
  const c = CORRIDORS.find((x) => x.id === cid) ?? CORRIDORS[0];
  return (
    <aside className="inspector" aria-live="polite">
      <div role="group" aria-label="Choose a corridor" className="chips">
        {CORRIDORS.map((x) => (
          <button key={x.id} aria-pressed={x.id === cid} onClick={() => onSelect(x.id, gate)}>
            {x.hub} to {x.dest}
          </button>
        ))}
      </div>
      <h3 className="display">{c.goods}</h3>
      <p className="num">HS {c.hs} · {c.hub} → {c.dest}</p>
      <ol className="gate-list">
        {GATES.map((g, i) => (
          <li key={g}>
            <button aria-pressed={i === gate} onClick={() => onSelect(c.id, i)}>{g}</button>
          </li>
        ))}
      </ol>
      <p>{GATE_TEXT[gate]}</p>
      <ul className="checks">{c.checks.map((k) => <li key={k}>{k}</li>)}</ul>
      <p className="note">{c.note}</p>
    </aside>
  );
}

// ---------- HeroAtlas.tsx ----------
function HeroAtlas() {
  const cap = useSceneCapability();
  const [cid, setCid] = useState(CORRIDORS[0].id);
  const [gate, setGate] = useState(0);
  const select = (id: string, g: number) => { setCid(id); setGate(g); };
  const flat = <CorridorAtlas2D cid={cid} gate={gate} onSelect={select} />;
  return (
    <div className="atlas">
      <div className="stage">
        {cap?.webgl ? (
          <SceneBoundary fallback={flat}>
            <CorridorAtlas cid={cid} gate={gate} onSelect={select} reduced={cap.reduced} />
          </SceneBoundary>
        ) : flat}
      </div>
      <Inspector cid={cid} gate={gate} onSelect={select} />
    </div>
  );
}

// ---------- ThreeBrainsScene.tsx ----------
function Intake() {
  return (
    <group position={[0, 0.2, 0]}>
      {[-1.5, -1.1, -0.7].map((x, i) => (
        <mesh key={i} position={[x, 0.02 * i, 0]} rotation={[0, 0.12 * i, 0]}>
          <boxGeometry args={[0.9, 0.03, 1.3]} /><meshStandardMaterial color="#fff" /><Edges color="#0F1E36" />
        </mesh>
      ))}
      <mesh position={[0.9, 0.04, 0.3]}><boxGeometry args={[1.8, 0.07, 0.3]} /><meshStandardMaterial color="#D97706" /></mesh>
      <mesh position={[0.9, 0.04, -0.2]}><boxGeometry args={[1.3, 0.07, 0.3]} /><meshStandardMaterial color="#F3C98B" /></mesh>
    </group>
  );
}

const NODES: [number, number][] = [[-1.5, -0.6], [-0.5, 0.5], [0.6, -0.5], [1.5, 0.6], [0, -1]];
const EDGES: [number, number][] = [[0, 1], [1, 2], [2, 3], [1, 4]];
function Graph() {
  return (
    <group position={[0, 0.2, 0]}>
      {EDGES.map(([a, b], i) => (
        <Line key={i} color="#0D7A6F" lineWidth={2}
          points={[[NODES[a][0], 0.05, NODES[a][1]], [NODES[b][0], 0.05, NODES[b][1]]]} />
      ))}
      {NODES.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.08, z]}><boxGeometry args={[0.26, 0.16, 0.26]} /><meshStandardMaterial color="#fff" /><Edges color="#0D7A6F" /></mesh>
      ))}
      <mesh position={[-0.9, 0.03, 1.15]}><boxGeometry args={[1.6, 0.06, 0.16]} /><meshStandardMaterial color="#0D7A6F" /></mesh>
      <mesh position={[0.9, 0.03, 1.15]}><boxGeometry args={[1, 0.06, 0.16]} /><meshStandardMaterial color="#D97706" /></mesh>
    </group>
  );
}

const CHOSEN = new Set([1, 4, 7, 10, 13]);
function Solver() {
  return (
    <group position={[0, 0.2, 0]}>
      {Array.from({ length: 15 }, (_, i) => {
        const col = i % 5, row = Math.floor(i / 5);
        const color = i === 8 ? "#DC2626" : CHOSEN.has(i) ? "#0D7A6F" : "#DCE1E8";
        return (
          <mesh key={i} position={[(col - 2) * 0.6, 0.05, (row - 1) * 0.6]}>
            <boxGeometry args={[0.42, 0.1, 0.42]} /><meshStandardMaterial color={color} />
          </mesh>
        );
      })}
    </group>
  );
}

function Layer({ i, active, any, reduced, onPick, children }: {
  i: number; active: boolean; any: boolean; reduced: boolean; onPick: () => void; children: ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const target = (1 - i) * (any ? 1.7 : 1.05) + (active ? 0.2 : 0);
  const dim = any && !active;
  useFrame(() => {
    const o = g.current; if (!o) return;
    const d = target - o.position.y;
    if (reduced || Math.abs(d) < 0.003) { o.position.y = target; return; }
    o.position.y += d * 0.18; invalidate();
  });
  return (
    <group ref={g}>
      <mesh onClick={(e) => { e.stopPropagation(); onPick(); }}
        onPointerOver={() => setCursor(true)} onPointerOut={() => setCursor(false)}>
        <boxGeometry args={[4.4, 0.22, 3]} />
        <meshStandardMaterial color="#fff" transparent opacity={dim ? 0.45 : 1} />
        <Edges color="#0F1E36" />
      </mesh>
      <mesh position={[0, 0, 1.52]}><boxGeometry args={[4.4, 0.22, 0.06]} /><meshStandardMaterial color={BRAINS[i].accent} /></mesh>
      <group visible={!dim}>{children}</group>
    </group>
  );
}

function ThreeBrainsScene({ step, onPick, reduced }: {
  step: number | null; onPick: (i: number) => void; reduced: boolean;
}) {
  const any = step !== null;
  const parts = [<Intake key="a" />, <Graph key="b" />, <Solver key="c" />];
  return (
    <Canvas orthographic dpr={[1, 2]} frameloop="demand" camera={{ position: [6, 5, 7], zoom: 62 }}
      aria-label="Exploded 3D stack of the three PRAMAAN layers">
      <ambientLight intensity={1.1} />
      <directionalLight position={[4, 8, 5]} intensity={1.2} />
      {parts.map((p, i) => (
        <Layer key={i} i={i} active={step === i} any={any} reduced={reduced} onPick={() => onPick(i)}>{p}</Layer>
      ))}
    </Canvas>
  );
}

// ---------- ThreeBrainsStack.tsx ----------
function BrainsFlat({ step, onPick }: { step: number | null; onPick: (i: number) => void }) {
  return (
    <div className="flat-stack">
      {BRAINS.map((b, i) => (
        <button key={b.id} aria-pressed={step === i} onClick={() => onPick(i)}
          style={{ borderLeft: `6px solid ${b.accent}`, opacity: step === null || step === i ? 1 : 0.45 }}>
          {b.title}
        </button>
      ))}
    </div>
  );
}

function ThreeBrainsStack() {
  const cap = useSceneCapability();
  const [step, setStep] = useState<number | null>(null);
  const pick = (i: number) => setStep((s) => (s === i ? null : i));
  const flat = <BrainsFlat step={step} onPick={pick} />;
  const b = step === null ? null : BRAINS[step];
  return (
    <section id="how-it-works" className="brains">
      <h2 className="display">Three Brains, One Rule</h2>
      <p>The language model explains. The graph cites. The solver computes. Select a layer to separate it from the stack.</p>
      <div className="atlas">
        <div className="stage">
          {cap?.webgl ? (
            <SceneBoundary fallback={flat}><ThreeBrainsScene step={step} onPick={pick} reduced={cap.reduced} /></SceneBoundary>
          ) : flat}
        </div>
        <aside className="inspector" aria-live="polite">
          <div role="group" aria-label="Choose a layer" className="chips">
            {BRAINS.map((x, i) => (
              <button key={x.id} aria-pressed={step === i} onClick={() => pick(i)}>Layer {i + 1}</button>
            ))}
          </div>
          {b ? (
            <>
              <h3 className="display">{b.title}</h3>
              <ul className="checks">{b.does.map((d) => <li key={d}>{d}</li>)}</ul>
              <ul className="never">{b.never.map((d) => <li key={d}>Never: {d}</li>)}</ul>
            </>
          ) : <p>All three layers are stacked. Pick one to see what it does and what it must never do.</p>}
          <p className="note">The language model never computes a rupee payout. Historical snapshots stay untouched when a rule updates.</p>
        </aside>
      </div>
    </section>
  );
}

// ---------- ReconciliationScene.tsx ----------
const len = (v: number, max: number) => (1.8 * v) / max;

function Bar({ z, w, color }: { z: number; w: number; color: string }) {
  return (
    <mesh position={[-0.9 + w / 2, 0.11, z]}>
      <boxGeometry args={[w, 0.06, 0.3]} /><meshStandardMaterial color={color} />
    </mesh>
  );
}

function Sheet({ x, label, qty, kg, originOk, onClick }: {
  x: number; label: string; qty: number; kg: number; originOk: boolean; onClick?: () => void;
}) {
  return (
    <group position={[x, 0, 0]}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onPointerOver={onClick ? () => setCursor(true) : undefined}
      onPointerOut={onClick ? () => setCursor(false) : undefined}>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[2.4, 0.08, 3.2]} /><meshStandardMaterial color="#fff" /><Edges color="#0F1E36" />
      </mesh>
      <Bar z={-0.9} w={len(qty, INVOICE.qty)} color="#0F1E36" />
      <Bar z={0} w={len(kg, INVOICE.kg)} color="#0F1E36" />
      <Bar z={0.9} w={originOk ? 1.8 : 0.35} color={originOk ? "#0D7A6F" : "#DC2626"} />
      <Html position={[0, 0.3, -1.9]} center style={{ pointerEvents: "none" }}><span className="atlas-label">{label}</span></Html>
    </group>
  );
}

function Slab({ y, color, x = 0, opacity = 1 }: { y: number; color: string; x?: number; opacity?: number }) {
  return (
    <mesh position={[x, y, 0]}>
      <boxGeometry args={[1.6, 0.5, 1.4]} /><meshStandardMaterial color={color} transparent opacity={opacity} /><Edges color="#0F1E36" />
    </mesh>
  );
}

function Benefit({ forced, expired, onClick }: { forced: boolean; expired: boolean; onClick: () => void }) {
  return (
    <group position={[2.6, 0, 0]}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerOver={() => setCursor(true)} onPointerOut={() => setCursor(false)}>
      {forced ? (
        <>
          <Slab y={0.25} x={-1} color="#DC2626" />
          <Slab y={0.25} x={1} color="#DC2626" />
          <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.1, 1.2, 1.6]} /><meshStandardMaterial color="#0F1E36" /></mesh>
        </>
      ) : (
        <>
          <Slab y={0.25} color={expired ? "#D97706" : "#0D7A6F"} opacity={expired ? 0.6 : 1} />
          <Slab y={0.8} color="#0D7A6F" />
          <mesh position={[0, 1.3, 0]}><boxGeometry args={[1.9, 0.04, 1.7]} /><meshStandardMaterial color="#D97706" transparent opacity={0.55} /></mesh>
        </>
      )}
      <Html position={[0, 1.8, 0]} center style={{ pointerEvents: "none" }}>
        <span className="atlas-label">{forced ? "INFEASIBLE" : expired ? "Recompute" : "BenefitIQ stack"}</span>
      </Html>
    </group>
  );
}

function ReconciliationScene({ draft, forced, expired, score, onDraft, onForced, reduced }: {
  draft: boolean; forced: boolean; expired: boolean; score: number;
  onDraft: () => void; onForced: () => void; reduced: boolean;
}) {
  return (
    <Canvas orthographic dpr={[1, 2]} frameloop="demand" camera={{ position: [7, 7, 9], zoom: 48 }}
      aria-label="3D reconciliation of invoice, packing list and incentive stack">
      <ambientLight intensity={1.1} />
      <directionalLight position={[5, 8, 4]} intensity={1.2} />
      <mesh position={[-0.3, -0.06, 0]}><boxGeometry args={[11.5, 0.12, 6.8]} /><meshStandardMaterial color="#F7F8FA" /><Edges color="#DCE1E8" /></mesh>
      <Sheet x={-4.3} label="Commercial Invoice" qty={INVOICE.qty} kg={INVOICE.kg} originOk />
      <Sheet x={-1.4} label={draft ? "Packing List (draft)" : "Packing List"}
        qty={draft ? INVOICE.qty : PACKING.qty} kg={draft ? INVOICE.kg : PACKING.kg} originOk={draft} onClick={onDraft} />
      <Benefit forced={forced} expired={expired} onClick={onForced} />
      <mesh position={[-0.3, 0.04, 2.7]}><boxGeometry args={[8, 0.08, 0.3]} /><meshStandardMaterial color="#DCE1E8" /></mesh>
      <mesh position={[-4.3 + 0.04 * score, 0.1, 2.7]}>
        <boxGeometry args={[0.08 * score, 0.08, 0.3]} /><meshStandardMaterial color={score >= 90 ? "#0D7A6F" : "#D97706"} />
      </mesh>
      <Html position={[3.9, 0.3, 2.7]} center style={{ pointerEvents: "none" }}><span className="atlas-label num">{score}</span></Html>
      <OrbitControls enableZoom={false} enablePan={false} enableDamping={!reduced}
        minPolarAngle={0.7} maxPolarAngle={1.2} minAzimuthAngle={-0.5} maxAzimuthAngle={0.9} />
    </Canvas>
  );
}

// ---------- ReconStage.tsx ----------
const fmt = (n: number) => n.toLocaleString("en-IN");

function ReconFlat({ score, forced }: { score: number; forced: boolean }) {
  return (
    <div className="flat-recon">
      <div className="gauge" role="img" aria-label={`Readiness ${score} of 100`}>
        <div style={{ width: `${score}%`, background: score >= 90 ? "var(--teal)" : "var(--amber)" }} />
      </div>
      <p className="num">Readiness {score} / 100</p>
      <p>{forced ? "Benefit stack: INFEASIBLE" : "Benefit stack: capped, feasible"}</p>
    </div>
  );
}

function Toggle({ label, a, b, on, set }: { label: string; a: string; b: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div role="group" aria-label={label} className="toggle">
      <span>{label}</span>
      <button className="num" aria-pressed={!on} onClick={() => set(false)}>{a}</button>
      <button className="num" aria-pressed={on} onClick={() => set(true)}>{b}</button>
    </div>
  );
}

function ReconStage() {
  const cap = useSceneCapability();
  const [draft, setDraft] = useState(false);
  const [forced, setForced] = useState(false);
  const [expired, setExpired] = useState(false);
  const score = draft ? STACK.readiness.after : STACK.readiness.before;
  const status = draft ? "READY FOR APPROVAL" : "ACTION REQUIRED";
  const pl = draft ? INVOICE : PACKING;
  const flat = <ReconFlat score={score} forced={forced} />;
  return (
    <section id="gates" className="recon">
      <h2 className="display">Document and incentive reconciliation</h2>
      <p>Compare the Commercial Invoice with the Packing List, then see the legal incentive stack. Click a document or the stack in the scene, or use the controls.</p>
      <div className="atlas">
        <div className="stage">
          {cap?.webgl ? (
            <SceneBoundary fallback={flat}>
              <ReconciliationScene draft={draft} forced={forced} expired={expired} score={score}
                onDraft={() => setDraft((d) => !d)} onForced={() => setForced((f) => !f)} reduced={cap.reduced} />
            </SceneBoundary>
          ) : flat}
        </div>
        <aside className="inspector" aria-live="polite">
          <Toggle label="Packing List" a="Original" b="Draft fix" on={draft} set={setDraft} />
          <Toggle label="Schemes" a="Legal stack" b="Force RoSCTL + RoDTEP" on={forced} set={setForced} />
          <Toggle label="Shipment date" a={WINDOW.before} b={WINDOW.after} on={expired} set={setExpired} />

          <h3 className="display">Readiness <span className="num">{score}</span> <small>{status}</small></h3>
          <table className="recon-table">
            <thead><tr><th>Field</th><th>Invoice</th><th>Packing List</th></tr></thead>
            <tbody>
              <tr><td>Quantity</td><td className="num">{fmt(INVOICE.qty)} PCS</td><td className="num">{fmt(pl.qty)} PCS</td></tr>
              <tr><td>Gross weight</td><td className="num">{fmt(INVOICE.kg)} kg</td><td className="num">{fmt(pl.kg)} kg</td></tr>
              <tr><td>Origin</td><td>{INVOICE.origin}</td><td>{draft ? "Present (draft)" : PACKING.origin}</td></tr>
            </tbody>
          </table>
          {draft && <p className="note">The draft is non-destructive. The original Packing List ({fmt(PACKING.qty)} PCS, {PACKING.kg} kg, origin missing) is kept, and a reviewer approves any change.</p>}

          {forced ? (
            <p className="never"><strong className="num">INFEASIBLE</strong>: RoSCTL and RoDTEP cannot be claimed together under the exclusion rule in the loaded rule snapshot. The solver returns the rule and its citation. It does not pick a number.</p>
          ) : expired ? (
            <p className="note">Demo case, shipment dated <span className="num">{WINDOW.after}</span>: a rule in this stack reaches the end of its validity window. CP-SAT re-runs on the new snapshot and the stack shows as pending recompute. The <span className="num">{WINDOW.before}</span> snapshot is unchanged.</p>
          ) : (
            <p className="checks"><strong className="num">{STACK.capped}</strong> capped stack, computed by CP-SAT with caps and exclusions applied.</p>
          )}
        </aside>
      </div>
    </section>
  );
}

// ---------- Nav.tsx ----------
const LINKS = [
  ["How It Works", "#how-it-works"], ["Corridors", "#corridors"],
  ["Compliance Gates", "#gates"], ["Passport Flow", "#workflow"],
] as const;

function Nav() {
  return (
    <header className="nav">
      <div className="nav-in">
        <a href="#top" className="brand display"><span className="mark" aria-hidden="true" />PRAMAAN</a>
        <nav aria-label="Sections" className="nav-links">
          {LINKS.map(([t, h]) => <a key={h} href={h}>{t}</a>)}
        </nav>
        <div className="nav-cta">
          <a href="#corridors" className="btn ghost">Explore Demo Scenarios</a>
          <Link href="/intake" className="btn solid">Launch Passport Cockpit</Link>
        </div>
      </div>
    </header>
  );
}

// ---------- WorkflowStrip.tsx ----------
const STEPS = [
  ["Smart Intake & HS Gate", "Prompts and PDFs are read. A person confirms the HS code."],
  ["Temporal TradeGraph", "Rules are matched to the shipment date, with citations."],
  ["BenefitIQ CP-SAT", "The solver computes the stack, caps and exclusions."],
  ["Document DNA (72 -> 96)", "Invoice and Packing List differences are found and fixed as a draft."],
  ["Reviewer Approval & IMPEX Export", "A reviewer approves. The Passport exports for IMPEX."],
] as const;

function WorkflowStrip() {
  return (
    <section id="workflow" className="workflow">
      <h2 className="display">Passport flow</h2>
      <ol className="steps">
        {STEPS.map(([t, d], i) => (
          <li key={t}><span className="num step-n">{i + 1}</span><h3 className="display">{t}</h3><p>{d}</p></li>
        ))}
      </ol>
      <p className="note">Each action (confirm HS, run solver, approve, export) is tied to a role and written to an audit log. The demo runs offline on the bundled pilot data.</p>
    </section>
  );
}

// ---------- Footer.tsx ----------
function Footer() {
  return (
    <footer className="footer">
      <div className="footer-in">
        <strong className="display">PRAMAAN</strong>
        <p>Every export, proven.</p>
        <p className="note">
          PRAMAAN is a hackathon decision-support prototype built for LogiTHON 3.0. It is not customs-certified and
          does not file anything. Verify all statutory rates, scheme eligibility and filings against official sources
          before you act.
        </p>
      </div>
    </footer>
  );
}

// ---------- page.tsx ----------
export default function Page() {
  return (
    <>
      <style>{CSS}</style>
      <Nav />
      <main id="top">
        <section className="hero" id="corridors">
          <h1 className="display">Every export, proven.</h1>
          <p className="lede">
            A person confirms the HS code. A rules graph returns the dated, cited rule. OR-Tools CP-SAT computes
            the incentive stack. You get an audit-ready Passport you can export for IMPEX.
          </p>
          <div className="cta-row">
            <Link href="/intake" className="btn solid">Launch Passport Cockpit</Link>
            <a href="#gates" className="btn ghost">Explore Demo Scenarios</a>
          </div>
          <HeroAtlas />
        </section>
        <ThreeBrainsStack />
        <ReconStage />
        <WorkflowStrip />
      </main>
      <Footer />
    </>
  );
}
