"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";
import { cn } from "./cn";

export interface SlidingTabOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
}

export interface SlidingTabsProps<T extends string = string> {
  options: readonly SlidingTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  tabClassName?: string;
  pillClassName?: string;
  fullWidth?: boolean;
}

/**
 * Segmented control with a sliding active indicator pill (transitions.dev #16).
 * Positions without transition on first paint and resize; animates transform +
 * width on selection changes.
 */
export function SlidingTabs<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  tabClassName,
  pillClassName,
  fullWidth = false,
}: SlidingTabsProps<T>) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const mountedRef = useRef(false);

  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  const movePill = useCallback((animate: boolean) => {
    const pill = pillRef.current;
    const activeTab = activeTabRef.current ?? tabRefs.current.get(value);
    if (!pill || !activeTab) return;

    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      pill.style.width = `${activeTab.offsetWidth}px`;
      void pill.offsetWidth;
      pill.style.transition = prev;
    } else {
      pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      pill.style.width = `${activeTab.offsetWidth}px`;
    }
  }, [value]);

  useLayoutEffect(() => {
    movePill(mountedRef.current);
    mountedRef.current = true;
  }, [movePill, options.length]);

  useLayoutEffect(() => {
    const onResize = () => movePill(false);
    window.addEventListener("resize", onResize);

    const bar = barRef.current;
    let ro: ResizeObserver | undefined;
    if (bar && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => movePill(false));
      ro.observe(bar);
    }

    return () => {
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
    };
  }, [movePill]);

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "t-tabs border border-[var(--border-subtle)]",
        fullWidth && "flex w-full",
        className
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className={cn(
          "t-tabs-pill border border-[var(--border-subtle)] shadow-2xs",
          pillClassName
        )}
      />
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) tabRefs.current.set(opt.value, el);
              else tabRefs.current.delete(opt.value);
              if (selected) activeTabRef.current = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={opt.ariaLabel}
            onClick={() => onChange(opt.value)}
            className={cn(
              "t-tab rounded-[0.42rem] px-3 py-1.5 text-xs font-medium whitespace-nowrap",
              fullWidth && "flex-1 text-center",
              selected && "font-semibold",
              tabClassName
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
