"use client";

import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from "react";
import { useRouter } from "next/navigation";
import Fuse from "fuse.js";
import { usePreferences } from "../lib/preferences";
import {
  SearchIndexRecord,
  SearchIndexCharacterProfile,
  SearchIndexPowerSystemItem,
  fetchSearchIndex,
  getCachedSearchPayload,
} from "../lib/search-index";
import { CANON_ARCS, IF_ROUTES, getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { formatQnaDate } from "../lib/date-utils";
import { dispatchUrlChange } from "../lib/navigation-events";
import { useAdmin } from "../lib/admin-auth";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemCategorySlug,
} from "../lib/power-system-schema";
import { getEntryDetailHighlights } from "../lib/power-system-utils";
import {
  hasAnyAdvancedCriteria,
  matchesAdvancedQuery,
  parseAdvancedQuery,
} from "../lib/advanced-search";
import { BookmarkButton } from "./BookmarkButton";
import { CustomSelect, type SelectOption } from "./CustomSelect";
import { Badge, Modal } from "./ui";

type SearchCategoryFilter =
  | "all"
  | "qna"
  | "trivia"
  | "twitter-story"
  | "characters"
  | "power-system";

type SearchResultItem =
  | { type: "character-profile"; id: string; name: string; arc: string; japaneseName?: string; aliases?: string[] }
  | { type: "power-system"; data: SearchIndexPowerSystemItem }
  | { type: "character"; name: string }
  | { type: "topic"; name: string }
  | { type: "arc"; slug: string; name: string }
  | { type: "qna"; data: SearchIndexRecord };

const EMPTY_RECORDS: SearchIndexRecord[] = [];
const EMPTY_STRINGS: string[] = [];
const EMPTY_PROFILES: SearchIndexCharacterProfile[] = [];
const EMPTY_POWER_SYSTEM: SearchIndexPowerSystemItem[] = [];

export function SearchModal() {
  const { isSearchOpen, setIsSearchOpen, spoilerArc, allowedIfRoutes } = usePreferences();
  const { overlay } = useAdmin();
  const router = useRouter();

  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const deferredQuery = useDeferredValue(debouncedQuery);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<SearchCategoryFilter>("all");
  const [powerCategoryFilter, setPowerCategoryFilter] = useState<PowerSystemCategorySlug | "all">("all");
  const [includeWords, setIncludeWords] = useState("");
  const [excludeWords, setExcludeWords] = useState("");
  const [exactPhrase, setExactPhrase] = useState("");
  const [arcFilter, setArcFilter] = useState("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const deferredIncludeWords = useDeferredValue(includeWords);
  const deferredExcludeWords = useDeferredValue(excludeWords);
  const deferredExactPhrase = useDeferredValue(exactPhrase);

  const [, setFetchVersion] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Read warm in-memory cache directly; avoids state desync and eliminates initial frame loading flash
  const cachedPayload = getCachedSearchPayload();
  const indexRecords = cachedPayload?.records || EMPTY_RECORDS;
  const indexCharacters = cachedPayload?.characters || EMPTY_STRINGS;
  const indexTopics = cachedPayload?.topics || EMPTY_STRINGS;
  const indexCharacterProfiles = cachedPayload?.characterProfiles || EMPTY_PROFILES;
  const indexPowerSystem = cachedPayload?.powerSystem || EMPTY_POWER_SYSTEM;
  const isLoaded = Boolean(cachedPayload);

  const isLoading = isSearchOpen && !isLoaded;

  // Debounce search query to prevent lag on multi-word strings while keeping input responsive
  useEffect(() => {
    const trimmed = inputValue.trim();
    const delay = !trimmed || /^#?\d+$/.test(trimmed) || /^TR-?\d*$/i.test(trimmed) ? 0 : 150;
    const timer = setTimeout(() => {
      setDebouncedQuery(inputValue);
    }, delay);
    return () => clearTimeout(timer);
  }, [inputValue]);

  // Lazy-load the search index only when the modal opens and not already loaded
  useEffect(() => {
    if (!isSearchOpen || isLoaded) return;

    let ignore = false;

    fetchSearchIndex()
      .then(() => {
        if (!ignore) {
          setFetchVersion((v) => v + 1);
        }
      })
      .catch((err) => {
        if (!ignore) {
          console.error("Error loading search index:", err);
        }
      });

    return () => {
      ignore = true;
    };
  }, [isSearchOpen, isLoaded]);

  // Autofocus input and select text immediately when modal opens
  useEffect(() => {
    if (isSearchOpen) {
      const timer = setTimeout(() => {
        setInputValue("");
        setDebouncedQuery("");
        setSelectedIndex(0);
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 25);
      return () => clearTimeout(timer);
    }
  }, [isSearchOpen]);

  // Merge static Power System search index with live 7-day D1 overlay & enforce per-subitem spoilers
  const indexedPowerSystem = useMemo(() => {
    const byId = new Map<string, SearchIndexPowerSystemItem>();
    for (const item of indexPowerSystem) byId.set(item.id, item);

    for (const edit of overlay.powerSystemEntries || []) {
      const e = edit.entry;
      if (!e?.id) continue;
      if (edit.deleted) {
        byId.delete(e.id);
        continue;
      }
      byId.set(e.id, {
        id: e.id,
        category: e.category,
        categoryName: POWER_SYSTEM_CATEGORY_MAP[e.category]?.name || e.category,
        name: e.name,
        japaneseName: e.japaneseName,
        aliases: e.aliases.map((a) => ({ name: a.name, arc: a.arc })),
        summary: e.summary,
        detailsText: getEntryDetailHighlights(e)
          .map((h) => `${h.label} ${h.value}`)
          .join(" "),
        holders: e.holders.map((h) => ({
          characterName: h.characterName,
          abilityName: h.abilityName,
          description: h.description,
          arc: h.arc,
        })),
        sections: [
          ...e.loreSections.map((s) => ({ text: `${s.title} ${s.content}`, arc: s.arc })),
          ...(e.details.abilities || []).map((a) => ({
            text: `${a.name} ${a.description || ""}`,
            arc: a.arc,
          })),
          ...(e.details.terms || []).map((t) => ({
            text: `${t.name} ${t.description || ""}`,
            arc: t.arc,
          })),
        ],
        topics: e.topics,
        arc: e.arc,
        arcName: getArcMetadata(e.arc).name,
        verified: e.verified,
      });
    }

    return Array.from(byId.values())
      .filter((item) => !isArcSpoiler(item.arc, spoilerArc, allowedIfRoutes))
      .map((item) => {
        const safeAliases = (item.aliases || [])
          .filter((a) => !isArcSpoiler(a.arc || item.arc, spoilerArc, allowedIfRoutes))
          .map((a) => a.name);
        const safeHolders = (item.holders || [])
          .filter((h) => !isArcSpoiler(h.arc, spoilerArc, allowedIfRoutes))
          .map((h) => `${h.characterName} ${h.abilityName || ""} ${h.description || ""}`);
        const safeSections = (item.sections || [])
          .filter((s) => !isArcSpoiler(s.arc, spoilerArc, allowedIfRoutes))
          .map((s) => s.text);
        const haystack = [
          item.id,
          item.name,
          item.japaneseName || "",
          item.categoryName,
          item.summary,
          item.detailsText,
          ...safeAliases,
          ...safeHolders,
          ...safeSections,
          ...(item.topics || []),
          item.arcName,
        ]
          .join(" ")
          .toLowerCase();
        return { item, haystack };
      });
  }, [indexPowerSystem, overlay.powerSystemEntries, spoilerArc, allowedIfRoutes]);

  // Filter search records strictly according to reader's spoiler cutoff
  const allowedRecords = useMemo(() => {
    return indexRecords.filter(
      (record) => !isArcSpoiler(record.arc, spoilerArc, allowedIfRoutes)
    );
  }, [indexRecords, spoilerArc, allowedIfRoutes]);

  // Filter character profiles strictly according to reader's spoiler cutoff (including per-alias spoilers)
  const allowedCharacterProfiles = useMemo(() => {
    return indexCharacterProfiles
      .filter((profile) => !isArcSpoiler(profile.arc, spoilerArc, allowedIfRoutes))
      .map((profile) => ({
        ...profile,
        aliases: (profile.aliases || [])
          .filter((a) => {
            const aliasArc = typeof a === "object" ? a.arc || profile.arc : profile.arc;
            return !isArcSpoiler(aliasArc, spoilerArc, allowedIfRoutes);
          })
          .map((a) => (typeof a === "object" ? a.name : a)),
      }));
  }, [indexCharacterProfiles, spoilerArc, allowedIfRoutes]);

  // Pre-index allowed records to avoid redundant lowercase/string operations during search
  const indexedRecords = useMemo(() => {
    return allowedRecords.map((record) => {
      const idLower = record.id.toLowerCase();
      const questionLower = (record.question || "").toLowerCase();
      const answerLower = (record.answerSearchText || "").toLowerCase();
      const titleLower = (record.title || "").toLowerCase();
      const charactersLower = record.characters.map((c) => c.toLowerCase());
      const topicsLower = record.topics.map((t) => t.toLowerCase());
      const arcNameLower = (record.arcName || "").toLowerCase();

      // Combined search haystack for fast multi-token containment
      const haystack = `${idLower} ${titleLower} ${questionLower} ${answerLower} ${charactersLower.join(" ")} ${topicsLower.join(" ")} ${arcNameLower}`;

      return {
        record,
        idLower,
        questionLower,
        answerLower,
        titleLower,
        charactersLower,
        topicsLower,
        arcNameLower,
        haystack,
      };
    });
  }, [allowedRecords]);

  // Create Fuse instance strictly on spoiler-allowed records for typo-tolerant fallback
  const fuse = useMemo(() => {
    if (allowedRecords.length === 0) return null;
    return new Fuse(allowedRecords, {
      keys: [
        { name: "id", weight: 0.3 },
        { name: "question", weight: 0.4 },
        { name: "answerSearchText", weight: 0.3 },
        { name: "characters", weight: 0.15 },
        { name: "topics", weight: 0.1 },
        { name: "arcName", weight: 0.05 },
      ],
      threshold: 0.35,
      ignoreLocation: true,
    });
  }, [allowedRecords]);

  // Compute grouped search results with tokenized + advanced matching
  const groupedResults = useMemo(() => {
    const parsedQuery = parseAdvancedQuery(
      deferredQuery,
      deferredIncludeWords,
      deferredExcludeWords,
      deferredExactPhrase
    );
    const hasQuery = hasAnyAdvancedCriteria(parsedQuery);
    const hasFilterOnly =
      categoryFilter !== "all" ||
      powerCategoryFilter !== "all" ||
      arcFilter !== "all" ||
      verifiedOnly;

    if (!hasQuery && !hasFilterOnly) {
      return {
        profiles: [],
        powerSystem: [],
        qnas: [],
        characters: [],
        topics: [],
        arcs: [],
        flatList: [],
      };
    }

    const q = parsedQuery.rawClean;
    const cleanQ = q.replace(/^#/, "").replace(/^qna[\s#-]+/i, "").trim();
    const tokens = parsedQuery.includeTokens;
    const isNumericQuery = /^\d+$/.test(cleanQ);
    const isTriviaQuery = /^tr[-_\s]?\d+/i.test(cleanQ);

    const allowProfiles = categoryFilter === "all" || categoryFilter === "characters";
    const allowPowerSystem = categoryFilter === "all" || categoryFilter === "power-system";
    const allowRecords =
      categoryFilter === "all" ||
      categoryFilter === "qna" ||
      categoryFilter === "trivia" ||
      categoryFilter === "twitter-story";
    const allowMetaTags =
      categoryFilter === "all" && !verifiedOnly && arcFilter === "all" && parsedQuery.excludeTokens.length === 0 && parsedQuery.phrases.length === 0 && Boolean(q);

    // 0. Character Profile Matches
    const matchedProfiles = !allowProfiles || verifiedOnly
      ? []
      : allowedCharacterProfiles
          .filter((prof) => (arcFilter === "all" ? true : prof.arc === arcFilter))
          .map((prof) => {
            const nameLower = prof.name.toLowerCase();
            const idLower = prof.id.toLowerCase();
            const jpLower = (prof.japaneseName || "").toLowerCase();
            const aliasesLower = (prof.aliases || []).map((a) => a.toLowerCase());
            const hay = `${nameLower} ${jpLower} ${aliasesLower.join(" ")} ${prof.arc.toLowerCase()}`;

            if (!matchesAdvancedQuery(hay, parsedQuery)) return null;

            let score = 0;
            if (!q) score += 10;
            else if (nameLower === q || idLower === q || (cleanQ && (nameLower === cleanQ || idLower === cleanQ))) {
              score += 1000;
            } else if (nameLower.startsWith(q) || idLower.startsWith(q)) {
              score += 500;
            } else if (jpLower === q || jpLower === cleanQ) {
              score += 400;
            } else if (aliasesLower.includes(q) || (cleanQ && aliasesLower.includes(cleanQ))) {
              score += 300;
            } else if (nameLower.includes(q)) {
              score += 200;
            } else if (aliasesLower.some((a) => a.includes(q))) {
              score += 100;
            } else {
              score += 50;
            }

            return { prof, score };
          })
          .filter((item): item is { prof: (typeof allowedCharacterProfiles)[number]; score: number } => item !== null)
          .sort((a, b) => b.score - a.score || a.prof.name.localeCompare(b.prof.name))
          .map((item) => item.prof)
          .slice(0, categoryFilter === "characters" ? 12 : 4);

    // 0.5 Power System Matches
    const matchedPowerSystem = !allowPowerSystem
      ? []
      : indexedPowerSystem
          .filter(({ item, haystack }) => {
            if (powerCategoryFilter !== "all" && item.category !== powerCategoryFilter) return false;
            if (arcFilter !== "all" && item.arc !== arcFilter) return false;
            if (verifiedOnly && !item.verified) return false;
            return matchesAdvancedQuery(haystack, parsedQuery);
          })
          .map(({ item }) => {
            const nameLower = item.name.toLowerCase();
            let score = 0;
            if (q && nameLower === q) score += 200;
            else if (q && nameLower.startsWith(q)) score += 120;
            else if (q && nameLower.includes(q)) score += 80;
            if (item.verified) score += 5;
            return { item, score };
          })
          .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
          .map((x) => x.item)
          .slice(0, categoryFilter === "power-system" ? 12 : 6);

    const seenQnaIds = new Set<string>();
    const qnas: SearchIndexRecord[] = [];
    const maxQnaResults =
      categoryFilter === "qna" || categoryFilter === "trivia" || categoryFilter === "twitter-story"
        ? 14
        : 8;

    if (allowRecords) {
      const filteredRecordPool = indexedRecords.filter((item) => {
        const type = item.record.entryType || "qna";
        if (categoryFilter === "qna" && type !== "qna") return false;
        if (categoryFilter === "trivia" && type !== "trivia") return false;
        if (categoryFilter === "twitter-story" && type !== "twitter-story") return false;
        if (arcFilter !== "all" && item.record.arc !== arcFilter) return false;
        if (verifiedOnly && !item.record.verified) return false;
        return true;
      });

      // 1. Direct ID matching
      if (q && parsedQuery.excludeTokens.length === 0 && parsedQuery.phrases.length === 0) {
        if (isTriviaQuery) {
          const numPart = cleanQ.replace(/^tr[-_\s]?/i, "");
          const formatted = `TR-${numPart.padStart(4, "0")}`.toLowerCase();
          for (const item of filteredRecordPool) {
            if (item.idLower === cleanQ || item.idLower === formatted) {
              seenQnaIds.add(item.record.id);
              qnas.push(item.record);
              break;
            }
          }
        } else if (isNumericQuery) {
          const targetPadded = cleanQ.padStart(4, "0");
          for (const item of filteredRecordPool) {
            if (item.record.id === cleanQ || item.record.id === targetPadded) {
              seenQnaIds.add(item.record.id);
              qnas.push(item.record);
            } else if (cleanQ.length >= 2 && item.record.id.includes(cleanQ)) {
              if (!seenQnaIds.has(item.record.id) && qnas.length < maxQnaResults) {
                seenQnaIds.add(item.record.id);
                qnas.push(item.record);
              }
            }
          }
        }
      }

      // 2. Advanced token + exclude + exact phrase matching
      const candidates: { record: SearchIndexRecord; score: number }[] = [];
      for (const item of filteredRecordPool) {
        if (seenQnaIds.has(item.record.id)) continue;
        if (!matchesAdvancedQuery(item.haystack, parsedQuery)) continue;

        let score = 0;
        if (q) {
          if (item.questionLower.includes(q)) score += 120;
          if (item.titleLower.includes(q)) score += 100;
          if (item.answerLower.includes(q)) score += 60;
        }
        for (const tok of tokens) {
          if (item.questionLower.includes(tok)) score += 10;
          if (item.titleLower.includes(tok)) score += 10;
          if (item.charactersLower.some((c) => c.includes(tok))) score += 8;
          if (item.topicsLower.some((t) => t.includes(tok))) score += 5;
        }
        if (item.record.verified) score += 2;
        candidates.push({ record: item.record, score });
      }
      candidates.sort((a, b) => b.score - a.score);
      for (const cand of candidates) {
        if (qnas.length >= maxQnaResults) break;
        if (!seenQnaIds.has(cand.record.id)) {
          seenQnaIds.add(cand.record.id);
          qnas.push(cand.record);
        }
      }

      // Fuse fuzzy fallback only when query is simple single token without advanced exclusions
      if (
        qnas.length < 5 &&
        tokens.length === 1 &&
        parsedQuery.excludeTokens.length === 0 &&
        parsedQuery.phrases.length === 0 &&
        cleanQ.length >= 3 &&
        fuse
      ) {
        const fuzzyResults = fuse.search(q, { limit: maxQnaResults });
        for (const res of fuzzyResults) {
          if (qnas.length >= maxQnaResults) break;
          const r = res.item;
          const type = r.entryType || "qna";
          if (categoryFilter === "qna" && type !== "qna") continue;
          if (categoryFilter === "trivia" && type !== "trivia") continue;
          if (categoryFilter === "twitter-story" && type !== "twitter-story") continue;
          if (arcFilter !== "all" && r.arc !== arcFilter) continue;
          if (verifiedOnly && !r.verified) continue;
          if (!seenQnaIds.has(r.id)) {
            seenQnaIds.add(r.id);
            qnas.push(r);
          }
        }
      }
    }

    // 3. Character Tags, Topics & Arcs (only in unrestricted search)
    const matchedChars = !allowMetaTags
      ? []
      : indexCharacters
          .filter((c) => {
            const cLower = c.toLowerCase();
            return tokens.length <= 1
              ? cLower.includes(q) || (cleanQ && cLower.includes(cleanQ))
              : tokens.every((tok) => cLower.includes(tok));
          })
          .slice(0, 5);

    const matchedTopics = !allowMetaTags
      ? []
      : indexTopics
          .filter((t) => {
            const tLower = t.toLowerCase();
            return tokens.length <= 1
              ? tLower.includes(q) || (cleanQ && tLower.includes(cleanQ))
              : tokens.every((tok) => tLower.includes(tok));
          })
          .slice(0, 5);

    const matchedArcs: { slug: string; name: string }[] = [];
    if (allowMetaTags) {
      for (const a of CANON_ARCS) {
        if (a.order > spoilerArc) continue;
        const arcOrderStr = `arc ${a.order}`.toLowerCase();
        const aName = a.name.toLowerCase();
        const aSlug = a.slug.toLowerCase();
        const matches =
          tokens.length <= 1
            ? aName.includes(q) || arcOrderStr.includes(q) || aSlug.includes(q)
            : tokens.every((tok) => aName.includes(tok) || arcOrderStr.includes(tok) || aSlug.includes(tok));
        if (matches) matchedArcs.push({ slug: a.slug, name: `Arc ${a.order}: ${a.name}` });
      }
      for (const r of IF_ROUTES) {
        if (!allowedIfRoutes.includes(r.slug)) continue;
        const rName = r.name.toLowerCase();
        const rSlug = r.slug.toLowerCase();
        const matches =
          tokens.length <= 1
            ? rName.includes(q) || rSlug.includes(q)
            : tokens.every((tok) => rName.includes(tok) || rSlug.includes(tok));
        if (matches) matchedArcs.push({ slug: r.slug, name: r.name });
      }
    }

    // Flatten for keyboard navigation
    const flatList: SearchResultItem[] = [
      ...matchedProfiles.map((p) => ({
        type: "character-profile" as const,
        id: p.id,
        name: p.name,
        arc: p.arc,
        japaneseName: p.japaneseName,
        aliases: p.aliases,
      })),
      ...matchedPowerSystem.map((data) => ({ type: "power-system" as const, data })),
      ...matchedChars.map((name) => ({ type: "character" as const, name })),
      ...matchedTopics.map((name) => ({ type: "topic" as const, name })),
      ...matchedArcs.map((arc) => ({ type: "arc" as const, slug: arc.slug, name: arc.name })),
      ...qnas.map((data) => ({ type: "qna" as const, data })),
    ];

    return {
      profiles: matchedProfiles,
      powerSystem: matchedPowerSystem,
      qnas,
      characters: matchedChars,
      topics: matchedTopics,
      arcs: matchedArcs,
      flatList,
    };
  }, [
    deferredQuery,
    deferredIncludeWords,
    deferredExcludeWords,
    deferredExactPhrase,
    categoryFilter,
    powerCategoryFilter,
    arcFilter,
    verifiedOnly,
    fuse,
    indexedRecords,
    indexedPowerSystem,
    indexCharacters,
    indexTopics,
    allowedCharacterProfiles,
    spoilerArc,
    allowedIfRoutes,
  ]);

  const navigateTo = (url: string) => {
    setIsSearchOpen(false);
    router.push(url);
    dispatchUrlChange(url);
  };

  const buildBrowseUrl = () => {
    const p = new URLSearchParams();
    if (inputValue.trim()) p.set("search", inputValue.trim());
    if (includeWords.trim()) p.set("include", includeWords.trim());
    if (excludeWords.trim()) p.set("exclude", excludeWords.trim());
    if (exactPhrase.trim()) p.set("phrase", exactPhrase.trim());
    if (categoryFilter === "qna" || categoryFilter === "trivia") p.set("type", categoryFilter);
    if (arcFilter !== "all") p.set("arcs", arcFilter);
    if (verifiedOnly) p.set("verified", "verified");
    const qs = p.toString();
    return qs ? `/browse?${qs}` : "/browse";
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsSearchOpen(false);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      const selected = groupedResults.flatList[selectedIndex];
      if (selected) {
        handleSelectItem(selected);
      } else if (inputValue.trim() || includeWords.trim() || excludeWords.trim() || exactPhrase.trim()) {
        navigateTo(buildBrowseUrl());
      }
      return;
    }

    const maxIndex = groupedResults.flatList.length - 1;
    if (maxIndex < 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < maxIndex ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : maxIndex));
    }
  };

  const handleSelectItem = (item: SearchResultItem) => {
    if (item.type === "character-profile") {
      navigateTo(`/characters?id=${encodeURIComponent(item.id)}`);
    } else if (item.type === "power-system") {
      navigateTo(`/power-system/${item.data.category}?id=${encodeURIComponent(item.data.id)}`);
    } else if (item.type === "qna") {
      if (item.data.entryType === "twitter-story") {
        navigateTo(`/twitter-short-stories?id=${item.data.id}`);
      } else {
        navigateTo(`/qna?id=${item.data.id}`);
      }
    } else if (item.type === "character") {
      navigateTo(`/browse?character=${encodeURIComponent(item.name)}`);
    } else if (item.type === "topic") {
      navigateTo(`/browse?topic=${encodeURIComponent(item.name)}`);
    } else if (item.type === "arc") {
      navigateTo(`/browse?arc=${encodeURIComponent(item.slug)}`);
    }
  };

  const powerCategoryOptions = useMemo<SelectOption[]>(
    () => [
      { value: "all", label: "All Power System Categories" },
      ...POWER_SYSTEM_CATEGORIES.map((c) => ({ value: c.slug, label: c.name })),
    ],
    []
  );

  const arcFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: "all", label: "All Allowed Arcs" },
      { value: "general", label: "General / No Spoilers" },
      ...CANON_ARCS.filter((a) => a.order <= spoilerArc).map((a) => ({
        value: a.slug,
        label: `Arc ${a.order}: ${a.name}`,
      })),
      ...IF_ROUTES.filter((r) => allowedIfRoutes.includes(r.slug)).map((r) => ({
        value: r.slug,
        label: r.name,
      })),
    ],
    [spoilerArc, allowedIfRoutes]
  );

  let currentItemOffset = 0;

  return (
    <Modal
      open={isSearchOpen}
      onOpenChange={setIsSearchOpen}
      align="top"
      maxWidth="2xl"
      ariaLabel="Search Archive"
      hideCloseButton
      contentClassName="overflow-visible"
      bodyClassName="flex flex-col min-h-0 overflow-visible"
      onContentKeyDown={handleKeyDown}
      footer={
        <div className="hidden sm:flex w-full items-center justify-between text-xs text-[var(--text-muted)] font-mono font-medium">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>ESC Close</span>
          </div>
        </div>
      }
    >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 rounded-t-2xl border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--ui-ring)]">
          <svg className="w-5 h-5 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={groupedResults.flatList.length > 0}
            aria-controls="search-modal-results"
            aria-autocomplete="list"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search questions, answers, characters, topics, arcs, #ID..."
            className="w-full bg-transparent text-base sm:text-sm focus:outline-none text-[var(--text-main)] placeholder-[var(--text-muted)]"
            autoComplete="off"
            spellCheck="false"
          />
          {inputValue && (
            <button
              type="button"
              onClick={() => {
                setInputValue("");
                setDebouncedQuery("");
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] px-1.5 py-0.5 rounded cursor-pointer font-medium"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className={`text-xs px-2 py-1 rounded-md border transition-colors cursor-pointer font-medium shrink-0 ${
              showAdvanced ||
              categoryFilter !== "all" ||
              includeWords.trim() ||
              excludeWords.trim() ||
              exactPhrase.trim() ||
              arcFilter !== "all" ||
              verifiedOnly
                ? "bg-[var(--accent-bg)] border-[var(--accent-border)] text-[var(--accent)]"
                : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            Advanced
          </button>
          <Badge variant="kbd" size="xs" className="hidden sm:inline-flex">
            ESC
          </Badge>
        </div>

        {/* Collapsible Advanced Search Panel */}
        {showAdvanced && (
          <div className="relative z-20 t-panel-in-top px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-3 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", "All"],
                    ["qna", "Q&As"],
                    ["trivia", "Trivia"],
                    ["characters", "Characters"],
                    ["power-system", "Power System"],
                    ["twitter-story", "Twitter Stories"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(val);
                      if (val !== "power-system") setPowerCategoryFilter("all");
                      setSelectedIndex(0);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                      categoryFilter === val
                        ? "bg-[var(--accent-solid)] text-white border-[var(--accent)]"
                        : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setPowerCategoryFilter("all");
                  setIncludeWords("");
                  setExcludeWords("");
                  setExactPhrase("");
                  setArcFilter("all");
                  setVerifiedOnly(false);
                }}
                className="text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={includeWords}
                onChange={(e) => {
                  setIncludeWords(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder="Include words (e.g. magic, spirit)"
                className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
              />
              <input
                type="text"
                value={excludeWords}
                onChange={(e) => {
                  setExcludeWords(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder="Exclude words (e.g. subaru)"
                className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
              />
              <input
                type="text"
                value={exactPhrase}
                onChange={(e) => {
                  setExactPhrase(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder='Exact phrase (e.g. "unseen hand")'
                className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {categoryFilter === "power-system" && (
                <div className="w-full sm:w-56">
                  <CustomSelect
                    value={powerCategoryFilter}
                    onChange={(val) => {
                      setPowerCategoryFilter(val as PowerSystemCategorySlug | "all");
                      setSelectedIndex(0);
                    }}
                    options={powerCategoryOptions}
                    ariaLabel="Filter by power system category"
                    compact
                    showSearch={false}
                  />
                </div>
              )}

              <div className="w-full sm:w-64">
                <CustomSelect
                  value={arcFilter}
                  onChange={(val) => {
                    setArcFilter(val);
                    setSelectedIndex(0);
                  }}
                  options={arcFilterOptions}
                  ariaLabel="Filter by arc"
                  compact
                  showSearch={arcFilterOptions.length > 10}
                />
              </div>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-muted)] ml-auto">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => {
                    setVerifiedOnly(e.target.checked);
                    setSelectedIndex(0);
                  }}
                />
                <span>Verified only</span>
              </label>
            </div>
          </div>
        )}

        {/* Results Body */}
        <div
          id="search-modal-results"
          ref={listRef}
          role="listbox"
          aria-label="Search results"
          className="ui-search-results-scroll overflow-y-auto ui-scrollbar p-2 space-y-4 flex-1 min-h-0"
        >
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {isLoading
              ? "Loading search index"
              : groupedResults.flatList.length > 0
                ? `${groupedResults.flatList.length} results available`
                : inputValue.trim()
                  ? "No direct matches found"
                  : ""}
          </p>
          {isLoading && (
            <div className="p-8 text-center text-sm font-mono">
              <span className="t-shimmer" data-text="Loading search index...">
                Loading search index...
              </span>
            </div>
          )}

          {!isLoading &&
            inputValue.trim() === "" &&
            !includeWords.trim() &&
            !excludeWords.trim() &&
            !exactPhrase.trim() &&
            categoryFilter === "all" &&
            arcFilter === "all" &&
            !verifiedOnly && (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-[var(--text-muted)]">
                Type any character, power system entry, topic, arc, or keyword. Use{" "}
                <code className="font-mono text-xs">-exclude</code> or{" "}
                <code className="font-mono text-xs">&quot;exact phrase&quot;</code> or open{" "}
                <strong>Advanced</strong>.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <span className="text-xs text-[var(--text-muted)] font-mono font-medium">Quick searches:</span>
                {["Arc 4", "Subaru", "Emilia", "Rem", "Greed IF", "General"].map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => {
                      setInputValue(sug);
                      setDebouncedQuery(sug);
                      setSelectedIndex(0);
                      inputRef.current?.focus();
                    }}
                    className="text-xs font-medium px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-main)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!isLoading &&
            (inputValue.trim() !== "" ||
              includeWords.trim() !== "" ||
              excludeWords.trim() !== "" ||
              exactPhrase.trim() !== "" ||
              categoryFilter !== "all" ||
              arcFilter !== "all" ||
              verifiedOnly) &&
            groupedResults.flatList.length === 0 && (
            <div className="p-8 text-center text-sm text-[var(--text-muted)] space-y-3">
              <div>
                <p className="font-semibold text-[var(--text-main)]">No direct matches found</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">Press Enter or click below to search in Browse.</p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    navigateTo(buildBrowseUrl());
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] text-xs font-medium text-[var(--accent)] cursor-pointer transition-colors"
                >
                  <span>Search archive in Browse</span>
                  <span>↗</span>
                </button>
              </div>
            </div>
          )}

          {/* Group 0: Character Profiles */}
          {groupedResults.profiles && groupedResults.profiles.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Character Profiles</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Direct Profile Page</span>
              </div>
              {groupedResults.profiles.map((prof) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                return (
                  <div
                    key={prof.id}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() =>
                      handleSelectItem({
                        type: "character-profile",
                        id: prof.id,
                        name: prof.name,
                        arc: prof.arc,
                        japaneseName: prof.japaneseName,
                        aliases: prof.aliases,
                      })
                    }
                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-bg)] text-[var(--accent-text)] font-semibold"
                        : "hover:bg-[var(--bg-elevated)] text-[var(--text-main)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-purple-500/15 dark:bg-purple-500/25 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0 border border-purple-500/30">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                          />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm truncate">{prof.name}</span>
                          {prof.japaneseName && (
                            <span className="text-xs text-[var(--text-muted)] font-normal hidden sm:inline truncate">
                              {prof.japaneseName}
                            </span>
                          )}
                        </div>
                        {prof.aliases && prof.aliases.length > 0 && (
                          <div className="text-[11px] text-[var(--text-muted)] font-normal truncate">
                            Aliases: {prof.aliases.slice(0, 3).join(", ")}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25">
                      <span>Character Page</span>
                      <span>↗</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 0.5: Power System Codex */}
          {groupedResults.powerSystem && groupedResults.powerSystem.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Power System Codex ({groupedResults.powerSystem.length})</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Direct Codex Entry</span>
              </div>
              {groupedResults.powerSystem.map((ps) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                return (
                  <div
                    key={ps.id}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem({ type: "power-system", data: ps })}
                    className={`px-3 py-2.5 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors space-y-1 ${
                      isSelected
                        ? "bg-[var(--accent-bg)] border border-[var(--accent-border)]"
                        : "hover:bg-[var(--bg-elevated)] border border-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] truncate font-medium">
                        <span className="text-[var(--accent)] font-semibold">{ps.categoryName}</span>
                        <span>•</span>
                        <span>{ps.arcName}</span>
                      </div>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)] shrink-0">
                        <span>Codex</span>
                        <span>↗</span>
                      </span>
                    </div>
                    <p className={`font-semibold line-clamp-1 text-sm ${isSelected ? "text-[var(--accent-text)]" : "text-[var(--text-main)]"}`}>
                      {ps.name}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-1">
                      {ps.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 1: Characters */}
          {groupedResults.characters.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Character Tags</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Browse Filter</span>
              </div>
              {groupedResults.characters.map((char) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                return (
                  <div
                    key={char}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem({ type: "character", name: char })}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-bg)] text-[var(--accent-text)] font-semibold"
                        : "hover:bg-[var(--bg-elevated)] text-[var(--text-main)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <svg className="w-4 h-4 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                      <span className="font-medium truncate">#{char}</span>
                    </div>
                    <span className="shrink-0 ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                      <span>Browse Archive</span>
                      <span>↗</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 2: Topics */}
          {groupedResults.topics.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Topics</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Browse Filter</span>
              </div>
              {groupedResults.topics.map((topic) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                return (
                  <div
                    key={topic}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem({ type: "topic", name: topic })}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-bg)] text-[var(--accent-text)] font-semibold"
                        : "hover:bg-[var(--bg-elevated)] text-[var(--text-main)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <svg className="w-4 h-4 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                      <span className="font-medium truncate">{topic}</span>
                    </div>
                    <span className="shrink-0 ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                      <span>Browse Archive</span>
                      <span>↗</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 3: Arcs */}
          {groupedResults.arcs.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Story Arcs &amp; Timelines</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Browse Filter</span>
              </div>
              {groupedResults.arcs.map((arc) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                return (
                  <div
                    key={arc.slug}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem({ type: "arc", slug: arc.slug, name: arc.name })}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-bg)] text-[var(--accent-text)] font-semibold"
                        : "hover:bg-[var(--bg-elevated)] text-[var(--text-main)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <svg className="w-4 h-4 text-[var(--text-muted)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                      </svg>
                      <span className="font-medium truncate">{arc.name}</span>
                    </div>
                    <span className="shrink-0 ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                      <span>Browse Archive</span>
                      <span>↗</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 4: Questions & Answers */}
          {groupedResults.qnas.length > 0 && (
            <div className="space-y-1">
              <div className="px-3 py-1 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
                <span>Statements &amp; Answers ({groupedResults.qnas.length})</span>
                <span className="text-xs font-normal normal-case text-[var(--text-muted)]">Direct Entry Page</span>
              </div>
              {groupedResults.qnas.map((qna) => {
                const itemIndex = currentItemOffset++;
                const isSelected = selectedIndex === itemIndex;
                const formattedDate = formatQnaDate(qna.dateTime);
                return (
                  <div
                    key={qna.id}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectItem({ type: "qna", data: qna })}
                    className={`px-3 py-2.5 rounded-lg cursor-pointer text-xs sm:text-sm transition-colors space-y-1 ${
                      isSelected
                        ? "bg-[var(--accent-bg)] border border-[var(--accent-border)]"
                        : "hover:bg-[var(--bg-elevated)] border border-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] truncate font-medium">
                        <span>#{qna.id} • {qna.arcName}</span>
                        {formattedDate && (
                          <>
                            <span>•</span>
                            <span>{formattedDate}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <BookmarkButton id={qna.id} size="sm" />
                        {qna.verified && (
                          <span className="text-xs text-[var(--verified-text)] font-semibold inline-flex items-center gap-0.5 shrink-0">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                            <span>Verified</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                          <span>Statement</span>
                          <span>↗</span>
                        </span>
                      </div>
                    </div>
                    <p className={`font-semibold line-clamp-1 text-sm ${isSelected ? "text-[var(--accent-text)]" : "text-[var(--text-main)]"}`}>
                      {qna.title || qna.question}
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] line-clamp-1">
                      {qna.answerSnippet}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
    </Modal>
  );
}
