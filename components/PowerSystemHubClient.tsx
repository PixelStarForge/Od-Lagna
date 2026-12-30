"use client";

import React, { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { usePreferences } from "../lib/preferences";
import { useAdmin } from "../lib/admin-auth";
import { filterVisibleImages, resolveImageUrl } from "../lib/media-utils";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemCategoryOverview,
  type PowerSystemEntry,
} from "../lib/power-system-schema";
import {
  getPowerSystemEntrySearchBlob,
  mergePowerSystemCategories,
  mergePowerSystemEntries,
} from "../lib/power-system-utils";
import { Badge, Button, Card, VerificationBadge, inputVariants } from "./ui";

interface PowerSystemHubClientProps {
  categories: PowerSystemCategoryOverview[];
  entries: PowerSystemEntry[];
}

export function PowerSystemHubClient({
  categories: baseCategories,
  entries: baseEntries,
}: PowerSystemHubClientProps) {
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const { admin, openEditor, overlay, apiBase } = useAdmin();

  const pendingSet = useMemo(
    () => new Set(overlay.pendingMediaIds ?? []),
    [overlay.pendingMediaIds]
  );
  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  const categories = useMemo(
    () => mergePowerSystemCategories(baseCategories, overlay.powerSystemCategories),
    [baseCategories, overlay.powerSystemCategories]
  );
  const entries = useMemo(
    () => mergePowerSystemEntries(baseEntries, overlay.powerSystemEntries),
    [baseEntries, overlay.powerSystemEntries]
  );

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);

  const countsByCategory = useMemo(() => {
    const map = new Map<string, { visible: number; hidden: number }>();
    for (const cat of POWER_SYSTEM_CATEGORIES) {
      map.set(cat.slug, { visible: 0, hidden: 0 });
    }
    for (const entry of entries) {
      const stats = map.get(entry.category);
      if (!stats) continue;
      const spoiled = mounted && isArcSpoiler(entry.arc, spoilerArc, allowedIfRoutes);
      if (spoiled) stats.hidden++;
      else stats.visible++;
    }
    return map;
  }, [entries, mounted, spoilerArc, allowedIfRoutes]);

  const matchingEntries = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return [];
    return entries
      .filter((entry) => {
        if (mounted && isArcSpoiler(entry.arc, spoilerArc, allowedIfRoutes)) return false;
        return getPowerSystemEntrySearchBlob(entry).toLowerCase().includes(q);
      })
      .slice(0, 24);
  }, [entries, deferredQuery, mounted, spoilerArc, allowedIfRoutes]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="space-y-2 max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-main)]">
            Power System
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
            Comprehensive spoiler-protected guide to Re:Zero&apos;s Authorities, Divine Protections,
            Magic, Spirits, Flow Method, Curses, Contracts, Metias, Enchanted Swords, and
            specialized techniques.
          </p>
        </div>

        {admin && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => openEditor({ type: "power_system_entry" })}
          >
            + New Power System Entry
          </Button>
        )}
      </div>

      {/* Quick Search */}
      <div className="max-w-xl">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Quick search across all 10 power system categories..."
          className={inputVariants({ size: "md" })}
        />
      </div>

      {/* Quick Search Results (when query active) */}
      {deferredQuery.trim() ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[var(--text-main)]">
              Matching Entries ({matchingEntries.length})
            </h2>
            <Button type="button" variant="ghost" size="xs" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </div>

          {matchingEntries.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[var(--text-muted)] border-dashed">
              No spoiler-safe power system entries match &ldquo;{deferredQuery.trim()}&rdquo;.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {matchingEntries.map((entry) => {
                const catMeta = POWER_SYSTEM_CATEGORY_MAP[entry.category];
                return (
                  <Card key={entry.id} interactive className="p-5 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="accent" size="xs" className="font-mono">
                          {catMeta.shortLabel}
                        </Badge>
                        <VerificationBadge verified={entry.verified} />
                      </div>
                      <Link
                        href={`/power-system/${entry.category}?id=${encodeURIComponent(entry.id)}`}
                        className="text-base font-bold text-[var(--text-main)] hover:text-[var(--accent)] transition-colors block"
                      >
                        {entry.name}
                      </Link>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-3">
                        {entry.summary}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                      <span className="font-mono text-[var(--text-faint)]">
                        {getArcMetadata(entry.arc).name.split(":")[0]}
                      </span>
                      <Link
                        href={`/power-system/${entry.category}?id=${encodeURIComponent(entry.id)}`}
                        className="font-semibold text-[var(--accent)] hover:underline"
                      >
                        Open →
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* 10 Category Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {categories.map((cat) => {
            const meta = POWER_SYSTEM_CATEGORY_MAP[cat.slug];
            const stats = countsByCategory.get(cat.slug) || { visible: 0, hidden: 0 };

            const firstSafeCatImg = filterVisibleImages(cat.images, removedSet).find(
              (im) =>
                !mounted ||
                (!isArcSpoiler(im.arc || "general", spoilerArc, allowedIfRoutes) &&
                  (!im.ifRoute || !isArcSpoiler(im.ifRoute, spoilerArc, allowedIfRoutes)))
            );
            const firstSafeCatImgSrc = firstSafeCatImg
              ? resolveImageUrl(firstSafeCatImg, "thumb", pendingSet, apiBase)
              : null;

            return (
              <Card
                key={cat.slug}
                interactive
                className="overflow-hidden flex flex-col justify-between"
              >
                {firstSafeCatImg && firstSafeCatImgSrc && (
                  <Link
                    href={`/power-system/${cat.slug}`}
                    className="block border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={firstSafeCatImgSrc}
                      alt={firstSafeCatImg.alt || cat.name}
                      width={firstSafeCatImg.width}
                      height={firstSafeCatImg.height}
                      loading="lazy"
                      decoding="async"
                      style={{
                        backgroundColor: firstSafeCatImg.dominantColor || undefined,
                        objectPosition: firstSafeCatImg.focalPoint
                          ? `${firstSafeCatImg.focalPoint.x * 100}% ${firstSafeCatImg.focalPoint.y * 100}%`
                          : undefined,
                      }}
                      className="w-full h-36 object-cover"
                    />
                  </Link>
                )}
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-[var(--accent)]">
                      CATEGORY {String(meta.order).padStart(2, "0")}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <Link
                      href={`/power-system/${cat.slug}`}
                      className="text-lg sm:text-xl font-bold text-[var(--text-main)] hover:text-[var(--accent)] transition-colors block"
                    >
                      {cat.name}
                    </Link>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                      {cat.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[var(--text-faint)]">
                    {stats.visible} entr{stats.visible === 1 ? "y" : "ies"}
                    {stats.hidden > 0 ? ` · ${stats.hidden} spoiler-locked` : ""}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {admin && (
                      <button
                        type="button"
                        onClick={() =>
                          openEditor({ type: "power_system_category", category: cat })
                        }
                        className="px-2 py-0.5 rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white font-mono font-semibold transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                    <Link
                      href={`/power-system/${cat.slug}`}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      Explore →
                    </Link>
                  </div>
                </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
