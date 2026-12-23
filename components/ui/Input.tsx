"use client";

import React from "react";
import { Input as UiInput, type InputProps as UiInputProps } from "@ui-sdk/react/input";
import { cn } from "./cn";

export type InputSize = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<InputSize, string> = {
  sm: "h-8 px-2.5 text-xs rounded-lg",
  md: "h-9 px-3 text-sm rounded-lg",
  lg: "h-11 px-4 text-sm sm:text-base rounded-xl",
};

export function inputVariants({
  size = "md",
  className,
}: {
  size?: InputSize;
  className?: string;
} = {}): string {
  return cn(
    "w-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)]",
    "placeholder:text-[var(--text-faint)] transition-[background-color,border-color]",
    "focus:outline-none focus-visible:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--ui-ring)]",
    "disabled:opacity-50 disabled:cursor-not-allowed",
    SIZE_CLASSES[size],
    className
  );
}

export interface InputProps extends Omit<UiInputProps, "className" | "size"> {
  size?: InputSize;
  className?: string;
}

export function Input({ size = "md", className, ...props }: InputProps) {
  return <UiInput className={inputVariants({ size, className })} {...props} />;
}
