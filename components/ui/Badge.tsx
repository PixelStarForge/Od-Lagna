import React from "react";
import { cn } from "./cn";

export type BadgeVariant = "neutral" | "accent" | "verified" | "unverified" | "mono" | "kbd";
export type BadgeSize = "xs" | "sm" | "md";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]",
  accent:
    "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)]",
  verified:
    "border-[var(--verified-border)] bg-[var(--verified-bg)] text-[var(--verified-text)]",
  unverified:
    "border-[var(--unverified-border)] bg-[var(--unverified-bg)] text-[var(--unverified-text)]",
  mono:
    "border-[var(--accent-border)] bg-transparent text-[var(--accent)] font-mono tracking-wider",
  kbd:
    "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-muted)] font-mono font-semibold shadow-2xs",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  xs: "px-1.5 py-0.5 text-[11px] rounded",
  sm: "px-2 sm:px-2.5 py-0.5 text-xs rounded-full",
  md: "px-3 py-1 text-xs rounded-full",
};

export function badgeVariants({
  variant = "neutral",
  size = "sm",
  className,
}: {
  variant?: BadgeVariant;
  size?: BadgeSize;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center gap-1.5 border font-semibold leading-tight whitespace-nowrap",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );
}

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
}

export function Badge({
  variant = "neutral",
  size = "sm",
  className,
  ...props
}: BadgeProps) {
  return <span className={badgeVariants({ variant, size, className })} {...props} />;
}

export function VerificationBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <Badge variant="verified" size="sm" title="Verified with primary source">
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
      </svg>
      <span>Verified</span>
    </Badge>
  ) : (
    <Badge variant="unverified" size="sm" title="Awaiting primary citation verification">
      <span className="font-bold text-xs" aria-hidden="true">!</span>
      <span>Unverified</span>
    </Badge>
  );
}

export function DateBadge({
  formattedDate,
  rawDate,
  titlePrefix = "Statement Date",
}: {
  formattedDate: string | null;
  rawDate?: string;
  titlePrefix?: string;
}) {
  if (!formattedDate) return null;
  return (
    <Badge
      variant="neutral"
      size="sm"
      title={rawDate ? `${titlePrefix}: ${rawDate}` : formattedDate}
      className="rounded font-mono font-normal"
    >
      <svg className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      <span>{formattedDate}</span>
    </Badge>
  );
}
