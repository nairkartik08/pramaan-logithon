import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-[#091020] text-slate-300",
        outline: "border-border bg-[#020408] text-slate-300",
        emerald:
          "border-teal-500/25 bg-teal-500/8 text-teal-300",
        amber:
          "border-amber-500/25 bg-amber-500/8 text-amber-300",
        orange:
          "border-[#FF6B1A]/30 bg-[#FF6B1A]/10 text-orange-300",
        red:
          "border-red-500/25 bg-red-500/8 text-red-300",
        blue:
          "border-[#1864FF]/30 bg-[#1864FF]/10 text-[#60A5FA]",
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
