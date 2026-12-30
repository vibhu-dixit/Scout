import { Slot } from "@radix-ui/react-slot"
import { twMerge } from "tailwind-merge"
import type { ComponentProps } from "react"

export function Button({
  asChild, variant = "primary", className, ...props
}: ComponentProps<"button"> & { asChild?: boolean; variant?: "primary" | "outline" | "ghost" | "danger" }) {
  const Component = asChild ? Slot : "button"
  return <Component className={twMerge(
    "inline-flex items-center justify-center gap-2 rounded-lg px-4 h-10 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none",
    variant === "primary" ? "bg-[#087769] hover:bg-[#05675c] text-white"
      : variant === "outline" ? "border border-[#d9e1e2] bg-white hover:bg-slate-50"
      : variant === "danger" ? "text-red-700 border border-red-200 hover:bg-red-50" : "hover:bg-slate-100",
    className,
  )} {...props} />
}
