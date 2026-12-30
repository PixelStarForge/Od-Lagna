"use client";

import React, { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { usePreferences } from "../lib/preferences";
import { useAdmin } from "../lib/admin-auth";
import { filterVisibleImages, resolveImageUrl } from "../lib/media-utils";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemCategoryOverview,
  type PowerSystemCategorySlug,
  type PowerSystemEntry,
} from "../lib/power-system-schema";
import {
  getPowerSystemEntrySearchBlob,
  mergePowerSystemCategories,
  mergePowerSystemEntries,
} from "../lib/power-system-utils";
import { PowerSystemDetailView } from "./PowerSystemDetailView";
import { PowerSystemImageGallery } from "./PowerSystemImageGallery";
import { Badge, Button, Card, VerificationBadge, inputVariants } from "./ui";

interface PowerSystemCategoryClientProps {
  categorySlug: PowerSystemCategorySlug;
  categories: PowerSystemCategoryOverview[];
  entries: PowerSystemEntry[];
}

export function PowerSystemCategoryClient({
  categorySlug,
  categories: baseCategories,
  entries: baseEntries,
}: PowerSystemCategoryClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const { admin, openEditor, overlay, apiBase, apiFetch, applyLocalOverlay, configs } = useAdmin();

  const pendingSet = useMemo(
    () => new Set(overlay.pendingMediaIds ?? []),
    [overlay.pendingMediaIds]
  );
  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  const mergedCategories = useMemo(
    () => mergePowerSystemCategories(baseCategories, overlay.powerSystemCategories),
    [baseCategories, overlay.powerSystemCategories]
  );
  const allEntries = useMemo(
    () => mergePowerSystemEntries(baseEntries, overlay.powerSystemEntries),
    [baseEntries, overlay.powerSystemEntries]
  );

  const categoryOverview = useMemo(
    () => mergedCategories.find((c) => c.slug === categorySlug)!,
    [mergedCategories, categorySlug]
  );
  const categoryMeta = POWER_SYSTEM_CATEGORY_MAP[categorySlug];

  const categoryEntries = useMemo(
    () =>
      allEntries
        .filter((e) => e.category === categorySlug)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allEntries, categorySlug]
  );

  const selectedId = searchParams.get("id");
  const selectedEntry = useMemo(() => {
    if (!selectedId) return null;
    return categoryEntries.find((e) => e.id === selectedId) || null;
  }, [categoryEntries, selectedId]);

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [showRedactedSpoilers, setShowRedactedSpoilers] = useState(false);
  const [revealedSectionIds, setRevealedSectionIds] = useState<Record<string, boolean>>({});
  const [revealedEntryIds, setRevealedEntryIds] = useState<Record<string, boolean>>({});
  const [overviewExpanded, setOverviewExpanded] = useState(true);
  const [inlineSecId, setInlineSecId] = useState<string | null>(null);
  const [inlineSecTitle, setInlineSecTitle] = useState("");
  const [inlineSecContent, setInlineSecContent] = useState("");
  const [inlineSecArc, setInlineSecArc] = useState("general");
  const [inlineSaving, setInlineSaving] = useState(false);
  const [inlineErr, setInlineErr] = useState<string | null>(null);

  const startInlineSection = (sec: { id: string; title: string; content: string; arc: string }) => {
    setInlineSecId(sec.id);
    setInlineSecTitle(sec.title);
    setInlineSecContent(sec.content);
    setInlineSecArc(sec.arc);
    setInlineErr(null);
  };

  const saveInlineSection = async () => {
    if (!inlineSecId || !inlineSecTitle.trim() || !inlineSecContent.trim()) {
      setInlineErr("Title and content are required.");
      return;
    }
    setInlineSaving(true);
    setInlineErr(null);
    try {
      const nextSections = categoryOverview.overviewSections.map((s) =>
        s.id === inlineSecId
          ? {
              ...s,
              title: inlineSecTitle.trim(),
              content: inlineSecContent.trim(),
              arc: inlineSecArc,
            }
          : s
      );
      const nextCat: PowerSystemCategoryOverview = {
        ...categoryOverview,
        overviewSections: nextSections,
      };
      const res = await apiFetch(
        `/api/admin/power-system/category/${encodeURIComponent(categorySlug)}`,
        { method: "PUT", body: JSON.stringify(nextCat) }
      );
      const data = (await res.json().catch(() => ({}))) as {
        category?: PowerSystemCategoryOverview;
        error?: string;
      };
      if (!res.ok || !data.category) {
        setInlineErr(data.error || "Failed to save section.");
        return;
      }
      applyLocalOverlay({ type: "power_system_category", category: data.category });
      setInlineSecId(null);
    } finally {
      setInlineSaving(false);
    }
  };

  const filteredResults = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const visible: Array<{ entry: PowerSystemEntry; isSpoiled: boolean }> = [];
    let hiddenSpoilerCount = 0;

    for (const entry of categoryEntries) {
      if (verifiedOnly && !entry.verified) continue;
      const isSpoiled =
        mounted && isArcSpoiler(entry.arc, spoilerArc, allowedIfRoutes);

      if (isSpoiled && !showRedactedSpoilers) {
        hiddenSpoilerCount++;
        continue;
      }

      if (q) {
        // Do not match hidden text of unrevealed spoiled entries
        if (isSpoiled && !revealedEntryIds[entry.id]) continue;
        const blob = getPowerSystemEntrySearchBlob(entry).toLowerCase();
        if (!blob.includes(q)) continue;
      }

      visible.push({ entry, isSpoiled });
    }

    return { visible, hiddenSpoilerCount };
  }, [
    categoryEntries,
    deferredQuery,
    verifiedOnly,
    mounted,
    spoilerArc,
    allowedIfRoutes,
    showRedactedSpoilers,
    revealedEntryIds,
  ]);

  if (selectedEntry) {
    return (
      <PowerSystemDetailView
        entry={selectedEntry}
        allEntries={allEntries}
        onBack={() => router.push(`/power-system/${categorySlug}`)}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Breadcrumb & Category Switcher */}
      <div className="space-y-3 border-b border-[var(--border-subtle)] pb-4">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs sm:text-sm font-mono text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--accent)] transition-colors">
            Home
          </Link>
          <span>/</span>
          <Link href="/power-system" className="hover:text-[var(--accent)] transition-colors">
            Power System
          </Link>
          <span>/</span>
          <span className="text-[var(--text-main)] font-semibold">
            {categoryMeta.name}
          </span>
        </nav>

        <div className="flex flex-wrap gap-1.5">
          {POWER_SYSTEM_CATEGORIES.map((cat) => {
            const active = cat.slug === categorySlug;
            return (
              <Link
                key={cat.slug}
                href={`/power-system/${cat.slug}`}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                  active
                    ? "bg-[var(--accent-bg)] border-[var(--accent-border)] text-[var(--accent)] font-semibold"
                    : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                {String(cat.order).padStart(2, "0")}. {cat.shortLabel}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Category Hero */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
            {categoryOverview.name}
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
            {categoryOverview.shortDescription}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {admin && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  openEditor({
                    type: "power_system_category",
                    category: categoryOverview,
                  })
                }
              >
                Edit Overview
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  openEditor({
                    type: "power_system_entry",
                    defaultCategory: categorySlug,
                  })
                }
              >
                + Add Entry
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Category Overview & Mechanics Sections */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
              Mechanics &amp; Overview
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Core rules and canonical explanation for {categoryOverview.name}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {admin && (
              <button
                type="button"
                onClick={() =>
                  openEditor({
                    type: "power_system_category",
                    category: categoryOverview,
                  })
                }
                className="px-2.5 py-1 rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer"
              >
                Edit Overview
              </button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setOverviewExpanded((v) => !v)}
            >
              {overviewExpanded ? "Collapse" : "Expand"}
            </Button>
          </div>
        </div>

        {overviewExpanded && (
          <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
            {categoryOverview.overviewSections.length === 0 ? (
              <p className="text-xs sm:text-sm text-[var(--text-muted)] italic">
                No overview sections added yet.
              </p>
            ) : (
              categoryOverview.overviewSections.map((sec) => {
                const isSpoiled =
                  mounted &&
                  isArcSpoiler(sec.arc, spoilerArc, allowedIfRoutes) &&
                  !revealedSectionIds[sec.id];
                const arcMeta = getArcMetadata(sec.arc);
                const isEditingHere = admin && inlineSecId === sec.id;

                return (
                  <div
                    key={sec.id}
                    className="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2"
                  >
                    {isEditingHere ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            className={`${inputVariants({ size: "sm" })} sm:col-span-8`}
                            value={inlineSecTitle}
                            onChange={(e) => setInlineSecTitle(e.target.value)}
                            placeholder="Section title"
                          />
                          <select
                            className={`${inputVariants({ size: "sm" })} sm:col-span-4`}
                            value={inlineSecArc}
                            onChange={(e) => setInlineSecArc(e.target.value)}
                          >
                            <option value="general">General</option>
                            {configs.arcs.map((a) => (
                              <option key={a.slug} value={a.slug}>
                                Arc {a.order}: {a.name}
                              </option>
                            ))}
                            {configs.ifRoutes.map((r) => (
                              <option key={r.slug} value={r.slug}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={4}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs sm:text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
                          value={inlineSecContent}
                          onChange={(e) => setInlineSecContent(e.target.value)}
                        />
                        {inlineErr && (
                          <p className="text-xs text-[var(--accent)]">{inlineErr}</p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setInlineSecId(null)}
                            disabled={inlineSaving}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="xs"
                            onClick={saveInlineSection}
                            disabled={inlineSaving}
                          >
                            {inlineSaving ? "Saving..." : "Save Changes"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-[var(--text-main)]">
                            {isSpoiled ? "Spoiler-Protected Overview Section" : sec.title}
                          </h3>
                          <div className="flex items-center gap-2">
                            {admin && !isSpoiled && (
                              <button
                                type="button"
                                onClick={() => startInlineSection(sec)}
                                className="px-2 py-0.5 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                              >
                                Edit Inline
                              </button>
                            )}
                            <Badge variant="mono" size="xs">
                              {arcMeta.name.split(":")[0]}
                            </Badge>
                          </div>
                        </div>
                        {isSpoiled ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSectionIds((prev) => ({ ...prev, [sec.id]: true }))
                            }
                            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 cursor-pointer font-medium"
                          >
                            <span><svg className="w-3 h-3 inline shrink-0 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>Spoiler ({arcMeta.name.split(":")[0]})</span>
                            <span className="underline font-semibold">Reveal Section</span>
                          </button>
                        ) : (
                          <p className="text-xs sm:text-sm text-[var(--text-muted)] font-prose whitespace-pre-line leading-relaxed">
                            {sec.content}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}

            {filterVisibleImages(categoryOverview.images, removedSet).length > 0 && (
              <div className="pt-2">
                <PowerSystemImageGallery
                  images={categoryOverview.images}
                  fallbackArc="general"
                  fallbackAlt={categoryOverview.name}
                  compact
                />
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${categoryMeta.name.toLowerCase()}...`}
            className={inputVariants({ size: "md" })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
            />
            <span>Verified only</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={showRedactedSpoilers}
              onChange={(e) => setShowRedactedSpoilers(e.target.checked)}
              className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
            />
            <span>Show spoiler-locked entries as redacted cards</span>
          </label>

          <Badge variant="mono" size="xs">
            {filteredResults.visible.length} shown
            {filteredResults.hiddenSpoilerCount > 0 && !showRedactedSpoilers
              ? ` · ${filteredResults.hiddenSpoilerCount} spoiler-hidden`
              : ""}
          </Badge>
        </div>
      </div>

      {/* Entries Grid */}
      {filteredResults.visible.length === 0 ? (
        <Card className="p-10 text-center space-y-2 border-dashed">
          <p className="text-sm text-[var(--text-muted)]">
            No {categoryMeta.name.toLowerCase()} entries match your current filters and spoiler cutoff.
          </p>
          {filteredResults.hiddenSpoilerCount > 0 && (
            <p className="text-xs text-[var(--text-faint)]">
              {filteredResults.hiddenSpoilerCount} entry(s) are hidden by your Arc spoiler setting.
            </p>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredResults.visible.map(({ entry, isSpoiled }) => {
            const isRedacted = isSpoiled && !revealedEntryIds[entry.id];
            const arcMeta = getArcMetadata(entry.arc);

            if (isRedacted) {
              return (
                <Card
                  key={entry.id}
                  className="p-5 flex flex-col justify-between gap-4 border-amber-500/30 bg-amber-500/5"
                >
                  <div className="space-y-2">
                    <Badge variant="unverified" size="xs" className="font-mono">
                      <svg className="w-3 h-3 inline shrink-0 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>Spoiler ({arcMeta.name.split(":")[0]})
                    </Badge>
                    <p className="text-sm font-semibold text-[var(--text-main)]">
                      Redacted {categoryMeta.shortLabel} Entry
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Hidden by your current spoiler filter ({arcMeta.name}).
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setRevealedEntryIds((prev) => ({ ...prev, [entry.id]: true }))
                    }
                  >
                    Reveal Card
                  </Button>
                </Card>
              );
            }

            const firstSafeImg = filterVisibleImages(entry.images, removedSet).find(
              (im) =>
                !mounted ||
                (!isArcSpoiler(im.arc || entry.arc, spoilerArc, allowedIfRoutes) &&
                  (!im.ifRoute || !isArcSpoiler(im.ifRoute, spoilerArc, allowedIfRoutes)))
            );
            const firstSafeImgSrc = firstSafeImg
              ? resolveImageUrl(firstSafeImg, "thumb", pendingSet, apiBase)
              : null;

            return (
              <Card
                key={entry.id}
                interactive
                className="overflow-hidden flex flex-col justify-between"
              >
                {firstSafeImg && firstSafeImgSrc && (
                  <Link
                    href={`/power-system/${categorySlug}?id=${encodeURIComponent(entry.id)}`}
                    className="block border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={firstSafeImgSrc}
                      alt={firstSafeImg.alt || entry.name}
                      width={firstSafeImg.width}
                      height={firstSafeImg.height}
                      loading="lazy"
                      decoding="async"
                      style={{
                        backgroundColor: firstSafeImg.dominantColor || undefined,
                        objectPosition: firstSafeImg.focalPoint
                          ? `${firstSafeImg.focalPoint.x * 100}% ${firstSafeImg.focalPoint.y * 100}%`
                          : undefined,
                      }}
                      className="w-full h-40 object-cover"
                    />
                  </Link>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="neutral" size="xs" className="font-mono">
                      {arcMeta.name.split(":")[0]}
                    </Badge>
                    <VerificationBadge verified={entry.verified} />
                  </div>

                  <div>
                    <Link
                      href={`/power-system/${categorySlug}?id=${encodeURIComponent(entry.id)}`}
                      className="text-base sm:text-lg font-bold text-[var(--text-main)] hover:text-[var(--accent)] transition-colors block"
                    >
                      {entry.name}
                    </Link>
                    {entry.japaneseName && (
                      <p className="text-xs font-mono text-[var(--text-faint)]">
                        {entry.japaneseName}
                      </p>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--text-muted)] line-clamp-3 leading-relaxed">
                    {entry.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[var(--text-faint)]">
                    {entry.holders.length} linked character{entry.holders.length === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-2">
                    {admin && (
                      <button
                        type="button"
                        onClick={() =>
                          openEditor({ type: "power_system_entry", entry })
                        }
                        className="px-2 py-0.5 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white font-mono font-semibold transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                    <Link
                      href={`/power-system/${categorySlug}?id=${encodeURIComponent(entry.id)}`}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      Details →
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
