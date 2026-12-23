import React from "react";
import { cn } from "./cn";

export type CardPadding = "none" | "sm" | "md" | "lg";

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export function cardVariants({
  interactive = false,
  padding = "md",
  className,
}: {
  interactive?: boolean;
  padding?: CardPadding;
  className?: string;
} = {}): string {
  return cn(
    "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)]",
    interactive &&
      "transition-[border-color,background-color] duration-200 hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)]",
    PADDING_CLASSES[padding],
    className
  );
}

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: CardPadding;
}

export function Card({
  interactive = false,
  padding = "md",
  className,
  ...props
}: CardProps) {
  return <div className={cardVariants({ interactive, padding, className })} {...props} />;
}
