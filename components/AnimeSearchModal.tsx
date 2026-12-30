"use client";

import React, { useState, useEffect, useRef, useMemo, useDeferredValue, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthorComment, FlatAnimeComment } from "../lib/schema";
import { Badge, Button, Modal } from "./ui";

interface AnimeSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen?: () => void;
  allComments?: FlatAnimeComment[];
  currentEpisodeComments?: AuthorComment[];
  currentSeasonId?: string;
  currentSeasonTitle?: string;
  currentEpisodeNumber?: number;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query || !query.trim()) return <>{text}</>;
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return <>{text}</>;

  // Regex for any token match
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        regex.test(part) ? (
          <mark
            key={i}
            className="bg-[var(--accent-bg)] text-[var(--accent-text)] font-semibold rounded px-0.5"
          >
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

export function AnimeSearchModal({
  isOpen,
  onClose,
  onOpen,
  allComments = [],
  currentEpisodeComments,
  currentSeasonId,
  currentSeasonTitle,
  currentEpisodeNumber,
}: AnimeSearchModalProps) {
  const router = useRouter();

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [scope, setScope] = useState<"episode" | "global">(() => {
    return currentEpisodeComments && currentEpisodeComments.length > 0 ? "episode" : "global";
  });
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Sync state when modal opens or query/scope changes without cascading effects
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setScope(currentEpisodeComments && currentEpisodeComments.length > 0 ? "episode" : "global");
    }
  }

  const [prevQuery, setPrevQuery] = useState(deferredQuery);
  const [prevScope, setPrevScope] = useState(scope);
  if (prevQuery !== deferredQuery || prevScope !== scope) {
    setPrevQuery(deferredQuery);
    setPrevScope(scope);
    setSelectedIndex(0);
  }

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Autofocus when modal opens
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
        }
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Global keyboard shortcut: ? to open, Escape to close
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        onClose();
        return;
      }

      // Check for "?" shortcut to open anime search
      if (!isOpen && onOpen) {
        const isQuestionMark = e.key === "?" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName);
        if (isQuestionMark) {
          e.preventDefault();
          onOpen();
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isOpen, onClose, onOpen]);

  // Convert current episode comments to FlatAnimeComment format for unified filtering
  const episodeCommentsAsFlat = useMemo<FlatAnimeComment[]>(() => {
    if (!currentEpisodeComments || !currentSeasonId) return [];
    return currentEpisodeComments.map((c) => ({
      ...c,
      seasonId: currentSeasonId,
      seasonTitle: currentSeasonTitle || currentSeasonId,
      episodeNumber: currentEpisodeNumber || 1,
      episodeTitle: "",
    }));
  }, [currentEpisodeComments, currentSeasonId, currentSeasonTitle, currentEpisodeNumber]);

  // Pool of comments to search based on active scope
  const activePool = useMemo<FlatAnimeComment[]>(() => {
    if (scope === "episode" && episodeCommentsAsFlat.length > 0) {
      return episodeCommentsAsFlat;
    }
    return allComments;
  }, [scope, episodeCommentsAsFlat, allComments]);

  // Pre-index the active pool
  const indexedPool = useMemo(() => {
    return activePool.map((c) => ({
      item: c,
      idStr: String(c.id),
      textLower: c.text.toLowerCase(),
      charactersLower: (c.characters || []).map((char) => char.toLowerCase()),
      topicsLower: (c.topics || []).map((topic) => topic.toLowerCase()),
      seasonTitleLower: (c.seasonTitle || "").toLowerCase(),
      episodeTitleLower: (c.episodeTitle || "").toLowerCase(),
    }));
  }, [activePool]);

  // Compute search matches
  const searchResults = useMemo<FlatAnimeComment[]>(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) {
      // Default: show first 12 items
      return activePool.slice(0, 12);
    }

    const cleanId = q.replace(/^#/, "").trim();
    const tokens = q.split(/\s+/).filter(Boolean);

    return indexedPool
      .filter(({ idStr, textLower, charactersLower, topicsLower, seasonTitleLower, episodeTitleLower }) => {
        // Direct ID match
        if (idStr === cleanId) return true;

        // Multi-token match
        return tokens.every(
          (tok) =>
            textLower.includes(tok) ||
            idStr.startsWith(tok) ||
            charactersLower.some((c) => c.includes(tok)) ||
            topicsLower.some((t) => t.includes(tok)) ||
            seasonTitleLower.includes(tok) ||
            episodeTitleLower.includes(tok)
        );
      })
      .map(({ item }) => item)
      .slice(0, 40);
  }, [deferredQuery, activePool, indexedPool]);

  // Scroll active item into view
  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector<HTMLElement>(`[data-result-index="${selectedIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  // Jump to selected comment
  const handleSelectComment = useCallback(
    (comment: FlatAnimeComment) => {
      onClose();

      const isCurrentEpisode =
        currentSeasonId === comment.seasonId &&
        currentEpisodeNumber === comment.episodeNumber;

      if (isCurrentEpisode) {
        // On the same episode page: smoothly scroll to element
        setTimeout(() => {
          const el = document.getElementById(`comment-${comment.id}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("ring-2", "ring-[var(--accent)]", "transition-shadow");
            setTimeout(() => {
              el.classList.remove("ring-2", "ring-[var(--accent)]");
            }, 2500);
          }
        }, 50);
      } else {
        // Navigate to that episode and comment
        router.push(`/anime/${comment.seasonId}/${comment.episodeNumber}#comment-${comment.id}`);
      }
    },
    [currentSeasonId, currentEpisodeNumber, onClose, router]
  );

  // Key navigation inside search dialog
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (searchResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < searchResults.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : searchResults.length - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      const selected = searchResults[selectedIndex];
      if (selected) {
        handleSelectComment(selected);
      }
    }
  };

  return (
    <Modal
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      align="top"
      maxWidth="2xl"
      ariaLabel="Anime Live-Tweets Search"
      hideCloseButton
      bodyClassName="flex flex-col min-h-0 overflow-hidden"
      onContentKeyDown={handleKeyDown}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)]">
          <div className="hidden sm:flex items-center gap-3">
            <span>
              <Badge variant="kbd" size="xs" className="mr-1">↑</Badge>
              <Badge variant="kbd" size="xs" className="mr-1">↓</Badge>
              navigate
            </span>
            <span>
              <Badge variant="kbd" size="xs" className="mr-1">↵</Badge>
              select
            </span>
            <span>
              <Badge variant="kbd" size="xs" className="mr-1">esc</Badge>
              close
            </span>
          </div>

          <Link
            href="/anime/browse"
            onClick={onClose}
            className="text-[var(--accent)] hover:underline inline-flex items-center gap-1 font-semibold ml-auto sm:ml-0"
          >
            <span>Open in Full Archive</span>
            <span>→</span>
          </Link>
        </div>
      }
    >
        {/* Top Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
          <svg
            className="w-5 h-5 text-[var(--accent)] shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              scope === "episode"
                ? `Search live-tweets in Episode ${currentEpisodeNumber} (keyword, character, topic)...`
                : "Search all author live-tweets, lore, characters, or topics..."
            }
            className="w-full bg-transparent text-base sm:text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none rounded focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
          />

          {query && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Button>
          )}

          <Badge variant="kbd" size="xs" className="hidden sm:inline-flex">
            ESC
          </Badge>
        </div>

        {/* Scope Selector Bar (if on an episode page) */}
        {currentEpisodeComments && currentEpisodeComments.length > 0 && (
          <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs shrink-0">
            <span className="font-mono text-[var(--text-muted)]">Search in:</span>
            <div className="flex items-center gap-1.5">
              <Button
                variant={scope === "episode" ? "primary" : "secondary"}
                size="xs"
                onClick={() => setScope("episode")}
                className="font-mono"
              >
                Ep {currentEpisodeNumber} ({currentEpisodeComments.length})
              </Button>
              <Button
                variant={scope === "global" ? "primary" : "secondary"}
                size="xs"
                onClick={() => setScope("global")}
                className="font-mono"
              >
                All Anime Tweets ({allComments.length})
              </Button>
            </div>
          </div>
        )}

        {/* Results List */}
        <div ref={listRef} className="ui-search-results-scroll overflow-y-auto ui-scrollbar p-2 space-y-1.5 divide-y divide-[var(--border-subtle)]">
          {searchResults.length > 0 ? (
            searchResults.map((comment, index) => {
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={`${comment.seasonId}-${comment.episodeNumber}-${comment.id}`}
                  data-result-index={index}
                  onClick={() => handleSelectComment(comment)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`p-3 rounded-xl transition-[color,background-color,border-color,box-shadow,filter] duration-200 cursor-pointer space-y-1.5 ${
                    isSelected
                      ? "bg-[var(--accent-bg)] border border-[var(--accent-border)] shadow-xs"
                      : "hover:bg-[var(--bg-elevated)] border border-transparent"
                  }`}
                >
                  {/* Result Header Badge */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap font-mono">
                      <span className="px-2 py-0.5 rounded font-bold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)]">
                        {comment.seasonTitle} • Ep {comment.episodeNumber}
                      </span>
                      <span className="text-[var(--accent)] font-semibold">
                        #{comment.id}
                      </span>
                    </div>

                    <div className="font-mono text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      {isSelected && (
                        <span className="text-[var(--accent)] font-semibold hidden sm:inline">
                          ↵ Jump to live-tweet
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Comment Text Snippet */}
                  <p className="text-xs sm:text-sm text-[var(--text-main)] leading-relaxed line-clamp-3">
                    <HighlightMatch text={comment.text} query={query} />
                  </p>

                  {/* Character & Topic Tags */}
                  {((comment.characters && comment.characters.length > 0) ||
                    (comment.topics && comment.topics.length > 0)) && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      {comment.characters?.map((char) => (
                        <span
                          key={char}
                          className="font-sans text-[11px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]"
                        >
                          {char}
                        </span>
                      ))}
                      {comment.topics?.map((topic) => (
                        <span
                          key={topic}
                          className="font-sans text-[11px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--text-main)]">
                No broadcast live-tweets found.
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Try searching by character name, topic, or keywords.
              </p>
            </div>
          )}
        </div>
    </Modal>
  );
}
