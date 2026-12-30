"use client";

import React, { useMemo, useRef, useState } from "react";
import { suggestTags } from "../../tools/admin/utils";
import { Button, inputVariants } from "../ui";

interface TagPickerProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  knownTags: string[];
  sourceText: string;
  placeholder: string;
}

export function TagPicker({
  label,
  values,
  onChange,
  knownTags,
  sourceText,
  placeholder,
}: TagPickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(values), [values]);

  // Live smart suggestions from question/answer text using local admin algorithm
  const detectedSuggestions = useMemo(() => {
    if (!sourceText.trim() || knownTags.length === 0) return [];
    return suggestTags(sourceText, knownTags).filter((tag) => !selectedSet.has(tag));
  }, [sourceText, knownTags, selectedSet]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const available = knownTags.filter((t) => !selectedSet.has(t));
    if (!q) return available.slice(0, 12);
    return available
      .filter((t) => t.toLowerCase().includes(q))
      .sort((a, b) => {
        const aStarts = a.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || a.localeCompare(b);
      })
      .slice(0, 12);
  }, [query, knownTags, selectedSet]);

  const addTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean || selectedSet.has(clean)) return;
    onChange([...values, clean]);
    setQuery("");
    setHighlightIdx(0);
    setOpen(false);
    inputRef.current?.focus();
  };

  const removeTag = (tag: string) => {
    onChange(values.filter((v) => v !== tag));
  };

  const addAllDetected = () => {
    if (detectedSuggestions.length === 0) return;
    onChange(Array.from(new Set([...values, ...detectedSuggestions])));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHighlightIdx((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      if (open && matches[highlightIdx]) {
        e.preventDefault();
        addTag(matches[highlightIdx]);
      } else if (query.trim()) {
        e.preventDefault();
        addTag(query);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Backspace" && !query && values.length > 0) {
      removeTag(values[values.length - 1]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {label} ({values.length})
        </label>
        {knownTags.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
          >
            {showAll ? "Hide list" : `Browse all (${knownTags.length})`}
          </button>
        )}
      </div>

      {/* Auto-detected suggestions shelf */}
      {detectedSuggestions.length > 0 && (
        <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)]/50 px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-semibold text-[var(--accent)]">
              Detected in text
            </span>
            <Button type="button" variant="outline" size="xs" onClick={addAllDetected}>
              + Add All ({detectedSuggestions.length})
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {detectedSuggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => addTag(tag)}
                className="px-2 py-0.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--accent-border)] text-[var(--text-main)] hover:bg-[var(--accent-solid)] hover:text-white transition-colors cursor-pointer"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected chips */}
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-main)]"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={`Remove ${tag}`}
                className="text-[var(--text-muted)] hover:text-[var(--accent)] font-bold cursor-pointer leading-none px-0.5"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Autocomplete input */}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightIdx(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className={inputVariants({ size: "sm" })}
        />

        {open && (matches.length > 0 || query.trim().length >= 2) && (
          <div className="ui-scrollbar absolute left-0 right-0 top-full mt-1 z-50 max-h-48 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl p-1">
            {matches.map((tag, idx) => (
              <button
                key={tag}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addTag(tag);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  idx === highlightIdx
                    ? "bg-[var(--accent-bg)] text-[var(--accent)] font-semibold"
                    : "text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                {tag}
              </button>
            ))}
            {query.trim().length >= 2 &&
              !knownTags.some((t) => t.toLowerCase() === query.trim().toLowerCase()) && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addTag(query);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--accent)] font-medium hover:bg-[var(--bg-elevated)] cursor-pointer border-t border-[var(--border-subtle)] mt-1"
                >
                  + Add new tag &ldquo;{query.trim()}&rdquo;
                </button>
              )}
          </div>
        )}
      </div>

      {/* Known tags browser */}
      {showAll && knownTags.length > 0 && (
        <div className="ui-scrollbar max-h-32 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 flex flex-wrap gap-1">
          {knownTags.map((tag) => {
            const active = selectedSet.has(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => (active ? removeTag(tag) : addTag(tag))}
                className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--accent-solid)] text-white border-[var(--accent)]"
                    : "bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-main)]"
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
