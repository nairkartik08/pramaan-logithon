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
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="blue" className="font-mono">
              Workspace {step}
            </Badge>
            <Badge variant="outline">Milestone 1 Shell</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-sm text-slate-600">{subtitle}</p>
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
        <Card className="border-amber-200 bg-amber-50/70">
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="text-sm font-semibold text-amber-900">
                  Human HS Confirmation Gate Required
                </p>
                <p className="text-xs text-amber-800">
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
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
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
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Wired Backend API Contracts
            </p>
            <div className="flex flex-wrap gap-2">
              {endpoints.map((ep) => (
                <code
                  key={ep}
                  className="rounded-md border border-border bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-700"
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
