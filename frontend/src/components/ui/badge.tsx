import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-slate-50 text-slate-600",
        outline: "border-border bg-white text-slate-600",
        emerald:
          "border-emerald-700/20 bg-emerald-50 text-emerald-800",
        amber:
          "border-amber-700/25 bg-amber-50 text-amber-900",
        orange:
          "border-orange-700/25 bg-orange-50 text-orange-900",
        red:
          "border-red-700/25 bg-red-50 text-red-800",
        blue:
          "border-blue-500/25 bg-blue-50 text-blue-700",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

