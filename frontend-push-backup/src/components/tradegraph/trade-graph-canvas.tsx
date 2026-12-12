"use client";

import React, { useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, GitBranch } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ExtendedTradeGraphResponse } from "@/lib/tradegraph-mock";

interface TradeNodeData extends Record<string, unknown> {
  label: string;
  sublabel?: string;
  status?: "active" | "expired";
  rule_id?: string;
  selected?: boolean;
}

function HSCodeNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[165px] rounded-xl border border-[#1864FF] bg-[#081229] px-3.5 py-2.5 shadow-[0_0_24px_rgba(24,100,255,0.28)]">
      <div className="font-mono text-[10px] uppercase tracking-wider text-blue-300">
        HSCode Node
      </div>
      <div className="mt-0.5 font-mono text-sm font-bold text-white">
        {data.label}
      </div>
      {data.sublabel && (
        <div className="mt-0.5 text-[11px] text-slate-300">{data.sublabel}</div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-0 !bg-[#60A5FA]"
      />
    </div>
  );
}

function RateRuleNode({ data }: NodeProps<Node<TradeNodeData>>) {
  const isExpired = data.status === "expired";
  return (
    <div
      className={`min-w-[205px] rounded-xl border px-3.5 py-2.5 transition-all ${
        isExpired
          ? "border-red-500/50 bg-[#1B0B11] opacity-80"
          : data.selected
          ? "border-[#FF6B1A] bg-[#1D120B] shadow-[0_0_24px_rgba(255,107,26,0.3)]"
          : "border-teal-500/45 bg-[#06181A]"
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-0 !bg-[#FF6B1A]"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={`font-mono text-[10px] uppercase tracking-wider ${
            isExpired ? "text-red-300" : "text-teal-300"
          }`}
        >
          {isExpired ? "Expired Rule" : "Active RateRule"}
        </span>
      </div>
      <div className="mt-0.5 text-xs font-bold text-white">{data.label}</div>
      {data.sublabel && (
        <div className="mt-0.5 font-mono text-[11px] text-slate-300">
          {data.sublabel}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-0 !bg-teal-400"
      />
    </div>
  );
}

function DestinationNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[185px] max-w-[210px] rounded-xl border border-[#FF6B1A]/70 bg-[#140D08] px-3.5 py-2.5 shadow-[0_0_20px_rgba(255,107,26,0.2)]">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-0 !bg-[#FF6B1A]"
      />
      <div className="font-mono text-[10px] uppercase tracking-wider text-orange-300">
        DestinationRule
      </div>
      <div className="mt-0.5 text-xs font-bold text-white">{data.label}</div>
      {data.sublabel && (
        <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-300">
          {data.sublabel}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-0 !bg-orange-400"
      />
    </div>
  );
}

function DocumentSpecNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[175px] max-w-[210px] rounded-xl border border-slate-700 bg-[#060B16] px-3 py-2">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
      <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
        DocumentSpec
      </div>
      <div className="mt-0.5 text-xs font-medium text-slate-100">
        {data.label}
      </div>
    </div>
  );
}

const NODE_TYPES = {
  HSCode: HSCodeNode,
  RateRule: RateRuleNode,
  DestinationRule: DestinationNode,
  DocumentSpec: DocumentSpecNode,
};

interface TradeGraphCanvasProps {
  graph: ExtendedTradeGraphResponse;
  selectedRuleId: string | null;
  onSelectRule: (ruleId: string) => void;
}

export function TradeGraphCanvas({
  graph,
  selectedRuleId,
  onSelectRule,
}: TradeGraphCanvasProps) {
  const flowNodes = useMemo<Array<Node<TradeNodeData>>>(
    () =>
      graph.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        position: n.position,
        data: {
          ...n.data,
          selected: Boolean(
            selectedRuleId && n.data.rule_id === selectedRuleId
          ),
        },
      })),
    [graph.nodes, selectedRuleId]
  );

  const flowEdges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => {
        const isExpired = e.edgeType === "EXPIRED";
        const isDoc = e.edgeType === "REQUIRES_DOC";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: Boolean(e.animated),
          style: {
            stroke: isExpired
              ? "#EF4444"
              : isDoc
              ? "#64748B"
              : e.edgeType === "APPLIES_IN"
              ? "#FF6B1A"
              : "#14B8A6",
            strokeWidth: isExpired ? 1.5 : 2,
            strokeDasharray: isExpired ? "5 4" : undefined,
          },
          labelStyle: {
            fill: isExpired ? "#FCA5A5" : "#CBD5E1",
            fontSize: 10,
            fontFamily: "monospace",
          },
          labelBgStyle: {
            fill: "#020408",
            fillOpacity: 0.9,
          },
        };
      }),
    [graph.edges]
  );

  const noVerifiedRules =
    graph.meta.active_rules.length === 0 &&
    graph.meta.expired_rules.length === 0;

  return (
    <Card className="border-slate-700/70">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-teal-400" />
            <CardTitle>Temporal Policy Knowledge Graph</CardTitle>
          </div>
          <CardDescription>
            Filtered strictly for{" "}
            <code className="font-mono text-xs text-blue-300">
              shipment_date = {graph.meta.shipment_date}
            </code>{" "}
            ({graph.meta.active_rules.length} active,{" "}
            {graph.meta.expired_rules.length} expired). Click any RateRule node
            to inspect its citation.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="emerald" className="font-mono">
            {graph.meta.active_rules.length} Active
          </Badge>
          {graph.meta.expired_rules.length > 0 && (
            <Badge variant="red" className="font-mono">
              {graph.meta.expired_rules.length} Expired
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {noVerifiedRules && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-100">
                No verified regulatory information found for HS{" "}
                {graph.meta.hs_code}
              </p>
              <p className="mt-0.5 text-amber-200/80">
                Tier-3 Anti-Hallucination Guardrail: PRAMAAN refuses to invent
                rates or policy rules for unseeded HS codes. Escalate to a
                licensed CHA / compliance reviewer.
              </p>
            </div>
          </div>
        )}

        <div className="h-[430px] w-full overflow-hidden rounded-xl border border-border bg-[#03060E]">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_, node) => {
              const ruleId = node.data?.rule_id;
              if (typeof ruleId === "string") {
                onSelectRule(ruleId);
              }
            }}
          >
            <Background color="rgba(148, 163, 184, 0.14)" gap={24} />
            <Controls className="!border-slate-700 !bg-[#060B16] [&>button]:!border-slate-700 [&>button]:!bg-[#060B16] [&>button]:!fill-slate-200 hover:[&>button]:!bg-slate-800" />
          </ReactFlow>
        </div>
      </CardContent>
    </Card>
  );
}
