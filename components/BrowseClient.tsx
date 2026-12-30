"use client";

import React, { useState, useMemo, useEffect, useCallback, useDeferredValue } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { QnaEntry, TriviaEntry, ArchiveEntry, ArcConfig, IfRouteConfig } from "../lib/schema";
import { QnaCard } from "./QnaCard";
import { TriviaCard } from "./TriviaCard";
import { usePreferences } from "../lib/preferences";
import { CustomSelect, SelectOption } from "./CustomSelect";
import { CustomMultiSelect, MultiSelectOption } from "./CustomMultiSelect";
import { SlidingTabs } from "./ui";
import { getEntryDate, getYearFromDate } from "../lib/date-utils";
import { dispatchUrlChange } from "../lib/navigation-events";
import { useAdmin } from "../lib/admin-auth";
import { mergeOverlayEntries } from "../lib/shard-client";
import {
  hasAnyAdvancedCriteria,
  matchesAdvancedQuery,
  parseAdvancedQuery,
} from "../lib/advanced-search";

interface BrowseClientProps {
  allQnas: QnaEntry[];
  allTrivia?: TriviaEntry[];
  arcs: ArcConfig[];
  ifRoutes: IfRouteConfig[];
  characters: string[];
  topics: string[];
}

const ITEMS_PER_PAGE = 30;

function parseArrayParam(param: string | null): string[] {
  if (!param || param === "all") return [];
  return param.split(",").map((s) => s.trim()).filter(Boolean);
}

function parseVerifiedParam(param: string | null): "all" | "verified" | "unverified" {
  if (param === "true" || param === "verified") return "verified";
  if (param === "false" || param === "unverified") return "unverified";
  return "all";
}

interface PaginationNavProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  position: "top" | "bottom";
}

function PaginationNav({
  currentPage,
  totalPages,
  onPageChange,
  position,
}: PaginationNavProps) {
  if (totalPages <= 1) return null;

  const pages: (number | "...")[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else if (currentPage <= 4) {
    pages.push(1, 2, 3, 4, 5, "...", totalPages);
  } else if (currentPage >= totalPages - 3) {
    pages.push(1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
  } else {
    pages.push(1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages);
  }

  const borderClass =
    position === "top"
      ? "pb-3 border-b border-[var(--border-subtle)]"
      : "pt-6 border-t border-[var(--border-subtle)]";

  return (
    <nav
      aria-label={`Pagination Navigation (${position})`}
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 ${borderClass} text-xs sm:text-sm`}
    >
      <div className="flex items-center justify-between w-full sm:w-auto gap-2">
        <button
          type="button"
          disabled={currentPage === 1}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-medium text-[var(--text-main)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-2xs inline-flex items-center gap-1"
        >
          <span>←</span>
          <span>Previous</span>
        </button>

        {/* Mobile page status */}
        <span className="sm:hidden font-mono text-xs text-[var(--text-muted)] font-medium">
          Page {currentPage} of {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          className="px-3.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-medium text-[var(--text-main)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-2xs inline-flex items-center gap-1"
        >
          <span>Next</span>
          <span>→</span>
        </button>
      </div>

      {/* Desktop / Laptop page numbers with ellipsis */}
      <div className="hidden sm:flex items-center gap-1.5">
        {pages.map((item, idx) =>
          item === "..." ? (
            <span
              key={`ellipsis-${position}-${idx}`}
              className="w-8 h-8 flex items-center justify-center font-mono text-xs text-[var(--text-muted)] select-none"
            >
              …
            </span>
          ) : (
            <button
              key={`page-${position}-${item}`}
              type="button"
              onClick={() => onPageChange(item)}
              aria-current={currentPage === item ? "page" : undefined}
              className={`t-pager-btn w-8 h-8 rounded-lg text-xs font-mono font-semibold cursor-pointer shadow-2xs ${
                currentPage === item
                  ? "bg-[var(--accent-solid)] text-white font-bold"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              {item}
            </button>
          )
        )}
      </div>

      {/* Total Indicator for desktop */}
      <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-[var(--text-muted)]">
        <span>Total {totalPages} Pages</span>
      </div>
    </nav>
  );
}

export function BrowseClient({
  allQnas,
  allTrivia = [],
  arcs,
  ifRoutes,
  characters: initialCharacters,
  topics: initialTopics,
}: BrowseClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { spoilerArc, allowedIfRoutes, toggleIfRoute } = usePreferences();

  // Multi-Filter states initialized from URL query params
  const [selectedArcs, setSelectedArcs] = useState<string[]>(() => {
    return parseArrayParam(
      searchParams.get("arcs") || searchParams.get("arc") || searchParams.get("ifRoute")
    );
  });
  const [selectedCharacters, setSelectedCharacters] = useState<string[]>(() => {
    return parseArrayParam(
      searchParams.get("characters") || searchParams.get("character")
    );
  });
  const [characterMatchMode, setCharacterMatchMode] = useState<"all" | "any">(() => {
    const m = searchParams.get("charMatch") || searchParams.get("charMode");
    return m === "any" ? "any" : "all"; // Default to "all" (e.g. tagged BOTH Emilia and Subaru)
  });
  const [selectedTopics, setSelectedTopics] = useState<string[]>(() => {
    return parseArrayParam(
      searchParams.get("topics") || searchParams.get("topic")
    );
  });
  const [topicMatchMode, setTopicMatchMode] = useState<"all" | "any">(() => {
    const m = searchParams.get("topicMatch") || searchParams.get("topicMode");
    return m === "all" ? "all" : "any";
  });
  const [selectedYears, setSelectedYears] = useState<string[]>(() => {
    return parseArrayParam(
      searchParams.get("years") || searchParams.get("year")
    );
  });
  const [verifiedFilter, setVerifiedFilter] = useState<"all" | "verified" | "unverified">(() => {
    return parseVerifiedParam(searchParams.get("verified"));
  });
  const [entryTypeFilter, setEntryTypeFilter] = useState<"all" | "qna" | "trivia">(() => {
    const t = searchParams.get("type");
    if (t === "qna" || t === "trivia") return t;
    return "all";
  });
  const [searchFilter, setSearchFilter] = useState<string>(() => {
    return searchParams.get("search") || searchParams.get("q") || "";
  });
  const [includeWords, setIncludeWords] = useState<string>(() => searchParams.get("include") || "");
  const [excludeWords, setExcludeWords] = useState<string>(() => searchParams.get("exclude") || "");
  const [exactPhrase, setExactPhrase] = useState<string>(() => searchParams.get("phrase") || "");
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState<boolean>(() =>
    Boolean(searchParams.get("include") || searchParams.get("exclude") || searchParams.get("phrase"))
  );
  const deferredSearchFilter = useDeferredValue(searchFilter);
  const deferredIncludeWords = useDeferredValue(includeWords);
  const deferredExcludeWords = useDeferredValue(excludeWords);
  const deferredExactPhrase = useDeferredValue(exactPhrase);

  const [sortBy, setSortBy] = useState<"canon" | "recent" | "oldest" | "date-desc" | "date-asc">("canon");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState<boolean>(false);

  const { overlay } = useAdmin();

  // Combine Q&A and Trivia into a unified archive list (merging live D1 overlay)
  const combinedEntries = useMemo<ArchiveEntry[]>(() => {
    const mergedQnas = mergeOverlayEntries(allQnas, overlay.qnas);
    const mergedTrivia = mergeOverlayEntries(allTrivia, overlay.trivia);
    const qnas: ArchiveEntry[] = mergedQnas.map((q) => ({ entryType: "qna" as const, ...q }));
    const trivias: ArchiveEntry[] = mergedTrivia.map((t) => ({ entryType: "trivia" as const, ...t }));
    return [...qnas, ...trivias];
  }, [allQnas, allTrivia, overlay.qnas, overlay.trivia]);

  // Pre-index entries: compute all lowercase fields once when entries change.
  // filteredEntries reads from this instead of calling .toLowerCase() per keystroke per entry.
  const indexedEntries = useMemo(() => {
    return combinedEntries.map((entry) => {
      const idLower = entry.id.toLowerCase();
      const charsLower = entry.characters.map((c) => c.toLowerCase());
      const topicsLower = entry.topics.map((t) => t.toLowerCase());
      const yearStr = getYearFromDate(getEntryDate(entry)) ?? "";

      let qText = "";
      let aText = "";
      let tTitle = "";
      if (entry.entryType === "qna") {
        qText = entry.question.toLowerCase();
        aText = entry.answer.toLowerCase();
      } else {
        aText = entry.text.toLowerCase();
        tTitle = (entry.title || "").toLowerCase();
      }

      return { entry, idLower, charsLower, topicsLower, yearStr, qText, aText, tTitle };
    });
  }, [combinedEntries]);

  const syncFiltersFromUrl = useCallback(
    (urlOrParams?: string | URLSearchParams) => {
      let sp: URLSearchParams;
      if (urlOrParams instanceof URLSearchParams) {
        sp = urlOrParams;
      } else if (typeof urlOrParams === "string") {
        try {
          sp = new URL(urlOrParams, window.location.origin).searchParams;
        } catch {
          sp = new URLSearchParams(urlOrParams.startsWith("?") ? urlOrParams : `?${urlOrParams}`);
        }
      } else if (typeof window !== "undefined") {
        sp = new URLSearchParams(window.location.search);
      } else {
        sp = searchParams;
      }

      React.startTransition(() => {
        setSelectedArcs(
          parseArrayParam(sp.get("arcs") || sp.get("arc") || sp.get("ifRoute"))
        );
        setSelectedCharacters(
          parseArrayParam(sp.get("characters") || sp.get("character"))
        );
        const cMatch = sp.get("charMatch") || sp.get("charMode");
        setCharacterMatchMode(cMatch === "any" ? "any" : "all");

        setSelectedTopics(
          parseArrayParam(sp.get("topics") || sp.get("topic"))
        );
        const tMatch = sp.get("topicMatch") || sp.get("topicMode");
        setTopicMatchMode(tMatch === "all" ? "all" : "any");

        setSelectedYears(
          parseArrayParam(sp.get("years") || sp.get("year"))
        );

        setVerifiedFilter(parseVerifiedParam(sp.get("verified")));
        const typeParam = sp.get("type");
        setEntryTypeFilter(typeParam === "qna" || typeParam === "trivia" ? typeParam : "all");
        setSearchFilter(sp.get("search") || sp.get("q") || "");
        const inc = sp.get("include") || "";
        const exc = sp.get("exclude") || "";
        const phr = sp.get("phrase") || "";
        setIncludeWords(inc);
        setExcludeWords(exc);
        setExactPhrase(phr);
        if (inc || exc || phr) setIsAdvancedSearchOpen(true);
        setCurrentPage(1);
      });
    },
    [searchParams]
  );

  useEffect(() => {
    const handleUrlChange = (e?: Event) => {
      const customEvent = e as CustomEvent<string> | undefined;
      const detail = customEvent?.detail;
      syncFiltersFromUrl(detail);
    };

    window.addEventListener("popstate", handleUrlChange);
    window.addEventListener("od-lagna-urlchange", handleUrlChange);

    return () => {
      window.removeEventListener("popstate", handleUrlChange);
      window.removeEventListener("od-lagna-urlchange", handleUrlChange);
    };
  }, [syncFiltersFromUrl]);

  // Sync when Next.js useSearchParams updates
  useEffect(() => {
    syncFiltersFromUrl(searchParams);
  }, [searchParams, syncFiltersFromUrl]);

  // Derive all unique characters and topics from combined entries and initial registries
  const allCharacters = useMemo(() => {
    const set = new Set(initialCharacters);
    for (const entry of combinedEntries) {
      for (const c of entry.characters) set.add(c);
    }
    return Array.from(set).sort();
  }, [initialCharacters, combinedEntries]);

  const allTopics = useMemo(() => {
    const set = new Set(initialTopics);
    for (const entry of combinedEntries) {
      for (const t of entry.topics) set.add(t);
    }
    return Array.from(set).sort();
  }, [initialTopics, combinedEntries]);

  // Arc options with counts for CustomMultiSelect
  const arcOptions = useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const entry of combinedEntries) {
      counts.set(entry.arc, (counts.get(entry.arc) || 0) + 1);
    }
    return [
      {
        value: "general",
        label: "General / No Story Spoilers",
        count: counts.get("general") || 0,
      },
      ...arcs.map((a) => ({
        value: a.slug,
        label: `Arc ${a.order}: ${a.name}`,
        group: "Canonical Arcs",
        count: counts.get(a.slug) || 0,
      })),
      ...ifRoutes.map((r) => ({
        value: r.slug,
        label: r.name,
        group: r.type === "side-story" ? "Side Stories" : "IF Routes",
        count: counts.get(r.slug) || 0,
      })),
    ];
  }, [arcs, ifRoutes, combinedEntries]);

  // Character options with counts for CustomMultiSelect
  const characterOptions = useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const entry of combinedEntries) {
      for (const c of entry.characters) {
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    return allCharacters.map((c) => ({
      value: c,
      label: c,
      count: counts.get(c) || 0,
    }));
  }, [allCharacters, combinedEntries]);

  // Topic options with counts for CustomMultiSelect
  const topicOptions = useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const entry of combinedEntries) {
      for (const t of entry.topics) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return allTopics.map((t) => ({
      value: t,
      label: t,
      count: counts.get(t) || 0,
    }));
  }, [allTopics, combinedEntries]);

  // Year options derived from entries with valid dates
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const entry of combinedEntries) {
      const y = getYearFromDate(getEntryDate(entry));
      if (y) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [combinedEntries]);

  const yearOptions = useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const entry of combinedEntries) {
      const y = getYearFromDate(getEntryDate(entry));
      if (y) counts.set(y, (counts.get(y) || 0) + 1);
    }
    return availableYears.map((y) => ({
      value: y,
      label: y,
      count: counts.get(y) || 0,
    }));
  }, [availableYears, combinedEntries]);

  // Sort options for CustomSelect
  const sortOptions: SelectOption[] = [
    { value: "canon", label: "Canon Arc Order" },
    { value: "recent", label: "Recently Added (ID ↓)" },
    { value: "oldest", label: "Oldest (ID ↑)" },
    { value: "date-desc", label: "Date: Newest First" },
    { value: "date-asc", label: "Date: Oldest First" },
  ];

  // Tag click helper: toggle character or topic in active multi-select
  const handleTagClick = (type: "character" | "topic", tag: string) => {
    if (type === "character") {
      const exists = selectedCharacters.some((c) => c.toLowerCase() === tag.toLowerCase());
      const next = exists
        ? selectedCharacters.filter((c) => c.toLowerCase() !== tag.toLowerCase())
        : [...selectedCharacters, tag];
      setSelectedCharacters(next);
      setCurrentPage(1);
    } else {
      const exists = selectedTopics.some((t) => t.toLowerCase() === tag.toLowerCase());
      const next = exists
        ? selectedTopics.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...selectedTopics, tag];
      setSelectedTopics(next);
      setCurrentPage(1);
    }
  };

  // Filter items — reads from indexedEntries (pre-lowercased fields) instead of
  // computing .toLowerCase() on every field per entry per keystroke.
  const filteredEntries = useMemo(() => {
    const parsedQuery = parseAdvancedQuery(
      deferredSearchFilter,
      deferredIncludeWords,
      deferredExcludeWords,
      deferredExactPhrase
    );
    const hasQuery = hasAnyAdvancedCriteria(parsedQuery);

    // Pre-parse ID query shape once, outside the per-entry loop
    const rawTrimmed = parsedQuery.rawClean.replace(/^#/, "");
    const isTriviaSearch = /^tr[-_\s]?\d+/i.test(rawTrimmed);
    const numericIdQuery = rawTrimmed.replace(/^(qna|tr)[\s#-]+/i, "").trim();
    const isNumeric = /^\d+$/.test(numericIdQuery);

    return indexedEntries
      .filter(({ entry, idLower, charsLower, topicsLower, yearStr, qText, aText, tTitle }) => {
        // Entry Type filter
        if (entryTypeFilter !== "all" && entry.entryType !== entryTypeFilter) {
          return false;
        }

        // Arcs multi-filter
        if (selectedArcs.length > 0 && !selectedArcs.includes(entry.arc)) {
          return false;
        }

        // Character multi-filter (supports "all" and "any" match mode)
        if (selectedCharacters.length > 0) {
          const matchSingleChar = (sc: string) => {
            const scl = sc.toLowerCase();
            return charsLower.some(
              (ec) =>
                ec === scl ||
                ec.includes(`(${scl})`) ||
                ec.startsWith(`${scl} (`) ||
                scl.includes(`(${ec})`) ||
                scl.startsWith(`${ec} (`)
            );
          };

          if (characterMatchMode === "all") {
            if (!selectedCharacters.every(matchSingleChar)) return false;
          } else {
            if (!selectedCharacters.some(matchSingleChar)) return false;
          }
        }

        // Topic multi-filter
        if (selectedTopics.length > 0) {
          if (topicMatchMode === "all") {
            if (!selectedTopics.every((st) => topicsLower.includes(st.toLowerCase()))) return false;
          } else {
            if (!selectedTopics.some((st) => topicsLower.includes(st.toLowerCase()))) return false;
          }
        }

        // Year multi-filter
        if (selectedYears.length > 0) {
          if (!yearStr || !selectedYears.includes(yearStr)) return false;
        }

        // Verified filter
        if (verifiedFilter === "verified" && !entry.verified) {
          return false;
        }
        if (verifiedFilter === "unverified" && entry.verified) {
          return false;
        }

        // Text search filter (include/exclude words, exact phrases, tags, ID)
        if (hasQuery) {
          const exactIdMatch =
            parsedQuery.excludeTokens.length === 0 &&
            parsedQuery.phrases.length === 0 &&
            Boolean(rawTrimmed) &&
            (idLower === rawTrimmed ||
              (isTriviaSearch && idLower === rawTrimmed.replace(/\s+/g, "-")) ||
              (isNumeric &&
                (idLower === numericIdQuery.padStart(4, "0") ||
                  parseInt(idLower.replace(/^tr-/, ""), 10).toString() === numericIdQuery)));

          if (exactIdMatch) return true;

          const haystack = `${idLower} ${qText} ${aText} ${tTitle} ${charsLower.join(" ")} ${topicsLower.join(" ")}`;
          if (!matchesAdvancedQuery(haystack, parsedQuery)) {
            return false;
          }
        }

        return true;
      })
      .map(({ entry }) => entry);
  }, [
    indexedEntries,
    entryTypeFilter,
    selectedArcs,
    selectedCharacters,
    characterMatchMode,
    selectedTopics,
    topicMatchMode,
    selectedYears,
    verifiedFilter,
    deferredSearchFilter,
    deferredIncludeWords,
    deferredExcludeWords,
    deferredExactPhrase,
  ]);

  // Sorting
  const sortedEntries = useMemo(() => {
    const list = [...filteredEntries];

    const arcOrderMap = new Map<string, number>();
    arcs.forEach((a) => arcOrderMap.set(a.slug, a.order));
    ifRoutes.forEach((r, idx) => arcOrderMap.set(r.slug, 100 + idx));
    arcOrderMap.set("general", 999);

    if (sortBy === "canon") {
      list.sort((a, b) => {
        const orderA = arcOrderMap.get(a.arc) ?? 500;
        const orderB = arcOrderMap.get(b.arc) ?? 500;
        if (orderA !== orderB) return orderA - orderB;
        return a.id.localeCompare(b.id);
      });
    } else if (sortBy === "recent") {
      list.sort((a, b) => b.id.localeCompare(a.id));
    } else if (sortBy === "oldest") {
      list.sort((a, b) => a.id.localeCompare(b.id));
    } else if (sortBy === "date-desc") {
      list.sort((a, b) => {
        const dateA = getEntryDate(a);
        const dateB = getEntryDate(b);
        const timeA = dateA ? new Date(dateA).getTime() : -Infinity;
        const timeB = dateB ? new Date(dateB).getTime() : -Infinity;
        if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
          return timeB - timeA;
        }
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
        return b.id.localeCompare(a.id);
      });
    } else if (sortBy === "date-asc") {
      list.sort((a, b) => {
        const dateA = getEntryDate(a);
        const dateB = getEntryDate(b);
        const timeA = dateA ? new Date(dateA).getTime() : Infinity;
        const timeB = dateB ? new Date(dateB).getTime() : Infinity;
        if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
          return timeA - timeB;
        }
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
        return a.id.localeCompare(b.id);
      });
    }

    return list;
  }, [filteredEntries, sortBy, arcs, ifRoutes]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(sortedEntries.length / ITEMS_PER_PAGE));
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentEntries = sortedEntries.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // IF routes selected that are currently gated by user spoiler settings
  const gatedSelectedIfRoutes = useMemo(() => {
    return ifRoutes.filter(
      (r) => selectedArcs.includes(r.slug) && !allowedIfRoutes.includes(r.slug)
    );
  }, [ifRoutes, selectedArcs, allowedIfRoutes]);

  // Sync active filters to URL search parameters for deep-linking and bookmarking
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (entryTypeFilter !== "all") params.set("type", entryTypeFilter);
    if (selectedArcs.length > 0) params.set("arcs", selectedArcs.join(","));
    if (selectedCharacters.length > 0) {
      params.set("characters", selectedCharacters.join(","));
      if (characterMatchMode === "any") params.set("charMatch", "any");
    }
    if (selectedTopics.length > 0) {
      params.set("topics", selectedTopics.join(","));
      if (topicMatchMode === "all") params.set("topicMatch", "all");
    }
    if (selectedYears.length > 0) params.set("years", selectedYears.join(","));
    if (verifiedFilter === "verified") params.set("verified", "verified");
    if (verifiedFilter === "unverified") params.set("verified", "unverified");
    if (searchFilter.trim()) params.set("search", searchFilter.trim());
    if (includeWords.trim()) params.set("include", includeWords.trim());
    if (excludeWords.trim()) params.set("exclude", excludeWords.trim());
    if (exactPhrase.trim()) params.set("phrase", exactPhrase.trim());

    const newQuery = params.toString();
    const currentQuery = window.location.search.replace(/^\?/, "");
    if (newQuery !== currentQuery) {
      const newUrl = newQuery ? `/browse?${newQuery}` : "/browse";
      window.history.replaceState(null, "", newUrl);
    }
  }, [
    entryTypeFilter,
    selectedArcs,
    selectedCharacters,
    characterMatchMode,
    selectedTopics,
    topicMatchMode,
    selectedYears,
    verifiedFilter,
    searchFilter,
    includeWords,
    excludeWords,
    exactPhrase,
  ]);

  // Handle deep-link scrolling to ?id=0001 or ?id=TR-0001 (auto switches to correct page)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const searchId = searchParams.get("id") || searchParams.get("qna");
    const hashId = window.location.hash
      ? window.location.hash.slice(1).replace(/^(qna|trivia)-/, "")
      : null;
    const targetId = searchId || hashId;

    if (targetId) {
      const isTrivia = /^tr[-_\s]?\d+/i.test(targetId);
      const cleanTargetId = isTrivia
        ? targetId.toUpperCase().replace(/\s+/g, "-")
        : targetId.replace(/^#/, "").replace(/^qna[\s#-]+/i, "").trim();
      const isNum = !isTrivia && /^\d+$/.test(cleanTargetId);

      const itemIndex = sortedEntries.findIndex((e) => {
        if (e.id === targetId || e.id === cleanTargetId) return true;
        if (isTrivia) {
          return e.id.toLowerCase() === targetId.toLowerCase();
        }
        return isNum && (e.id === cleanTargetId.padStart(4, "0") || parseInt(e.id, 10).toString() === cleanTargetId);
      });

      if (itemIndex !== -1) {
        const targetPage = Math.floor(itemIndex / ITEMS_PER_PAGE) + 1;
        setTimeout(() => {
          setCurrentPage((prev) => (prev !== targetPage ? targetPage : prev));
          const el =
            document.getElementById(`qna-${targetId}`) ||
            document.getElementById(`trivia-${targetId}`) ||
            document.getElementById(`qna-${cleanTargetId}`) ||
            document.getElementById(`trivia-${cleanTargetId}`) ||
            (isNum ? document.getElementById(`qna-${cleanTargetId.padStart(4, "0")}`) : null);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 50);
      }
    }
  }, [sortedEntries, searchParams]);

  // Active filters count
  const hasActiveFilters =
    entryTypeFilter !== "all" ||
    selectedArcs.length > 0 ||
    selectedCharacters.length > 0 ||
    selectedTopics.length > 0 ||
    selectedYears.length > 0 ||
    verifiedFilter !== "all" ||
    searchFilter.trim() !== "" ||
    includeWords.trim() !== "" ||
    excludeWords.trim() !== "" ||
    exactPhrase.trim() !== "";

  const clearAllFilters = () => {
    setEntryTypeFilter("all");
    setSelectedArcs([]);
    setSelectedCharacters([]);
    setCharacterMatchMode("all");
    setSelectedTopics([]);
    setTopicMatchMode("any");
    setSelectedYears([]);
    setVerifiedFilter("all");
    setSearchFilter("");
    setIncludeWords("");
    setExcludeWords("");
    setExactPhrase("");
    setCurrentPage(1);
    if (typeof window !== "undefined" && window.location.search) {
      router.push("/browse");
      dispatchUrlChange("/browse");
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-8 space-y-8">
      {/* Header & Spoiler Quick-Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
            Browse Archive
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Explore {allQnas.length} author Q&amp;As and {allTrivia.length} trivia statements across canon arcs and IF timelines.
          </p>
        </div>

        {/* Current spoiler state badge */}
        <div className="flex items-center gap-2">
          <div className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            <span>
              Cutoff: <strong>Arc {spoilerArc}</strong>
            </span>
            <span className="text-[var(--text-faint)]">|</span>
            <span>
              IF Routes:{" "}
              <strong>
                {allowedIfRoutes.length === 0
                  ? "Hidden"
                  : allowedIfRoutes.length === ifRoutes.length
                  ? "All Included"
                  : `${allowedIfRoutes.length}/${ifRoutes.length} Allowed`}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: Sidebar Filters + Card List */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Mobile Filter Toggle Button */}
        <div className="lg:hidden flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setIsFilterDrawerOpen(!isFilterDrawerOpen)}
            className="flex-1 py-2.5 px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm font-semibold flex items-center justify-center gap-2 text-[var(--text-main)]"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            <span>{isFilterDrawerOpen ? "Hide Filters" : "Filter & Refine"}</span>
            {hasActiveFilters && (
              <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            )}
          </button>
        </div>

        {/* Filter Sidebar */}
        <aside
          className={`lg:block space-y-6 ${
            isFilterDrawerOpen ? "block t-panel-in-top" : "hidden"
          } p-5 lg:p-0 rounded-xl border lg:border-none border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:bg-transparent`}
        >
          {/* Entry Type Filter Toggle */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Entry Type
            </label>
            <SlidingTabs
              ariaLabel="Entry type filter"
              fullWidth
              value={entryTypeFilter}
              onChange={(val) => {
                setEntryTypeFilter(val);
                setCurrentPage(1);
              }}
              options={[
                { value: "all", label: `All (${combinedEntries.length})` },
                { value: "qna", label: `Q&A (${allQnas.length})` },
                { value: "trivia", label: `Trivia (${allTrivia.length})` },
              ]}
              className="w-full p-1 rounded-lg bg-[var(--bg-surface)] [--tabs-text-active:#ffffff]"
              pillClassName="bg-[var(--accent)] border-transparent"
              tabClassName="py-1.5 px-1 text-[11px] sm:text-xs aria-selected:font-bold"
            />
          </div>

          {/* Quick Search + Advanced Search */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="filter-search" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Filter By Keyword
              </label>
              <button
                type="button"
                onClick={() => setIsAdvancedSearchOpen((v) => !v)}
                className="text-[11px] font-mono font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                {isAdvancedSearchOpen ? "Hide Advanced" : "Advanced"}
                {(includeWords.trim() || excludeWords.trim() || exactPhrase.trim()) && " •"}
              </button>
            </div>
            <input
              id="filter-search"
              type="text"
              value={searchFilter}
              onChange={(e) => {
                setSearchFilter(e.target.value);
                setCurrentPage(1);
              }}
              placeholder='Keyword, -exclude, "exact phrase"...'
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
            />
            {isAdvancedSearchOpen && (
              <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[var(--text-faint)]">
                    Must include words
                  </label>
                  <input
                    type="text"
                    value={includeWords}
                    onChange={(e) => {
                      setIncludeWords(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="e.g. magic, gate"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[var(--text-faint)]">
                    Exclude words
                  </label>
                  <input
                    type="text"
                    value={excludeWords}
                    onChange={(e) => {
                      setExcludeWords(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="e.g. reinhard, anime"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono uppercase text-[var(--text-faint)]">
                    Exact phrase
                  </label>
                  <input
                    type="text"
                    value={exactPhrase}
                    onChange={(e) => {
                      setExactPhrase(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder='e.g. "sword saint"'
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Arc / Storyline Multi-Selector */}
          <div className="space-y-1.5">
            <label htmlFor="arc-select" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Arc / Storyline
            </label>
            <CustomMultiSelect
              id="arc-select"
              values={selectedArcs}
              onChange={(vals) => {
                setSelectedArcs(vals);
                setCurrentPage(1);
              }}
              options={arcOptions}
              placeholder="All Arcs & Storylines"
              showSearch={true}
            />
          </div>

          {/* Character Multi-Selector with Match Mode */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="char-select" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Characters ({allCharacters.length})
              </label>
            </div>
            <CustomMultiSelect
              id="char-select"
              values={selectedCharacters}
              onChange={(vals) => {
                setSelectedCharacters(vals);
                setCurrentPage(1);
              }}
              options={characterOptions}
              placeholder="All Characters"
              showSearch={true}
              matchMode={characterMatchMode}
              onMatchModeChange={(mode) => {
                setCharacterMatchMode(mode);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Topic Multi-Selector with Match Mode */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="topic-select" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Topics ({allTopics.length})
              </label>
            </div>
            <CustomMultiSelect
              id="topic-select"
              values={selectedTopics}
              onChange={(vals) => {
                setSelectedTopics(vals);
                setCurrentPage(1);
              }}
              options={topicOptions}
              placeholder="All Topics"
              showSearch={true}
              matchMode={topicMatchMode}
              onMatchModeChange={(mode) => {
                setTopicMatchMode(mode);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Year Multi-Selector */}
          {availableYears.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="year-select" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Year ({availableYears.length})
              </label>
              <CustomMultiSelect
                id="year-select"
                values={selectedYears}
                onChange={(vals) => {
                  setSelectedYears(vals);
                  setCurrentPage(1);
                }}
                options={yearOptions}
                placeholder="All Years"
                showSearch={false}
              />
            </div>
          )}

          {/* Verification Status Filter Toggle */}
          <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <label className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Verification Status
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setVerifiedFilter("all");
                  setCurrentPage(1);
                }}
                className={`py-1.5 px-2 rounded-md text-center transition-colors cursor-pointer ${
                  verifiedFilter === "all"
                    ? "bg-[var(--accent-solid)] text-white font-bold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerifiedFilter(verifiedFilter === "verified" ? "all" : "verified");
                  setCurrentPage(1);
                }}
                className={`py-1.5 px-2 rounded-md text-center transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                  verifiedFilter === "verified"
                    ? "bg-[var(--verified-bg)] text-[var(--verified-text)] border border-[var(--verified-border)] font-bold shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>Verified</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerifiedFilter(verifiedFilter === "unverified" ? "all" : "unverified");
                  setCurrentPage(1);
                }}
                className={`py-1.5 px-2 rounded-md text-center transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                  verifiedFilter === "unverified"
                    ? "bg-[var(--unverified-bg)] text-[var(--unverified-text)] border border-[var(--unverified-border)] font-bold shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
                <span>Unverified</span>
              </button>
            </div>
          </div>

          {/* Clear button if active filters */}
          {hasActiveFilters && (
            <div className="pt-2">
              <button
                type="button"
                onClick={clearAllFilters}
                className="w-full py-1.5 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          )}
        </aside>

        {/* Content Column: Active Filters, Sort Bar, and Card List */}
        <div className="lg:col-span-3 space-y-6">
          {/* Controls Bar: Sort, Count & Active Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs sm:text-sm">
            <div aria-live="polite" aria-atomic="true" className="text-[var(--text-muted)] font-medium">
              Showing{" "}
              <strong className="text-[var(--text-main)]">
                {sortedEntries.length === 0
                  ? 0
                  : `${startIndex + 1}–${Math.min(startIndex + ITEMS_PER_PAGE, sortedEntries.length)}`}
              </strong>{" "}
              of <strong className="text-[var(--text-main)]">{sortedEntries.length}</strong> matching{" "}
              {entryTypeFilter === "qna"
                ? "Q&As"
                : entryTypeFilter === "trivia"
                ? "trivia entries"
                : "entries"}
            </div>

            {/* Sort Control */}
            <div className="flex items-center gap-2">
              <label htmlFor="sort-select" className="text-[var(--text-muted)] font-medium shrink-0">
                Sort:
              </label>
              <div className="w-48">
                <CustomSelect
                  id="sort-select"
                  value={sortBy}
                  onChange={(val) => setSortBy(val as "canon" | "recent" | "oldest" | "date-desc" | "date-asc")}
                  options={sortOptions}
                  compact={true}
                />
              </div>
            </div>
          </div>

          {/* Active Filter Pills */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-mono font-medium text-[var(--text-muted)] mr-1">Active:</span>

              {entryTypeFilter !== "all" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--accent)] font-mono">
                  Type: {entryTypeFilter.toUpperCase()}
                  <button
                    type="button"
                    onClick={() => setEntryTypeFilter("all")}
                    aria-label="Remove entry type filter"
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer font-sans"
                  >
                    ×
                  </button>
                </span>
              )}

              {/* Arc Pills */}
              {selectedArcs.map((arcSlug) => {
                const opt = arcOptions.find((o) => o.value === arcSlug);
                const rawLabel = opt ? opt.label : arcSlug;
                const displayLabel = rawLabel.startsWith("Arc ")
                  ? rawLabel
                  : arcSlug === "general"
                  ? "General (No Spoilers)"
                  : `Story: ${rawLabel}`;
                return (
                  <span
                    key={`pill-arc-${arcSlug}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                  >
                    {displayLabel}
                    <button
                      type="button"
                      onClick={() => setSelectedArcs(selectedArcs.filter((a) => a !== arcSlug))}
                      aria-label={`Remove arc filter for ${rawLabel}`}
                      className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                );
              })}

              {/* Character Pills */}
              {selectedCharacters.map((char) => (
                <span
                  key={`pill-char-${char}`}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                >
                  Character: {char}
                  <button
                    type="button"
                    onClick={() => setSelectedCharacters(selectedCharacters.filter((c) => c !== char))}
                    aria-label={`Remove character filter for ${char}`}
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}

              {selectedCharacters.length > 1 && (
                <span
                  title={characterMatchMode === "all" ? "Matches all selected characters" : "Matches any selected character"}
                  className="text-xs font-mono px-2 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/30 font-semibold"
                >
                  Chars: {characterMatchMode === "all" ? "Match All" : "Match Any"}
                </span>
              )}

              {/* Topic Pills */}
              {selectedTopics.map((topic) => (
                <span
                  key={`pill-topic-${topic}`}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                >
                  Topic: {topic}
                  <button
                    type="button"
                    onClick={() => setSelectedTopics(selectedTopics.filter((t) => t !== topic))}
                    aria-label={`Remove topic filter for ${topic}`}
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}

              {selectedTopics.length > 1 && (
                <span
                  title={topicMatchMode === "all" ? "Matches all selected topics" : "Matches any selected topic"}
                  className="text-xs font-mono px-2 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/30 font-semibold"
                >
                  Topics: {topicMatchMode === "all" ? "Match All" : "Match Any"}
                </span>
              )}

              {/* Year Pills */}
              {selectedYears.map((year) => (
                <span
                  key={`pill-year-${year}`}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                >
                  Year: {year}
                  <button
                    type="button"
                    onClick={() => setSelectedYears(selectedYears.filter((y) => y !== year))}
                    aria-label={`Remove year filter for ${year}`}
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}

              {verifiedFilter === "verified" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--verified-bg)] border border-[var(--verified-border)] text-[var(--verified-text)]">
                  Verified Only
                  <button
                    type="button"
                    onClick={() => setVerifiedFilter("all")}
                    aria-label="Remove verified only filter"
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}

              {verifiedFilter === "unverified" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--unverified-bg)] border border-[var(--unverified-border)] text-[var(--unverified-text)]">
                  Unverified Only
                  <button
                    type="button"
                    onClick={() => setVerifiedFilter("all")}
                    aria-label="Remove unverified only filter"
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}

              {searchFilter && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]">
                  &ldquo;{searchFilter}&rdquo;
                  <button
                    type="button"
                    onClick={() => setSearchFilter("")}
                    aria-label="Remove search keyword filter"
                    className="hover:text-[var(--accent)] ml-1 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}

              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs sm:text-sm font-semibold text-[var(--accent)] hover:underline ml-2 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}

          {/* IF Route Spoiler Notices for any selected IF routes currently gated */}
          {gatedSelectedIfRoutes.length > 0 && (
            <div className="space-y-2">
              {gatedSelectedIfRoutes.map((route) => (
                <div
                  key={route.slug}
                  className="p-4 rounded-xl border border-[var(--unverified-border)] bg-[var(--unverified-bg)] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--unverified-text)]">
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                    </svg>
                    <span>
                      Spoilers for <strong>{route.name}</strong> are currently hidden by your spoiler filter. Individual cards below are masked.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleIfRoute(route.slug)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent-solid)] text-white text-xs font-semibold hover:bg-[var(--accent-solid-hover)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Reveal &amp; Allow {route.name}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Top Pagination Controls */}
          {totalPages > 1 && (
            <PaginationNav
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={handlePageChange}
              position="top"
            />
          )}

          {/* Cards List */}
          {currentEntries.length > 0 ? (
            <div className="space-y-4">
              {currentEntries.map((entry, idx) => (
                <div
                  key={entry.entryType === "trivia" ? `trivia-${entry.id}` : `qna-${entry.id}`}
                  className={idx >= 3 ? "content-visibility-auto" : ""}
                >
                  {entry.entryType === "trivia" ? (
                    <TriviaCard
                      entry={entry}
                      onTagClick={handleTagClick}
                    />
                  ) : (
                    <QnaCard
                      entry={entry}
                      onTagClick={handleTagClick}
                    />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center mx-auto text-[var(--text-muted)]">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <h3 className="text-base font-bold text-[var(--text-main)]">
                No entries match current criteria
              </h3>
              <p className="text-sm text-[var(--text-muted)] max-w-sm mx-auto">
                {combinedEntries.length === 0
                  ? "The archive is currently empty."
                  : "Try resetting filters or loosening your search query."}
              </p>
              {hasActiveFilters && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-semibold px-4 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:bg-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bottom Pagination Controls */}
          {totalPages > 1 && (
            <PaginationNav
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={handlePageChange}
              position="bottom"
            />
          )}
        </div>
      </div>
    </div>
  );
}
