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
import type { TradeGraphResponse } from "@/types/pramaan";

interface TradeNodeData extends Record<string, unknown> {
  label: string;
  sublabel?: string;
  status?: "active" | "expired";
  rule_id?: string;
  selected?: boolean;
}

function HSCodeNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[165px] rounded-lg border border-[#1864FF] bg-[#050912] px-3.5 py-2.5">
      <div className="font-mono text-xs text-[#60A5FA]">
        HSCode Node
      </div>
      <div className="mt-0.5 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
        {data.label}
      </div>
      {data.sublabel && (
        <div className="mt-0.5 text-xs text-slate-400">{data.sublabel}</div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-[#60A5FA]"
      />
    </div>
  );
}

function RateRuleNode({ data }: NodeProps<Node<TradeNodeData>>) {
  const isExpired = data.status === "expired";
  return (
    <div
      className={`min-w-[205px] rounded-lg border px-3.5 py-2.5 transition-colors duration-150 ${
        isExpired
          ? "border-red-500/40 bg-[#050912] opacity-75"
          : data.selected
          ? "border-[#FF6B1A] bg-[#091020]"
          : "border-teal-500/40 bg-[#050912]"
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-[#FF6B1A]"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={`font-mono text-xs ${
            isExpired ? "text-red-300" : "text-teal-300"
          }`}
        >
          {isExpired ? "Expired Rule" : "Active RateRule"}
        </span>
      </div>
      <div className="mt-0.5 text-xs font-medium text-[#F8FAFC]">{data.label}</div>
      {data.sublabel && (
        <div className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
          {data.sublabel}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-teal-400"
      />
    </div>
  );
}

function DestinationNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[185px] max-w-[210px] rounded-lg border border-[#FF6B1A]/60 bg-[#050912] px-3.5 py-2.5">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-[#FF6B1A]"
      />
      <div className="font-mono text-xs text-orange-300">
        DestinationRule
      </div>
      <div className="mt-0.5 text-xs font-medium text-[#F8FAFC]">{data.label}</div>
      {data.sublabel && (
        <div className="mt-0.5 line-clamp-2 text-xs text-slate-400">
          {data.sublabel}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-orange-400"
      />
    </div>
  );
}

function DocumentSpecNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <div className="min-w-[175px] max-w-[210px] rounded-lg border border-border bg-[#050912] px-3 py-2">
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-slate-400"
      />
      <div className="font-mono text-xs text-slate-400">
        DocumentSpec
      </div>
      <div className="mt-0.5 text-xs font-medium text-slate-200">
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
  graph: TradeGraphResponse;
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
          rule_id: n.id.startsWith("RULE:")
            ? n.id.slice("RULE:".length)
            : undefined,
          sublabel: n.data.notification_no
            ? n.data.rate_pct !== undefined
              ? `${n.data.rate_pct}% · ${n.data.notification_no}`
              : n.data.notification_no
            : undefined,
          status: n.id.startsWith("RULE:")
            ? graph.meta.expired_rules.some(
                (rule) => `RULE:${rule.rule_id}` === n.id
              )
              ? "expired"
              : "active"
            : undefined,
          selected: Boolean(
            selectedRuleId && n.id === `RULE:${selectedRuleId}`
          ),
        },
      })),
    [graph.nodes, selectedRuleId]
  );

  const flowEdges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => {
        const edgeLabel = e.label.toUpperCase();
        const isExpired = edgeLabel === "EXPIRED" || edgeLabel === "INACTIVE";
        const isDoc = edgeLabel === "REQUIRES_DOC";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: !isExpired,
          style: {
            stroke: isExpired
              ? "#EF4444"
              : isDoc
              ? "#64748B"
              : edgeLabel === "APPLIES_IN"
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
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
            <CardTitle>Policy Relationship Map</CardTitle>
          </div>
          <CardDescription>
            Showing rules active on{" "}
            <code className="font-mono text-xs text-[#60A5FA]">
              {graph.meta.shipment_date}
            </code>{" "}
            ({graph.meta.active_rules.length} active,{" "}
            {graph.meta.expired_rules.length} expired). Click any rule box to
            view its official notification details.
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
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-[#091020] p-4 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
            <div>
              <p className="font-medium text-amber-100">
                No verified regulatory information found for HS{" "}
                {graph.meta.hs_code}
              </p>
              <p className="mt-0.5 text-slate-400">
                No verified policy rates are loaded for this HS code. Please
                consult a licensed CHA or compliance reviewer before filing.
              </p>
            </div>
          </div>
        )}

        <div className="h-[420px] w-full overflow-hidden rounded-lg border border-border bg-[#020408]">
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
            <Controls className="!border-border !bg-[#050912] [&>button]:!border-border [&>button]:!bg-[#050912] [&>button]:!fill-slate-300 hover:[&>button]:!bg-[#091020]" />
          </ReactFlow>
        </div>
      </CardContent>
    </Card>
  );
}
