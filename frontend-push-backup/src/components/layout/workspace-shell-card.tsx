"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Lock, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";

interface WorkspaceShellCardProps {
  step: string;
  title: string;
  subtitle: string;
  description: string;
  icon: LucideIcon;
  endpoints: string[];
  requiresHsGate?: boolean;
  nextHref?: string;
  nextLabel?: string;
}

export function WorkspaceShellCard({
  step,
  title,
  subtitle,
  description,
  icon: Icon,
  endpoints,
  requiresHsGate = false,
  nextHref,
  nextLabel,
}: WorkspaceShellCardProps) {
  const { activeShipment } = useShipmentContext();
  const hsLocked = requiresHsGate && !activeShipment?.hs_confirmed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace {step}
            </Badge>
            <Badge variant="outline">Pending Next Milestone</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {title}
          </h1>
          <p className="text-sm text-slate-400">{subtitle}</p>
        </div>

        {nextHref && nextLabel && (
          <Button asChild variant="outline" size="sm">
            <Link href={nextHref}>
              <span>{nextLabel}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        )}
      </div>

      {hsLocked && (
        <Card className="border-amber-500/30 bg-amber-500/8">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="text-sm font-semibold text-amber-200">
                  Human HS Confirmation Gate Required
                </p>
                <p className="text-xs text-amber-200/80">
                  Confirm an 8-digit ITC-HS code in HS Intelligence before
                  running downstream compliance or incentive evaluations.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/hs-intelligence">Go to HS Intelligence</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-400">
              Wired Backend API Contracts
            </p>
            <div className="flex flex-wrap gap-2">
              {endpoints.map((ep) => (
                <code
                  key={ep}
                  className="rounded-lg border border-slate-700/80 bg-[#03060E] px-3 py-1.5 font-mono text-xs text-blue-300"
                >
                  {ep}
                </code>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
