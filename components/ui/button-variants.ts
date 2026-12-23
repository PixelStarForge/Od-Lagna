import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "subtle" | "danger";
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border-transparent bg-[var(--accent-solid)] text-white hover:bg-[var(--accent-solid-hover)] shadow-xs",
  secondary:
    "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] shadow-2xs",
  outline:
    "border-[var(--border-subtle)] bg-transparent text-[var(--text-main)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]",
  subtle:
    "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-main)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
  ghost:
    "border-transparent bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]",
  danger:
    "border-transparent bg-red-600 text-white hover:bg-red-700 shadow-xs",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-xs rounded-md gap-1.5",
  sm: "h-8 px-3 text-xs font-semibold rounded-lg gap-1.5",
  md: "h-9 px-4 text-sm font-semibold rounded-lg gap-2",
  lg: "h-11 px-6 text-sm font-semibold rounded-lg gap-2",
  icon: "h-8 w-8 p-0 rounded-lg",
};

export function buttonVariants({
  variant = "secondary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    "t-press inline-flex items-center justify-center border font-medium cursor-pointer select-none whitespace-nowrap",
    size === "icon" && "t-press--icon",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)] focus-visible:border-[var(--accent)]",
    "disabled:opacity-45 disabled:pointer-events-none data-disabled:opacity-45 data-disabled:pointer-events-none",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );
}
