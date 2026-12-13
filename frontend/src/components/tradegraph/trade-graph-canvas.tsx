"use client";

import React, { useMemo } from "react";
import {
  Background,
  BackgroundVariant,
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
  rate_pct?: number;
  selected?: boolean;
}

function CircleNode({
  circleClass,
  innerText,
  label,
  tag,
  hasTarget = true,
  hasSource = true,
  selected = false,
}: {
  circleClass: string;
  innerText: string;
  label: string;
  tag: string;
  hasTarget?: boolean;
  hasSource?: boolean;
  selected?: boolean;
}) {
  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative flex h-12 w-12 items-center justify-center rounded-full text-[11px] font-bold text-slate-900 shadow-md transition-transform duration-150 hover:scale-105 ${circleClass} ${selected ? "ring-4 ring-[#FF6B1A]/60 scale-105" : "ring-2 ring-white/90"
          }`}
      >
        {hasTarget && (
          <Handle
            type="target"
            position={Position.Left}
            className="!h-2 !w-2 !border-0 !bg-slate-600"
          />
        )}
        <span className="font-mono leading-none">{innerText}</span>
        {hasSource && (
          <Handle
            type="source"
            position={Position.Right}
            className="!h-2 !w-2 !border-0 !bg-slate-600"
          />
        )}
      </div>
      <div className="mt-1.5 max-w-[140px] text-center">
        <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-600">
          {tag}
        </div>
        <div className="truncate text-[11px] font-bold text-slate-950">
          {label}
        </div>
      </div>
    </div>
  );
}

function ExporterNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <CircleNode
      circleClass="bg-purple-600"
      innerText="EXP"
      label={data.label}
      tag="Exporter"
      hasTarget={false}
    />
  );
}

function ShipmentNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <CircleNode
      circleClass="bg-cyan-600"
      innerText="SHP"
      label={data.label}
      tag="Shipment"
    />
  );
}

function HSCodeNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <CircleNode
      circleClass="bg-[#1864FF]"
      innerText="HS8"
      label={data.label}
      tag="HS Code"
    />
  );
}

function RateRuleNode({ data }: NodeProps<Node<TradeNodeData>>) {
  const isExpired = data.status === "expired";
  const rateText =
    typeof data.rate_pct === "number" ? `${data.rate_pct}%` : "RULE";
  return (
    <CircleNode
      circleClass={isExpired ? "bg-red-600" : "bg-teal-600"}
      innerText={rateText}
      label={data.label}
      tag={isExpired ? "Expired" : "Active Rule"}
      selected={Boolean(data.selected)}
    />
  );
}

function DestinationNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <CircleNode
      circleClass="bg-[#FF6B1A]"
      innerText="DEST"
      label={data.label}
      tag="Market"
    />
  );
}

function DocumentSpecNode({ data }: NodeProps<Node<TradeNodeData>>) {
  return (
    <CircleNode
      circleClass="bg-slate-600"
      innerText="DOC"
      label={data.label}
      tag="Document"
      hasSource={false}
    />
  );
}

const NODE_TYPES = {
  Exporter: ExporterNode,
  Shipment: ShipmentNode,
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
              ? "#DC2626"
              : isDoc
              ? "#64748B"
              : edgeLabel === "APPLIES_IN"
              ? "#FF6B1A"
              : "#14B8A6",
            strokeWidth: isExpired ? 1.5 : 2,
            strokeDasharray: isExpired ? "5 4" : undefined,
          },
          labelStyle: {
            fill: isExpired ? "#B91C1C" : "#334155",
            fontSize: 9,
            fontWeight: 600,
            fontFamily: "monospace",
          },
          labelBgStyle: {
            fill: "transparent",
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
            <GitBranch className="h-4 w-4 text-slate-600" strokeWidth={1.5} />
            <CardTitle>Policy Relationship Map</CardTitle>
          </div>
          <CardDescription>
            Showing rules active on{" "}
            <code className="font-mono text-xs text-blue-800">
              {graph.meta.shipment_date}
            </code>{" "}
            ({graph.meta.active_rules.length} active,{" "}
            {graph.meta.expired_rules.length} expired). Click any rule circle to
            view its notification details.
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

      <CardContent className="space-y-3">
        {noVerifiedRules && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-slate-50 p-4 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" strokeWidth={1.5} />
            <div>
              <p className="font-medium text-amber-100">
                No verified regulatory information found for HS{" "}
                {graph.meta.hs_code}
              </p>
              <p className="mt-0.5 text-slate-600">
                No verified policy rates are loaded for this HS code. Please
                consult a licensed CHA or compliance reviewer before filing.
              </p>
            </div>
          </div>
        )}

        <div className="h-[480px] w-full overflow-hidden rounded-xl border border-blue-200 bg-[#EDF4FF] shadow-inner">
          <ReactFlow
            key={graph.nodes.map((n) => n.id).join("|")}
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_, node) => {
              const ruleId = node.data?.rule_id;
              if (typeof ruleId === "string") {
                onSelectRule(ruleId);
              }
            }}
          >
            <Background
              bgColor="#EDF4FF"
              variant={BackgroundVariant.Dots}
              color="#93C5FD"
              gap={22}
              size={1.4}
            />
            <Controls className="!border-slate-300 !bg-white !text-slate-800 !shadow-sm [&>button]:!border-slate-200 [&>button]:!bg-white [&>button]:!text-slate-800 [&>button>svg]:!fill-slate-800 hover:[&>button]:!bg-blue-50" />
          </ReactFlow>
        </div>

        {/* Compact Node Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Exporter
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-600" /> Shipment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1864FF]" /> HS Code
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-600" /> Active Rule
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF6B1A]" /> Destination
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-600" /> Document
          </span>
        </div>
      </CardContent>
    </Card>
  );
}



