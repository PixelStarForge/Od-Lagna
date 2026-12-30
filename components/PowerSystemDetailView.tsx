"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { usePreferences } from "../lib/preferences";
import { useAdmin } from "../lib/admin-auth";
import { filterVisibleImages } from "../lib/media-utils";
import {
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemEntry,
} from "../lib/power-system-schema";
import {
  formatPowerHolderStatus,
  getEntryDetailHighlights,
} from "../lib/power-system-utils";
import { PowerSystemImageGallery } from "./PowerSystemImageGallery";
import { Badge, Button, Card, VerificationBadge, inputVariants } from "./ui";

interface PowerSystemDetailViewProps {
  entry: PowerSystemEntry;
  allEntries: PowerSystemEntry[];
  onBack: () => void;
}

function SpoilerMaskButton({
  arcSlug,
  label = "Reveal",
  onReveal,
}: {
  arcSlug: string;
  label?: string;
  onReveal: () => void;
}) {
  const arcMeta = getArcMetadata(arcSlug);
  return (
    <button
      type="button"
      onClick={onReveal}
      title={`Contains spoiler from ${arcMeta.name}. Click to reveal.`}
      className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer font-medium"
    >
      <span><svg className="w-3 h-3 inline shrink-0 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>Spoiler ({arcMeta.name.split(":")[0]})</span>
      <span className="underline font-semibold">{label}</span>
    </button>
  );
}

export function PowerSystemDetailView({
  entry,
  allEntries,
  onBack,
}: PowerSystemDetailViewProps) {
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const { admin, openEditor, overlay, apiFetch, applyLocalOverlay, configs } = useAdmin();

  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );
  const visibleImages = useMemo(
    () => filterVisibleImages(entry.images, removedSet),
    [entry.images, removedSet]
  );
  const [entryRevealed, setEntryRevealed] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(entry.summary);
  const [inlineSecId, setInlineSecId] = useState<string | null>(null);
  const [inlineSecTitle, setInlineSecTitle] = useState("");
  const [inlineSecContent, setInlineSecContent] = useState("");
  const [inlineSecArc, setInlineSecArc] = useState("general");
  const [inlineSaving, setInlineSaving] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const persistEntryPatch = async (nextEntry: PowerSystemEntry) => {
    setInlineSaving(true);
    setInlineError(null);
    try {
      const res = await apiFetch(
        `/api/admin/power-system/entry/${encodeURIComponent(entry.id)}`,
        { method: "PUT", body: JSON.stringify(nextEntry) }
      );
      const data = (await res.json().catch(() => ({}))) as {
        entry?: PowerSystemEntry;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setInlineError(data.error || "Save failed");
        return false;
      }
      applyLocalOverlay({
        type: "power_system_entry",
        edit: { deleted: false, entry: data.entry },
      });
      return true;
    } finally {
      setInlineSaving(false);
    }
  };

  const catMeta = POWER_SYSTEM_CATEGORY_MAP[entry.category];
  const entryArcMeta = getArcMetadata(entry.arc);
  const isEntrySpoiled =
    mounted && isArcSpoiler(entry.arc, spoilerArc, allowedIfRoutes);
  const isShielded = isEntrySpoiled && !entryRevealed;

  const revealKey = (key: string) =>
    setRevealedKeys((prev) => ({ ...prev, [key]: true }));

  const highlights = useMemo(() => getEntryDetailHighlights(entry), [entry]);

  const relatedEntries = useMemo(() => {
    if (!entry.relatedEntryIds.length) return [];
    const byId = new Map(allEntries.map((e) => [e.id, e]));
    return entry.relatedEntryIds
      .map((id) => byId.get(id))
      .filter((item): item is PowerSystemEntry => Boolean(item));
  }, [entry.relatedEntryIds, allEntries]);

  const arcSubItems = [
    ...(entry.details.abilities || []).map((item, idx) => ({
      kind: "Ability",
      key: `ability-${idx}`,
      ...item,
    })),
    ...(entry.details.terms || []).map((item, idx) => ({
      kind: "Term / Clause",
      key: `term-${idx}`,
      ...item,
    })),
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--accent)] transition-colors">
            Home
          </Link>
          <span>/</span>
          <Link href="/power-system" className="hover:text-[var(--accent)] transition-colors">
            Power System
          </Link>
          <span>/</span>
          <button
            type="button"
            onClick={onBack}
            className="hover:text-[var(--accent)] transition-colors cursor-pointer"
          >
            {catMeta.name}
          </button>
          <span>/</span>
          <span className="text-[var(--text-main)] font-semibold truncate max-w-[220px] sm:max-w-none">
            {isShielded ? "Spoiler-Protected Entry" : entry.name}
          </span>
        </nav>

        <div className="flex items-center gap-2">
          {admin && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openEditor({ type: "power_system_entry", entry })}
            >
              Edit Entry
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            ← Back to {catMeta.shortLabel}
          </Button>
        </div>
      </div>

      {/* Entry-level Spoiler Shield */}
      {isShielded ? (
        <Card className="p-8 sm:p-12 text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-bg)] border border-[var(--accent-border)] text-[var(--accent)] text-xs font-mono font-bold uppercase tracking-wider">
            <svg className="w-3 h-3 inline shrink-0 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>Spoiler Protection Active
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)]">
            This entry contains {entryArcMeta.name} spoilers
          </h1>
          <p className="text-sm text-[var(--text-muted)] max-w-xl mx-auto">
            Your current spoiler cutoff is lower than{" "}
            <strong className="text-[var(--text-main)]">{entryArcMeta.name}</strong>. Reveal
            this entry only if you want to view spoilers.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              variant="primary"
              onClick={() => setEntryRevealed(true)}
            >
              Reveal Entry Anyway
            </Button>
            <Button type="button" variant="outline" onClick={onBack}>
              Return to {catMeta.name}
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-8">
          {/* Header Card */}
          <Card className="p-5 sm:p-8 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent" size="xs" className="font-mono">
                  {catMeta.name}
                </Badge>
                <Badge variant="neutral" size="xs" className="font-mono">
                  {entryArcMeta.name}
                </Badge>
                <VerificationBadge verified={entry.verified} />
                <span className="text-[11px] font-mono text-[var(--text-faint)]">
                  #{entry.id}
                </span>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
                    {entry.name}
                  </h1>
                  {entry.japaneseName && (
                    <p className="text-sm font-mono text-[var(--text-muted)]">
                      {entry.japaneseName}
                    </p>
                  )}
                </div>
                {admin && (
                  <button
                    type="button"
                    onClick={() => openEditor({ type: "power_system_entry", entry })}
                    className="px-3 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Full Editor
                  </button>
                )}
              </div>

              {entry.aliases.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-faint)]">
                    Aliases:
                  </span>
                  {entry.aliases.map((alias) => {
                    const key = `alias-${alias.name}`;
                    const spoiled =
                      mounted &&
                      isArcSpoiler(alias.arc, spoilerArc, allowedIfRoutes) &&
                      !revealedKeys[key];
                    if (spoiled) {
                      return (
                        <SpoilerMaskButton
                          key={alias.name}
                          arcSlug={alias.arc}
                          onReveal={() => revealKey(key)}
                        />
                      );
                    }
                    return (
                      <Badge key={alias.name} variant="neutral" size="xs">
                        {alias.name}
                      </Badge>
                    );
                  })}
                </div>
              )}

              {editingSummary && admin ? (
                <div className="space-y-2 pt-2">
                  <textarea
                    rows={3}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
                    value={summaryDraft}
                    onChange={(e) => setSummaryDraft(e.target.value)}
                  />
                  {inlineError && (
                    <p className="text-xs text-[var(--accent)]">{inlineError}</p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setEditingSummary(false)}
                      disabled={inlineSaving}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="xs"
                      disabled={inlineSaving || !summaryDraft.trim()}
                      onClick={async () => {
                        const ok = await persistEntryPatch({
                          ...entry,
                          summary: summaryDraft.trim(),
                        });
                        if (ok) setEditingSummary(false);
                      }}
                    >
                      {inlineSaving ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3 pt-2">
                  <p className="text-sm sm:text-base text-[var(--text-muted)] font-prose leading-relaxed">
                    {entry.summary}
                  </p>
                  {admin && (
                    <button
                      type="button"
                      onClick={() => {
                        setSummaryDraft(entry.summary);
                        setInlineError(null);
                        setEditingSummary(true);
                      }}
                      className="px-2 py-0.5 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-[11px] font-mono font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      Edit Inline
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Category-Specific Structured Highlights */}
            {highlights.length > 0 && (
              <div className="pt-5 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {highlights.map((item) => (
                  <div
                    key={item.label}
                    className="p-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1"
                  >
                    <p className="text-[10px] sm:text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-faint)]">
                      {item.label}
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--text-main)] leading-relaxed">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Sub-items (Abilities / Contract Terms) */}
          {arcSubItems.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]">
                {entry.category === "contracts" ? "Terms & Clauses" : "Notable Abilities"}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {arcSubItems.map((item) => {
                  const spoiled =
                    mounted &&
                    isArcSpoiler(item.arc, spoilerArc, allowedIfRoutes) &&
                    !revealedKeys[item.key];
                  return (
                    <Card key={item.key} className="p-4 space-y-2">
                      {spoiled ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-[var(--text-muted)]">
                            Hidden {item.kind}
                          </span>
                          <SpoilerMaskButton
                            arcSlug={item.arc}
                            onReveal={() => revealKey(item.key)}
                          />
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-[var(--text-main)]">
                              {item.name}
                            </h3>
                            <Badge variant="mono" size="xs">
                              {getArcMetadata(item.arc).name.split(":")[0]}
                            </Badge>
                          </div>
                          {item.description && (
                            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                              {item.description}
                            </p>
                          )}
                        </>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {/* Holders / Wielders / Contractors */}
          {entry.holders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]">
                  {catMeta.holderLabel}
                </h2>
                <Badge variant="mono" size="xs">
                  {entry.holders.length}
                </Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {entry.holders.map((holder, idx) => {
                  const key = `holder-${idx}-${holder.characterName}`;
                  const spoiled =
                    mounted &&
                    isArcSpoiler(holder.arc, spoilerArc, allowedIfRoutes) &&
                    !revealedKeys[key];

                  return (
                    <Card key={key} className="p-4 sm:p-5 space-y-2.5">
                      {spoiled ? (
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-mono text-[var(--text-muted)]">
                            Spoiler-protected holder entry
                          </span>
                          <SpoilerMaskButton
                            arcSlug={holder.arc}
                            onReveal={() => revealKey(key)}
                          />
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {holder.characterId ? (
                                <Link
                                  href={`/characters?id=${encodeURIComponent(holder.characterId)}`}
                                  className="text-sm sm:text-base font-bold text-[var(--text-main)] hover:text-[var(--accent)] transition-colors"
                                >
                                  {holder.characterName} →
                                </Link>
                              ) : (
                                <span className="text-sm sm:text-base font-bold text-[var(--text-main)]">
                                  {holder.characterName}
                                </span>
                              )}
                              {holder.role && (
                                <Badge variant="neutral" size="xs">
                                  {holder.role}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant={holder.status === "active" ? "verified" : "mono"}
                                size="xs"
                              >
                                {formatPowerHolderStatus(holder.status)}
                              </Badge>
                              <Badge variant="mono" size="xs">
                                {getArcMetadata(holder.arc).name.split(":")[0]}
                              </Badge>
                            </div>
                          </div>

                          {holder.abilityName && (
                            <p className="text-xs font-mono font-semibold text-[var(--accent)]">
                              Manifestation / Title: {holder.abilityName}
                            </p>
                          )}

                          {holder.description && (
                            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                              {holder.description}
                            </p>
                          )}
                        </>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {/* Lore & Mechanics Sections */}
          {(entry.loreSections.length > 0 || admin) && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]">
                  Detailed Lore &amp; Mechanics
                </h2>
                {admin && (
                  <button
                    type="button"
                    onClick={() => openEditor({ type: "power_system_entry", entry })}
                    className="px-2.5 py-1 rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-xs font-mono font-semibold transition-colors cursor-pointer"
                  >
                    + Manage Sections
                  </button>
                )}
              </div>
              <div className="space-y-4">
                {entry.loreSections.map((sec) => {
                  const key = `sec-${sec.id}`;
                  const spoiled =
                    mounted &&
                    isArcSpoiler(sec.arc, spoilerArc, allowedIfRoutes) &&
                    !revealedKeys[key];
                  const isEditingHere = admin && inlineSecId === sec.id;

                  return (
                    <Card key={sec.id} className="p-5 sm:p-6 space-y-3">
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
                            rows={5}
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
                            value={inlineSecContent}
                            onChange={(e) => setInlineSecContent(e.target.value)}
                          />
                          {inlineError && (
                            <p className="text-xs text-[var(--accent)]">{inlineError}</p>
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
                              disabled={inlineSaving || !inlineSecTitle.trim() || !inlineSecContent.trim()}
                              onClick={async () => {
                                const nextSections = entry.loreSections.map((s) =>
                                  s.id === sec.id
                                    ? {
                                        ...s,
                                        title: inlineSecTitle.trim(),
                                        content: inlineSecContent.trim(),
                                        arc: inlineSecArc,
                                      }
                                    : s
                                );
                                const ok = await persistEntryPatch({
                                  ...entry,
                                  loreSections: nextSections,
                                });
                                if (ok) setInlineSecId(null);
                              }}
                            >
                              {inlineSaving ? "Saving..." : "Save Changes"}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
                              {spoiled ? "Spoiler-Protected Section" : sec.title}
                            </h3>
                            <div className="flex items-center gap-2">
                              {admin && !spoiled && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineSecId(sec.id);
                                    setInlineSecTitle(sec.title);
                                    setInlineSecContent(sec.content);
                                    setInlineSecArc(sec.arc);
                                    setInlineError(null);
                                  }}
                                  className="px-2 py-0.5 rounded border border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent-text)] hover:bg-[var(--accent-solid)] hover:text-white text-[11px] font-mono font-semibold transition-colors cursor-pointer"
                                >
                                  Edit Inline
                                </button>
                              )}
                              <Badge variant="mono" size="xs">
                                {getArcMetadata(sec.arc).name.split(":")[0]}
                              </Badge>
                            </div>
                          </div>

                          {spoiled ? (
                            <div className="pt-1">
                              <SpoilerMaskButton
                                arcSlug={sec.arc}
                                label="Reveal Section"
                                onReveal={() => revealKey(key)}
                              />
                            </div>
                          ) : (
                            <p className="text-sm sm:text-base text-[var(--text-muted)] font-prose whitespace-pre-line leading-relaxed">
                              {sec.content}
                            </p>
                          )}
                        </>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {/* Future-Ready Images Gallery (rendered only when visible images exist) */}
          {visibleImages.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]">
                Reference Images
              </h2>
              <PowerSystemImageGallery
                images={visibleImages}
                fallbackArc={entry.arc}
                fallbackAlt={entry.name}
              />
            </section>
          )}

          {/* Cross-Links & Sources Footer */}
          <Card className="p-5 sm:p-6 space-y-5">
            {relatedEntries.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-faint)]">
                  Related Power System Entries
                </p>
                <div className="flex flex-wrap gap-2">
                  {relatedEntries.map((rel) => {
                    const relSpoiled =
                      mounted && isArcSpoiler(rel.arc, spoilerArc, allowedIfRoutes);
                    return (
                      <Link
                        key={rel.id}
                        href={`/power-system/${rel.category}?id=${encodeURIComponent(rel.id)}`}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[var(--text-main)] transition-colors"
                      >
                        <span className="inline-flex items-center gap-1">
                          {relSpoiled && (
                            <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                            </svg>
                          )}
                          {relSpoiled ? `${rel.category} Spoiler` : rel.name}
                        </span>
                        <span className="text-[var(--accent)]">→</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {entry.topics.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-faint)]">
                  Related Archive Topics
                </p>
                <div className="flex flex-wrap gap-2">
                  {entry.topics.map((topic) => (
                    <Link
                      key={topic}
                      href={`/browse?topic=${encodeURIComponent(topic)}`}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors"
                    >
                      <span>#{topic}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-faint)]">
                  Sources &amp; Citations
                </p>
                <VerificationBadge verified={entry.verified} />
              </div>
              <ul className="space-y-1 text-xs text-[var(--text-muted)]">
                {entry.sources.map((src, idx) => (
                  <li key={idx} className="font-mono break-all">
                    {src.type === "url" && src.value ? (
                      <a
                        href={src.value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--accent)] hover:underline"
                      >
                        {src.value}
                      </a>
                    ) : (
                      <span>{src.value || "Text reference"}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
