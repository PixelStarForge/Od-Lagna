"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "../../lib/admin-auth";
import { isArcSpoiler, getArcMetadata } from "../../lib/arc-utils";
import { usePreferences } from "../../lib/preferences";
import {
  RELATIONSHIP_FAMILIES,
  RELATIONSHIP_FAMILY_META,
  type RelationshipFamily,
} from "../../lib/relationship-meta";
import {
  DEFAULT_FOCUS_CHARACTER_ID,
  buildEgoGraph,
  computeCanonVsIfDiff,
  getCanonArcRank,
  mergeCharactersWithOverlay,
  nodeMatchesSearchQuery,
  type BondFilterMode,
} from "../../lib/relationship-utils";
import type { CharacterDetail, IfRouteConfig } from "../../lib/schema";
import { CustomSelect } from "../CustomSelect";
import { Badge, Button, Card, inputVariants, SlidingTabs } from "../ui";
import { RelationshipGraph, type RelationshipGraphHandle } from "./RelationshipGraph";
import { RelationshipInspector } from "./RelationshipInspector";
import { RelationshipPathModal } from "./RelationshipPathModal";

interface RelationshipsClientProps {
  characters: CharacterDetail[];
  ifRoutes: IfRouteConfig[];
}

const BOND_FILTER_OPTIONS: Array<{ value: BondFilterMode; label: string }> = [
  { value: "all", label: "All ties" },
  { value: "two-way", label: "Two-way" },
  { value: "asymmetric", label: "Asymmetric" },
  { value: "one-way", label: "One-way" },
];

export function RelationshipsClient({
  characters: baseCharacters,
  ifRoutes,
}: RelationshipsClientProps) {
  const searchParams = useSearchParams();
  const { spoilerArc, allowedIfRoutes, setIsSettingsOpen, mounted } = usePreferences();
  const { admin, openEditor, overlay } = useAdmin();

  const urlFocus = searchParams.get("focus");
  const urlMode = searchParams.get("mode");
  const initialFocus = urlFocus || DEFAULT_FOCUS_CHARACTER_ID;

  const [focusId, setFocusId] = useState<string>(initialFocus);
  const [timelineMode, setTimelineMode] = useState<string>(urlMode || "canon");
  const [prevUrlFocus, setPrevUrlFocus] = useState<string | null>(urlFocus);
  const [prevUrlMode, setPrevUrlMode] = useState<string | null>(urlMode);

  const [familyFilter, setFamilyFilter] = useState<RelationshipFamily | "all">("all");
  const [bondFilter, setBondFilter] = useState<BondFilterMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [previewArc, setPreviewArc] = useState<number | null>(null);
  const [diffMode, setDiffMode] = useState(false);
  const [pathModalOpen, setPathModalOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragStartYRef = useRef<number | null>(null);

  // Navigation history stack (Back / Forward + breadcrumb strip)
  const [navHistory, setNavHistory] = useState<string[]>([initialFocus]);
  const [navIndex, setNavIndex] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [dismissedBlockedMode, setDismissedBlockedMode] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const graphRef = useRef<RelationshipGraphHandle>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement>(null);

  // Escape close & focus restore for mobile bottom sheet dialog
  useEffect(() => {
    if (!mobileSheetOpen) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    mobileSheetRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSheetOpen(false);
        lastFocusedRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileSheetOpen]);

  // Sync state when URL query params change externally (e.g. clicking link from /characters)
  if (urlFocus !== prevUrlFocus) {
    setPrevUrlFocus(urlFocus);
    if (urlFocus && urlFocus !== focusId) {
      setFocusId(urlFocus);
      setSelectedId(null);
      setMobileSheetOpen(false);
      setSearchQuery("");
      setNavHistory([urlFocus]);
      setNavIndex(0);
    }
  }
  if (urlMode !== prevUrlMode) {
    setPrevUrlMode(urlMode);
    if (urlMode && urlMode !== timelineMode) {
      setTimelineMode(urlMode);
      setDiffMode(false);
    }
  }

  const characters = useMemo(
    () => mergeCharactersWithOverlay(baseCharacters, overlay.characters),
    [baseCharacters, overlay.characters]
  );

  const charNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of characters) map.set(c.id, c.name);
    return map;
  }, [characters]);

  const validFocusCharacter = useMemo(() => {
    return (
      characters.find((c) => c.id === focusId) ??
      characters.find((c) => c.id === DEFAULT_FOCUS_CHARACTER_ID) ??
      characters[0] ??
      null
    );
  }, [characters, focusId]);

  const actualFocusId = validFocusCharacter?.id ?? DEFAULT_FOCUS_CHARACTER_ID;

  // Spoiler shield check for direct ?focus=<spoiledId>
  const isFocusSpoiled =
    mounted &&
    validFocusCharacter !== null &&
    isArcSpoiler(validFocusCharacter.arc, spoilerArc, allowedIfRoutes);
  const isFocusShielded = isFocusSpoiled && !revealedIds[actualFocusId];

  // Temporarily bump effective cutoff for this session when user clicks "Reveal anyway"
  const effectiveSpoilerArc =
    validFocusCharacter && isFocusSpoiled && revealedIds[actualFocusId]
      ? Math.max(spoilerArc, getCanonArcRank(validFocusCharacter.arc))
      : spoilerArc;

  // Local arc scrubber is strictly capped at effectiveSpoilerArc
  const activeArc =
    previewArc !== null ? Math.max(1, Math.min(effectiveSpoilerArc, previewArc)) : effectiveSpoilerArc;

  const onlyIfRoutes = useMemo(() => ifRoutes.filter((r) => r.type === "if"), [ifRoutes]);
  const allowedIfOnly = useMemo(
    () => onlyIfRoutes.filter((r) => allowedIfRoutes.includes(r.slug)),
    [onlyIfRoutes, allowedIfRoutes]
  );

  const graphData = useMemo(
    () =>
      buildEgoGraph({
        focusId: actualFocusId,
        characters,
        spoilerArc: activeArc,
        allowedIfRoutes,
        timelineMode,
        ifRoutes,
        familyFilter,
        bondFilter,
      }),
    [actualFocusId, characters, activeArc, allowedIfRoutes, timelineMode, ifRoutes, familyFilter, bondFilter]
  );

  const isInIfMode = graphData.activeTimelineMode !== "canon";

  const canonDiff = useMemo(() => {
    if (!isInIfMode || !diffMode) return null;
    return computeCanonVsIfDiff({
      focusId: actualFocusId,
      characters,
      spoilerArc: activeArc,
      allowedIfRoutes,
      ifMode: graphData.activeTimelineMode,
      ifRoutes,
    });
  }, [isInIfMode, diffMode, actualFocusId, characters, activeArc, allowedIfRoutes, graphData.activeTimelineMode, ifRoutes]);

  // Sync URL bar cleanly without scroll jump
  const syncUrl = useCallback((nextFocus: string, nextMode: string) => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (nextFocus && nextFocus !== DEFAULT_FOCUS_CHARACTER_ID) {
      params.set("focus", nextFocus);
    }
    if (nextMode && nextMode !== "canon") {
      params.set("mode", nextMode);
    }
    const qs = params.toString();
    const nextUrl = qs ? `/relationships?${qs}` : "/relationships";
    window.history.replaceState(null, "", nextUrl);
  }, []);

  const navigateToFocus = useCallback(
    (nextId: string, opts?: { pushHistory?: boolean }) => {
      const push = opts?.pushHistory ?? true;
      setFocusId(nextId);
      setTimelineMode(graphData.activeTimelineMode);
      setDismissedBlockedMode(null);
      setSelectedId(null);
      setHoveredId(null);
      setMobileSheetOpen(false);
      setFamilyFilter("all");
      setBondFilter("all");
      setSearchQuery("");
      if (push) {
        setNavHistory((prev) => {
          const sliced = prev.slice(0, navIndex + 1);
          if (sliced[sliced.length - 1] === nextId) return sliced;
          const next = [...sliced, nextId];
          setNavIndex(next.length - 1);
          return next;
        });
      }
      syncUrl(nextId, graphData.activeTimelineMode);
    },
    [graphData.activeTimelineMode, navIndex, syncUrl]
  );

  const handleFocusChange = useCallback(
    (nextId: string) => navigateToFocus(nextId, { pushHistory: true }),
    [navigateToFocus]
  );

  const handleHistoryJump = useCallback(
    (idx: number) => {
      const target = navHistory[idx];
      if (!target) return;
      setNavIndex(idx);
      navigateToFocus(target, { pushHistory: false });
    },
    [navHistory, navigateToFocus]
  );

  const handleBack = useCallback(() => {
    if (navIndex > 0) handleHistoryJump(navIndex - 1);
  }, [navIndex, handleHistoryJump]);

  const handleForward = useCallback(() => {
    if (navIndex < navHistory.length - 1) handleHistoryJump(navIndex + 1);
  }, [navIndex, navHistory.length, handleHistoryJump]);

  const handleModeChange = useCallback(
    (nextMode: string) => {
      setTimelineMode(nextMode);
      setSelectedId(null);
      setDismissedBlockedMode(null);
      if (nextMode === "canon") setDiffMode(false);
      syncUrl(actualFocusId, nextMode);
    },
    [actualFocusId, syncUrl]
  );

  const handleSelectNode = useCallback((id: string | null) => {
    setSelectedId(id);
    setMobileSheetOpen(Boolean(id));
  }, []);

  const selectedNode = useMemo(
    () => (selectedId ? graphData.nodes.find((n) => n.character.id === selectedId) ?? null : null),
    [graphData.nodes, selectedId]
  );

  // Global keyboard shortcuts (ignored when typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (pathModalOpen || isFocusShielded) return;
      if (e.key === "Escape" && !mobileSheetOpen) {
        if (searchQuery) {
          setSearchQuery("");
        } else {
          setSelectedId(null);
          setHoveredId(null);
        }
        return;
      }
      if (inEditable) return;

      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        if (graphData.nodes.length === 0) return;
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const currIdx = selectedId
          ? graphData.nodes.findIndex((n) => n.character.id === selectedId)
          : -1;
        const nextIdx =
          currIdx === -1
            ? dir === 1
              ? 0
              : graphData.nodes.length - 1
            : (currIdx + dir + graphData.nodes.length) % graphData.nodes.length;
        setSelectedId(graphData.nodes[nextIdx].character.id);
      } else if (e.key === "Enter" && selectedId && target?.tagName !== "BUTTON" && target?.tagName !== "A") {
        e.preventDefault();
        handleFocusChange(selectedId);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        graphRef.current?.zoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        graphRef.current?.zoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        graphRef.current?.resetView();
      } else if (e.key.toLowerCase() === "b" && !e.metaKey && !e.ctrlKey) {
        if (navIndex > 0) {
          e.preventDefault();
          handleBack();
        }
      } else if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    pathModalOpen,
    isFocusShielded,
    mobileSheetOpen,
    searchQuery,
    graphData.nodes,
    selectedId,
    handleFocusChange,
    navIndex,
    handleBack,
  ]);

  // Dropdown options: strictly global spoiler-visible characters (plus current focus if manually revealed)
  const characterOptions = useMemo(() => {
    return characters
      .filter(
        (c) =>
          c.id === actualFocusId ||
          !mounted ||
          !isArcSpoiler(c.arc, spoilerArc, allowedIfRoutes)
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({
        value: c.id,
        label: c.name,
        group: getArcMetadata(c.arc).slug.toUpperCase(),
      }));
  }, [characters, actualFocusId, mounted, spoilerArc, allowedIfRoutes]);

  const activeIfMeta = useMemo(
    () =>
      isInIfMode
        ? onlyIfRoutes.find((r) => r.slug === graphData.activeTimelineMode) ?? null
        : null,
    [isInIfMode, graphData.activeTimelineMode, onlyIfRoutes]
  );

  const blockedIfMeta = useMemo(
    () =>
      graphData.blockedTimelineMode
        ? onlyIfRoutes.find((r) => r.slug === graphData.blockedTimelineMode) ?? null
        : null,
    [graphData.blockedTimelineMode, onlyIfRoutes]
  );

  const tabOptions = useMemo(
    () => [
      { value: "canon", label: "Canon" },
      ...allowedIfOnly.map((r) => ({ value: r.slug, label: r.name.replace(/\s+IF$/i, " IF") })),
    ],
    [allowedIfOnly]
  );

  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return 0;
    return graphData.nodes.filter((n) => nodeMatchesSearchQuery(n, q)).length;
  }, [graphData.nodes, searchQuery]);

  // Jump suggestions for empty state
  const suggestionIds = useMemo(() => {
    return ["natsuki-subaru", "emilia", "rem", "wilhelm-van-astrea"]
      .filter((id) => id !== actualFocusId)
      .map((id) => characters.find((c) => c.id === id))
      .filter(
        (c): c is CharacterDetail =>
          Boolean(c && (!mounted || !isArcSpoiler(c.arc, spoilerArc, allowedIfRoutes)))
      );
  }, [actualFocusId, characters, mounted, spoilerArc, allowedIfRoutes]);

  const activeFilterCount =
    (familyFilter !== "all" ? 1 : 0) +
    (bondFilter !== "all" ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (activeArc < effectiveSpoilerArc ? 1 : 0);

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-3 sm:py-5 space-y-3 sm:space-y-3.5">
      {/* Page Header & Primary Controls */}
      <div className="flex flex-col gap-2.5 sm:gap-3">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-2.5 sm:gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--accent)]">
                Interactive Graph
              </span>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] px-2.5 py-0.5 text-[11px] font-mono font-medium text-[var(--text-muted)] transition-colors"
                title="Adjust global spoiler cutoff"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                Cutoff: Arc {spoilerArc}
                {effectiveSpoilerArc > spoilerArc ? ` (temp Arc ${effectiveSpoilerArc})` : ""}
              </button>
              {mounted && allowedIfOnly.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] px-2.5 py-0.5 text-[11px] font-mono text-[var(--text-faint)] transition-colors"
                >
                  IF routes hidden · Settings
                </button>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
              Character Relationships
            </h1>
          </div>

          {/* Focus selector + Timeline mode + Path + Diff + Mobile Filters + Admin */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-60">
              <CustomSelect
                value={actualFocusId}
                onChange={handleFocusChange}
                options={characterOptions}
                placeholder="Focus character..."
                ariaLabel="Select focus character"
                compact
                showSearch
              />
            </div>

            {mounted && allowedIfOnly.length > 0 && (
              allowedIfOnly.length <= 3 ? (
                <SlidingTabs
                  options={tabOptions}
                  value={graphData.activeTimelineMode}
                  onChange={handleModeChange}
                  ariaLabel="Timeline mode"
                />
              ) : (
                <div className="w-36 sm:w-40">
                  <CustomSelect
                    value={graphData.activeTimelineMode}
                    onChange={handleModeChange}
                    options={tabOptions.map((t) => ({ value: t.value, label: String(t.label) }))}
                    placeholder="Timeline mode"
                    ariaLabel="Timeline mode"
                    compact
                    showSearch={false}
                  />
                </div>
              )
            )}

            {isInIfMode && (
              <Button
                variant={diffMode ? "primary" : "secondary"}
                size="sm"
                className="t-press h-9 sm:h-8 text-xs font-mono"
                onClick={() => setDiffMode((d) => !d)}
              >
                Diff vs Canon
                {diffMode && canonDiff
                  ? ` (${canonDiff.changedCount + canonDiff.addedCount})`
                  : ""}
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              className="t-press h-9 sm:h-8 text-xs font-mono"
              onClick={() => setPathModalOpen(true)}
            >
              Find Path
            </Button>

            {!isFocusShielded && (
              <Button
                variant={mobileFiltersOpen || activeFilterCount > 0 ? "primary" : "secondary"}
                size="sm"
                className="md:hidden t-press h-9 text-xs font-mono ml-auto"
                onClick={() => setMobileFiltersOpen((o) => !o)}
                aria-expanded={mobileFiltersOpen}
              >
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </Button>
            )}

            {admin && validFocusCharacter && (
              <Button
                variant="secondary"
                size="sm"
                className="t-press h-9 sm:h-8 text-xs"
                onClick={() => openEditor({ type: "character", entry: validFocusCharacter })}
              >
                Edit relationships
              </Button>
            )}
          </div>
        </div>

        {/* History breadcrumbs (clean, no scrollbar chrome) + Arc Scrubber & Search */}
        {!isFocusShielded && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
            {/* Back / Forward + Breadcrumb strip */}
            <div className="flex items-center gap-1 min-w-0 flex-nowrap overflow-x-auto no-scrollbar">
              <Button
                variant="ghost"
                size="icon"
                disabled={navIndex === 0}
                onClick={handleBack}
                aria-label="Back to previous character"
                title="Back (B)"
                className="h-7 w-7 shrink-0 text-[var(--text-muted)]"
              >
                ←
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={navIndex >= navHistory.length - 1}
                onClick={handleForward}
                aria-label="Forward to next character"
                title="Forward"
                className="h-7 w-7 shrink-0 text-[var(--text-muted)]"
              >
                →
              </Button>
              <span className="h-4 w-px bg-[var(--border-subtle)] mx-0.5 shrink-0" aria-hidden="true" />
              <div className="flex items-center gap-1 text-xs min-w-0 flex-nowrap">
                {navHistory.slice(-6).map((id, offset) => {
                  const realIdx = Math.max(0, navHistory.length - 6) + offset;
                  const isCurrent = realIdx === navIndex;
                  const fullName = charNameById.get(id) ?? id;
                  return (
                    <React.Fragment key={`${id}-${realIdx}`}>
                      {offset > 0 && (
                        <span className="text-[var(--text-faint)] font-mono shrink-0" aria-hidden="true">
                          /
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleHistoryJump(realIdx)}
                        title={fullName}
                        className={`px-2 py-0.5 rounded-md font-mono text-[11px] max-w-[140px] truncate whitespace-nowrap transition-colors ${
                          isCurrent
                            ? "bg-[var(--accent-bg)] border border-[var(--accent-border)] text-[var(--accent)] font-semibold"
                            : "border border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                        }`}
                      >
                        {fullName}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Right: Arc Scrubber + Search highlight (always visible on md+, collapsible on mobile) */}
            <div
              className={`${
                mobileFiltersOpen ? "flex t-panel-in-top pt-2.5 border-t border-[var(--border-subtle)]" : "hidden"
              } md:flex flex-col sm:flex-row sm:items-center gap-3 shrink-0`}
            >
              {effectiveSpoilerArc > 1 && (
                <div className="flex items-center justify-between sm:justify-start gap-2.5">
                  <label
                    htmlFor="rel-arc-scrubber"
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono whitespace-nowrap"
                  >
                    <span
                      className={`rounded-md border px-2 py-0.5 font-semibold ${
                        activeArc < effectiveSpoilerArc
                          ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-main)]"
                      }`}
                    >
                      Arc {activeArc}
                    </span>
                  </label>
                  <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                    <span className="text-[10px] font-mono text-[var(--text-faint)] sm:hidden">1</span>
                    <input
                      id="rel-arc-scrubber"
                      type="range"
                      min={1}
                      max={effectiveSpoilerArc}
                      step={1}
                      value={activeArc}
                      onChange={(e) => setPreviewArc(Number(e.target.value))}
                      className="rel-range w-full sm:w-28 cursor-pointer"
                      aria-label="Preview relationship evolution by arc (capped at global spoiler cutoff)"
                    />
                    <span className="text-[10px] font-mono text-[var(--text-faint)] sm:hidden">
                      {effectiveSpoilerArc}
                    </span>
                    {activeArc < effectiveSpoilerArc && (
                      <button
                        type="button"
                        onClick={() => setPreviewArc(null)}
                        className="text-[10px] font-mono font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                      >
                        Latest
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="relative w-full sm:w-52">
                <svg
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-faint)]"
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
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && searchQuery.trim()) {
                      const first = graphData.nodes.find((n) =>
                        nodeMatchesSearchQuery(n, searchQuery)
                      );
                      if (first) handleSelectNode(first.character.id);
                    }
                  }}
                  placeholder="Highlight node…"
                  aria-label="Highlight matching relationships in the graph"
                  className={inputVariants({ size: "sm", className: "h-9 sm:h-8 text-xs pl-8 pr-11" })}
                />
                {searchQuery ? (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <span className="text-[10px] font-mono text-[var(--text-faint)]">
                      {searchMatchCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear highlight search"
                      className="text-[var(--text-faint)] hover:text-[var(--text-main)] text-xs px-0.5"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <kbd className="pointer-events-none hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[9px] font-mono text-[var(--text-faint)]">
                    F
                  </kbd>
                )}
              </div>
            </div>

            {/* Mobile-only filter pills inside the same crisp card */}
            {mobileFiltersOpen && (
              <div className="md:hidden t-panel-in-top pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter relationships by family"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFamilyFilter("all");
                      setSelectedId(null);
                    }}
                    className={`t-press inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      familyFilter === "all"
                        ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)] font-semibold"
                        : "border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-muted)]"
                    }`}
                  >
                    <span>All</span>
                    <span className="font-mono text-[11px] opacity-80">{graphData.familyCounts.all}</span>
                  </button>
                  {RELATIONSHIP_FAMILIES.map((family) => {
                    const meta = RELATIONSHIP_FAMILY_META[family];
                    const count = graphData.familyCounts[family];
                    const active = familyFilter === family;
                    return (
                      <button
                        key={family}
                        type="button"
                        onClick={() => {
                          setFamilyFilter(active ? "all" : family);
                          setSelectedId(null);
                        }}
                        className={`t-press inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-main)] font-semibold"
                            : "border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-muted)]"
                        } ${count === 0 && !active ? "opacity-50" : ""}`}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.colorVar }}
                          aria-hidden="true"
                        />
                        <span>{meta.shortLabel}</span>
                        <span className="font-mono text-[11px] opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="grid grid-cols-4 gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-0.5"
                  role="group"
                  aria-label="Filter by bond symmetry"
                >
                  {BOND_FILTER_OPTIONS.map((opt) => {
                    const active = bondFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setBondFilter(opt.value);
                          setSelectedId(null);
                        }}
                        className={`rounded-md px-1 py-1.5 text-[11px] font-mono whitespace-nowrap transition-colors ${
                          active
                            ? "bg-[var(--bg-elevated)] text-[var(--text-main)] font-semibold shadow-2xs border border-[var(--border-subtle)]"
                            : "border border-transparent text-[var(--text-faint)] hover:text-[var(--text-main)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Temporary placeholder data notice */}
        <div
          role="note"
          className="flex items-start sm:items-center gap-2.5 rounded-xl border border-[var(--unverified-border)] bg-[var(--unverified-bg)] px-3.5 py-2.5 text-xs text-[var(--unverified-text)]"
        >
          <svg
            className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v3.75m0 3.75h.008v-.008H12v.008zm9.303-2.626l-7.24-12.54a1.5 1.5 0 00-2.598 0l-7.24 12.54A1.5 1.5 0 005.524 18h12.952a1.5 1.5 0 001.299-2.25z"
            />
          </svg>
          <p className="leading-relaxed">
            <strong className="font-semibold">Temporary Notice:</strong> Current relationship entries and portraits are <strong>dummy placeholder data</strong> for preview purposes. Accurate, verified data will be added soon.
          </p>
        </div>

        {/* Disallowed ?mode= fallback notice */}
        {blockedIfMeta && dismissedBlockedMode !== blockedIfMeta.slug && (
          <div className="t-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
            <span>
              <strong className="text-[var(--text-main)]">{blockedIfMeta.name}</strong> is hidden by your spoiler settings. Showing Canon instead.
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" className="h-7 text-xs" onClick={() => setIsSettingsOpen(true)}>
                Open Settings
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setDismissedBlockedMode(blockedIfMeta.slug)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {/* Desktop Family & Bond Symmetry filter pills */}
        {!isFocusShielded && (
          <div className="hidden md:flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter relationships by family"
            >
              <button
                type="button"
                onClick={() => {
                  setFamilyFilter("all");
                  setSelectedId(null);
                }}
                className={`t-chip-in t-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  familyFilter === "all"
                    ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
                }`}
              >
                <span>All</span>
                <span className="font-mono text-[11px] opacity-80">{graphData.familyCounts.all}</span>
              </button>
              {RELATIONSHIP_FAMILIES.map((family) => {
                const meta = RELATIONSHIP_FAMILY_META[family];
                const count = graphData.familyCounts[family];
                const active = familyFilter === family;
                return (
                  <button
                    key={family}
                    type="button"
                    onClick={() => {
                      setFamilyFilter(active ? "all" : family);
                      setSelectedId(null);
                    }}
                    className={`t-chip-in t-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-main)] font-semibold"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
                    } ${count === 0 && !active ? "opacity-55" : ""}`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.colorVar }}
                      aria-hidden="true"
                    />
                    <span>{meta.shortLabel}</span>
                    <span className="font-mono text-[11px] opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              role="group"
              aria-label="Filter by bond symmetry"
            >
              {BOND_FILTER_OPTIONS.map((opt) => {
                const active = bondFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setBondFilter(opt.value);
                      setSelectedId(null);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-mono whitespace-nowrap transition-colors ${
                      active
                        ? "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-main)] font-semibold shadow-2xs"
                        : "border border-transparent text-[var(--text-faint)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]/50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area: Spoiler Shield OR Split Graph + Inspector */}
      {isFocusShielded && validFocusCharacter ? (
        <Card className="t-panel-in max-w-lg mx-auto my-12 p-6 sm:p-8 text-center space-y-4">
          <Badge variant="accent" size="sm" className="mx-auto">
            Spoilers Ahead · {getArcMetadata(validFocusCharacter.arc).slug.toUpperCase()}
          </Badge>
          <h2 className="text-xl font-bold text-[var(--text-main)]">
            {validFocusCharacter.name}
          </h2>
          <p className="text-sm text-[var(--text-muted)]">
            This character debuts past your global <strong>Arc {spoilerArc}</strong> spoiler cutoff. Revealing them will temporarily expand the cutoff for this view only without changing your saved settings.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Button
              variant="primary"
              size="sm"
              className="t-press"
              onClick={() => setRevealedIds((prev) => ({ ...prev, [actualFocusId]: true }))}
            >
              Reveal anyway
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="t-press"
              onClick={() => handleFocusChange(DEFAULT_FOCUS_CHARACTER_ID)}
            >
              Back to Natsuki Subaru
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 xl:col-span-9 space-y-3">
            <RelationshipGraph
              ref={graphRef}
              data={graphData}
              selectedId={selectedNode ? selectedId : null}
              hoveredId={hoveredId}
              onSelectNode={handleSelectNode}
              onHoverNode={setHoveredId}
              onFocusNode={handleFocusChange}
              spoilerArc={activeArc}
              activeIfName={activeIfMeta?.name ?? null}
              searchQuery={searchQuery}
              diffMode={Boolean(canonDiff)}
              diffStatusById={canonDiff?.statusById}
            />

            {/* Empty-state jump chips */}
            {graphData.nodes.length === 0 && suggestionIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-1">
                <span className="text-xs font-mono text-[var(--text-faint)]">Try jumping to:</span>
                {suggestionIds.map((c) => (
                  <Button
                    key={c.id}
                    variant="secondary"
                    size="sm"
                    className="h-7 text-xs t-press"
                    onClick={() => handleFocusChange(c.id)}
                  >
                    {c.name}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {/* Desktop sticky Inspector */}
          <div className="hidden lg:block lg:col-span-4 xl:col-span-3 sticky top-20">
            <RelationshipInspector
              data={graphData}
              selectedNode={selectedNode}
              spoilerArc={activeArc}
              ifRoutes={ifRoutes}
              onSelectNode={handleSelectNode}
              onFocusNode={handleFocusChange}
              diffMode={Boolean(canonDiff)}
              diffStatus={selectedNode && canonDiff ? canonDiff.statusById[selectedNode.character.id] : undefined}
              canonMatchNode={selectedNode && canonDiff ? canonDiff.canonNodeById[selectedNode.character.id] ?? null : undefined}
            />
          </div>

          {/* Mobile inline overview when no sheet is open */}
          <div className="lg:hidden">
            {!selectedNode && (
              <RelationshipInspector
                data={graphData}
                selectedNode={null}
                spoilerArc={activeArc}
                ifRoutes={ifRoutes}
                onSelectNode={handleSelectNode}
                onFocusNode={handleFocusChange}
              />
            )}
          </div>
        </div>
      )}

      {/* Mobile bottom sheet Inspector (with swipe-down to dismiss & iOS safe area) */}
      {mobileSheetOpen && selectedNode && !isFocusShielded && (
        <div
          className="t-sheet t-backdrop-in lg:hidden fixed inset-0 z-50 flex items-end bg-black/45"
          data-side="bottom"
          data-state="open"
          role="dialog"
          aria-modal="true"
          aria-label={`Relationship details for ${selectedNode.character.name}`}
          onClick={() => {
            setSheetDragY(0);
            setMobileSheetOpen(false);
            lastFocusedRef.current?.focus();
          }}
        >
          <div
            ref={mobileSheetRef}
            tabIndex={-1}
            className="t-sheet-panel t-sheet-in-bottom w-full max-h-[84vh] overflow-y-auto rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl ui-scrollbar"
            style={
              sheetDragY > 0
                ? { transform: `translateY(${sheetDragY}px)`, transition: "none" }
                : undefined
            }
            onClick={(e) => e.stopPropagation()}
          >
            {/* Swipe-down drag handle */}
            <div
              className="sticky top-0 z-10 flex justify-center pt-2.5 pb-2 bg-[var(--bg-surface)] touch-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                sheetDragStartYRef.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (sheetDragStartYRef.current === null) return;
                const dy = e.clientY - sheetDragStartYRef.current;
                setSheetDragY(dy > 0 ? dy : 0);
              }}
              onPointerUp={(e) => {
                if (sheetDragStartYRef.current === null) return;
                const dy = e.clientY - sheetDragStartYRef.current;
                sheetDragStartYRef.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (dy > 72) {
                  setSheetDragY(0);
                  setMobileSheetOpen(false);
                  lastFocusedRef.current?.focus();
                } else {
                  setSheetDragY(0);
                }
              }}
              onPointerCancel={() => {
                sheetDragStartYRef.current = null;
                setSheetDragY(0);
              }}
            >
              <div className="h-1.5 w-11 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
            </div>
            <RelationshipInspector
              data={graphData}
              selectedNode={selectedNode}
              spoilerArc={activeArc}
              ifRoutes={ifRoutes}
              onSelectNode={handleSelectNode}
              onFocusNode={handleFocusChange}
              inMobileSheet
              diffMode={Boolean(canonDiff)}
              diffStatus={canonDiff ? canonDiff.statusById[selectedNode.character.id] : undefined}
              canonMatchNode={canonDiff ? canonDiff.canonNodeById[selectedNode.character.id] ?? null : undefined}
              onCloseMobile={() => {
                setSheetDragY(0);
                setMobileSheetOpen(false);
                lastFocusedRef.current?.focus();
              }}
            />
          </div>
        </div>
      )}

      {/* Shortest Path Finder Modal */}
      <RelationshipPathModal
        open={pathModalOpen}
        onOpenChange={setPathModalOpen}
        characters={characters}
        visibleOptions={characterOptions}
        defaultFromId={actualFocusId}
        spoilerArc={activeArc}
        allowedIfRoutes={allowedIfRoutes}
        timelineMode={graphData.activeTimelineMode}
        ifRoutes={ifRoutes}
        onFocusCharacter={handleFocusChange}
      />
    </div>
  );
}
