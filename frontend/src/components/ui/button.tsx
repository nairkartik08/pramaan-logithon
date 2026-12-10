import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#F8FAFC] text-[#020408] hover:bg-[#CBD5E1]",
        cobalt:
          "bg-[#1864FF] text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-[#2563EB]",
        secondary:
          "bg-[#091020] text-slate-200 border border-border hover:bg-[#0F172A]",
        outline:
          "border border-slate-700/70 bg-[#050912] text-slate-200 hover:border-slate-500/80 hover:bg-[#091020] hover:text-white",
        ghost: "text-slate-400 hover:bg-[#091020] hover:text-slate-100",
        destructive:
          "bg-[#EF4444] text-white hover:bg-[#DC2626]",
        emerald:
          "bg-[#0D9488] text-white hover:bg-[#14B8A6]",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-5 text-sm",
        icon: "h-9 w-9 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
