"use client";

import React from "react";
import {
  Menu as UiMenu,
  MenuContent as UiMenuContent,
  MenuGroup as UiMenuGroup,
  MenuGroupLabel as UiMenuGroupLabel,
  MenuItem as UiMenuItem,
  MenuSeparator as UiMenuSeparator,
  MenuTrigger as UiMenuTrigger,
} from "@ui-sdk/react/menu";
import { mergeClassName } from "./cn";

export const DropdownMenu = UiMenu;
export const DropdownMenuGroup = UiMenuGroup;

export function DropdownMenuTrigger({
  className,
  ...props
}: React.ComponentProps<typeof UiMenuTrigger>) {
  return (
    <UiMenuTrigger
      className={mergeClassName(
        "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer border border-transparent bg-transparent h-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = "start",
  ...props
}: React.ComponentProps<typeof UiMenuContent>) {
  return (
    <UiMenuContent
      sideOffset={sideOffset}
      align={align}
      className={mergeClassName(
        "z-50 min-w-56 w-60 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl ui-scrollbar overflow-y-auto origin-(--transform-origin) transition-[opacity,transform] duration-120 data-starting-style:opacity-0 data-starting-style:scale-96 data-ending-style:opacity-0 data-ending-style:scale-96 motion-reduce:transition-none focus:outline-none",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof UiMenuItem>) {
  return (
    <UiMenuItem
      className={mergeClassName(
        "flex flex-col items-start gap-0.5 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer select-none text-[var(--text-main)] no-underline outline-none data-highlighted:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] data-disabled:opacity-45 data-disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuGroupLabel({
  className,
  ...props
}: React.ComponentProps<typeof UiMenuGroupLabel>) {
  return (
    <UiMenuGroupLabel
      className={mergeClassName(
        "px-3 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-faint)]",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof UiMenuSeparator>) {
  return (
    <UiMenuSeparator
      className={mergeClassName("my-1 h-px bg-[var(--border-subtle)]", className)}
      {...props}
    />
  );
}
