"use client";

import React from "react";
import { usePreferences } from "../lib/preferences";
import { preloadSearchIndex } from "../lib/search-index";
import { Badge, Button } from "./ui";

export function SearchHeroButton() {
  const { setIsSearchOpen } = usePreferences();

  return (
    <Button
      variant="secondary"
      size="lg"
      onClick={() => setIsSearchOpen(true)}
      onMouseEnter={preloadSearchIndex}
      onFocus={preloadSearchIndex}
    >
      <svg className="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
      <span>Open Search</span>
      <Badge variant="kbd" size="xs" className="px-1.5 py-0.5">
        /
      </Badge>
    </Button>
  );
}
