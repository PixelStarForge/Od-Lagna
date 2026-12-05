"use client";

import React from "react";
import { Badge, Button } from "./ui";

interface AnimeSearchBarProps {
  placeholder?: string;
  onClick: () => void;
  className?: string;
  badgeText?: string;
}

export function AnimeSearchBar({
  placeholder = "Search anime live-tweets, characters, and lore...",
  onClick,
  className = "",
  badgeText,
}: AnimeSearchBarProps) {
  return (
    <Button
      variant="secondary"
      size="lg"
      onClick={onClick}
      className={`group w-full justify-between px-4 py-3 h-auto rounded-xl hover:border-[var(--accent)] text-left ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <svg
          className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
        <span className="text-xs sm:text-sm font-normal text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-colors truncate">
          {placeholder}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {badgeText && (
          <Badge variant="neutral" size="xs" className="hidden sm:inline-flex font-mono rounded-md px-2">
            {badgeText}
          </Badge>
        )}
        <Badge variant="kbd" size="xs" className="px-2 py-0.5">
          /
        </Badge>
      </div>
    </Button>
  );
}
