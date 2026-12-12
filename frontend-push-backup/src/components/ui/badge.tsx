import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-secondary text-secondary-foreground",
        outline: "border-slate-700/80 bg-slate-900/60 text-slate-200",
        emerald:
          "border-teal-500/35 bg-teal-500/12 text-teal-300",
        amber:
          "border-amber-500/35 bg-amber-500/12 text-amber-300",
        orange:
          "border-orange-500/40 bg-orange-500/12 text-orange-300",
        red:
          "border-red-500/35 bg-red-500/12 text-red-300",
        blue:
          "border-blue-500/35 bg-blue-500/12 text-blue-300",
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
