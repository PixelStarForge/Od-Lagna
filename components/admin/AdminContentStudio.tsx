"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAdmin } from "../../lib/admin-auth";
import type {
  AnimeCatalogEntry,
  CharacterDetail,
  EpisodeCommentary,
  IfRouteConfig,
  QnaEntry,
  SupplementEntry,
  TimelineEra,
  TimelineEvent,
  TimelineIfRoute,
  TriviaEntry,
  TwitterShortStory,
} from "../../lib/schema";
import type {
  CharacterStarRecord,
  ConstellationRecord,
  StarRecord,
} from "../../lib/constellation-schema";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemCategoryOverview,
  type PowerSystemCategorySlug,
  type PowerSystemEntry,
} from "../../lib/power-system-schema";
import {
  mergePowerSystemCategories,
  mergePowerSystemEntries,
} from "../../lib/power-system-utils";
import { mergeCharactersWithOverlay } from "../../lib/relationship-utils";
import { Badge, Button, Card, inputVariants } from "../ui";
import type { SelectOption } from "../CustomSelect";
import { ContributorsManager } from "./ContributorsManager";
import { MediaImageField, normalizeMediaImagesForSave } from "./MediaImageField";

type TabKey =
  | "timeline"
  | "characters"
  | "power-system"
  | "anime"
  | "stories"
  | "constellations"
  | "archive"
  | "config";

interface QnaSummary {
  id: string;
  question: string;
  arc: string;
}

export function AdminContentStudio({
  onStatus,
}: {
  onStatus: (msg: string | null) => void;
}) {
  const { admin, apiFetch, configs, openEditor, applyLocalOverlay, overlay } = useAdmin();
  const arcOptions = useMemo<SelectOption[]>(
    () => [
      { value: "general", label: "General / No Story Spoilers", group: "General" },
      ...configs.arcs
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((a) => ({
          value: a.slug,
          label: `Arc ${a.order}: ${a.name}`,
          group: "Main Story Arcs",
        })),
      ...configs.ifRoutes.map((r) => ({
        value: r.slug,
        label: r.name,
        group: r.type === "side-story" ? "Side Stories" : "IF Routes",
      })),
    ],
    [configs.arcs, configs.ifRoutes]
  );
  const [tab, setTab] = useState<TabKey>("timeline");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);

  const [qnaSummaries, setQnaSummaries] = useState<QnaSummary[]>([]);
  const [triviaList, setTriviaList] = useState<TriviaEntry[]>([]);
  const [characters, setCharacters] = useState<CharacterDetail[]>([]);
  const [seasons, setSeasons] = useState<AnimeCatalogEntry[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeCommentary[]>([]);
  const [selectedSeasonEdit, setSelectedSeasonEdit] = useState<AnimeCatalogEntry | null>(null);
  const [creatingEpisode, setCreatingEpisode] = useState<{
    seasonId: string;
    episodeNumber: number;
    titleEn: string;
    airDate: string;
  } | null>(null);

  const [stories, setStories] = useState<IfRouteConfig[]>([]);
  const [supplements, setSupplements] = useState<Array<{ storySlug: string; entry: SupplementEntry }>>([]);
  const [twitterStories, setTwitterStories] = useState<TwitterShortStory[]>([]);

  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [eras, setEras] = useState<TimelineEra[]>([]);
  const [ifRoutes, setIfRoutes] = useState<TimelineIfRoute[]>([]);
  const [editingEra, setEditingEra] = useState<TimelineEra | null>(null);
  const [editingIfRoute, setEditingIfRoute] = useState<TimelineIfRoute | null>(null);

  const [stars, setStars] = useState<StarRecord[]>([]);
  const [charStars, setCharStars] = useState<CharacterStarRecord[]>([]);
  const [constellations, setConstellations] = useState<ConstellationRecord[]>([]);
  const [editingConstellation, setEditingConstellation] = useState<ConstellationRecord | null>(null);

  const [configKey, setConfigKey] = useState<
    "reading_guide" | "contributors" | "arcs" | "characters" | "topics"
  >("reading_guide");
  const [configJson, setConfigJson] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);

  const [psCategories, setPsCategories] = useState<PowerSystemCategoryOverview[]>([]);
  const [psEntries, setPsEntries] = useState<PowerSystemEntry[]>([]);
  const [psFilterCat, setPsFilterCat] = useState<PowerSystemCategorySlug | "all">("all");

  useEffect(() => {
    let active = true;
    const loadTab = async () => {
      setLoading(true);
      try {
        if (tab === "archive") {
          const [qRes, tRes] = await Promise.all([
            apiFetch("/api/admin/qna"),
            apiFetch("/api/admin/trivia"),
          ]);
          const [qData, tData] = await Promise.all([
            qRes.ok ? (qRes.json() as Promise<QnaSummary[]>) : null,
            tRes.ok ? (tRes.json() as Promise<TriviaEntry[]>) : null,
          ]);
          if (active) {
            if (Array.isArray(qData)) setQnaSummaries(qData);
            if (Array.isArray(tData)) setTriviaList(tData);
          }
        } else if (tab === "characters") {
          const res = await apiFetch("/api/admin/characters");
          const d = res.ok ? ((await res.json()) as { entries?: CharacterDetail[] }) : null;
          if (active && d?.entries) setCharacters(d.entries);
        } else if (tab === "anime") {
          const res = await apiFetch("/api/admin/anime");
          const d = res.ok
            ? ((await res.json()) as { seasons?: AnimeCatalogEntry[]; episodes?: EpisodeCommentary[] })
            : null;
          if (active && d) {
            setSeasons(d.seasons || []);
            setEpisodes(d.episodes || []);
          }
        } else if (tab === "stories") {
          const [sRes, supRes, twRes] = await Promise.all([
            apiFetch("/api/admin/stories"),
            apiFetch("/api/admin/supplements"),
            apiFetch("/api/admin/twitter-stories"),
          ]);
          const [sData, supData, twData] = await Promise.all([
            sRes.ok ? (sRes.json() as Promise<{ entries?: IfRouteConfig[] }>) : null,
            supRes.ok
              ? (supRes.json() as Promise<{ entries?: Array<{ storySlug: string; entry: SupplementEntry }> }>)
              : null,
            twRes.ok ? (twRes.json() as Promise<{ entries?: TwitterShortStory[] }>) : null,
          ]);
          if (active) {
            if (sData?.entries) setStories(sData.entries);
            if (supData?.entries) setSupplements(supData.entries);
            if (twData?.entries) setTwitterStories(twData.entries);
          }
        } else if (tab === "timeline") {
          const res = await apiFetch("/api/admin/timeline/meta");
          const d = res.ok
            ? ((await res.json()) as {
                eras?: TimelineEra[];
                ifRoutes?: TimelineIfRoute[];
                events?: TimelineEvent[];
              })
            : null;
          if (active && d) {
            setEras(d.eras || []);
            setIfRoutes(d.ifRoutes || []);
            setEvents(d.events || []);
          }
        } else if (tab === "constellations") {
          const res = await apiFetch("/api/admin/constellations");
          const d = res.ok
            ? ((await res.json()) as {
                stars?: StarRecord[];
                constellations?: ConstellationRecord[];
                characterStars?: CharacterStarRecord[];
              })
            : null;
          if (active && d) {
            setStars(d.stars || []);
            setConstellations(d.constellations || []);
            setCharStars(d.characterStars || []);
          }
        } else if (tab === "power-system") {
          const res = await apiFetch("/api/admin/power-system");
          const d = res.ok
            ? ((await res.json()) as {
                categories?: PowerSystemCategoryOverview[];
                entries?: PowerSystemEntry[];
              })
            : null;
          if (active && d) {
            setPsCategories(mergePowerSystemCategories(d.categories || []));
            setPsEntries(d.entries || []);
          }
        } else if (tab === "config") {
          const res = await apiFetch(`/api/admin/config/${configKey}`);
          const d = res.ok ? ((await res.json()) as { value?: unknown }) : null;
          if (active && d) {
            setConfigJson(JSON.stringify(d.value ?? {}, null, 2));
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadTab();
    return () => {
      active = false;
    };
  }, [tab, configKey, apiFetch]);

  const q = filter.trim().toLowerCase();

  const openFullQna = async (id: string) => {
    const res = await apiFetch(`/api/admin/qna/${encodeURIComponent(id)}`);
    if (!res.ok) {
      onStatus(`Failed to load Q&A #${id}`);
      return;
    }
    const entry = (await res.json()) as QnaEntry;
    openEditor({ type: "qna", entry });
  };

  const saveSeasonMeta = async () => {
    if (!selectedSeasonEdit || !selectedSeasonEdit.id.trim()) {
      onStatus("Season ID is required.");
      return;
    }
    onStatus(null);
    const res = await apiFetch(
      `/api/admin/anime-season/${encodeURIComponent(selectedSeasonEdit.id.trim())}`,
      { method: "PUT", body: JSON.stringify(selectedSeasonEdit) }
    );
    const data = (await res.json().catch(() => ({}))) as {
      entry?: AnimeCatalogEntry;
      error?: string;
    };
    if (!res.ok || !data.entry) {
      onStatus(data.error || "Failed to save anime season");
      return;
    }
    setSeasons((prev) =>
      prev.some((s) => s.id === data.entry!.id)
        ? prev.map((s) => (s.id === data.entry!.id ? data.entry! : s))
        : [...prev, data.entry!]
    );
    setSelectedSeasonEdit(null);
    onStatus(`Saved anime season "${data.entry.title}".`);
  };

  const saveNewEpisode = async () => {
    if (!creatingEpisode || !creatingEpisode.seasonId || !creatingEpisode.titleEn.trim()) {
      onStatus("Season and episode English title are required.");
      return;
    }
    onStatus(null);
    const epPayload: EpisodeCommentary = {
      id: `${creatingEpisode.seasonId}-ep${creatingEpisode.episodeNumber}`,
      seasonId: creatingEpisode.seasonId,
      episodeNumber: creatingEpisode.episodeNumber,
      title: { en: creatingEpisode.titleEn.trim() },
      airDate: creatingEpisode.airDate.trim(),
      comments: [],
    };
    const res = await apiFetch(
      `/api/admin/anime/${encodeURIComponent(creatingEpisode.seasonId)}`,
      { method: "POST", body: JSON.stringify(epPayload) }
    );
    const data = (await res.json().catch(() => ({}))) as {
      entry?: EpisodeCommentary;
      error?: string;
    };
    if (!res.ok || !data.entry) {
      onStatus(data.error || "Failed to create episode");
      return;
    }
    setEpisodes((prev) => [...prev, data.entry!]);
    setCreatingEpisode(null);
    onStatus(`Created ${data.entry.seasonId} Episode ${data.entry.episodeNumber}.`);
    openEditor({ type: "anime_comment", episode: data.entry });
  };

  const saveEra = async () => {
    if (!editingEra || !editingEra.id.trim()) {
      onStatus("Era ID and details are required.");
      return;
    }
    onStatus(null);
    const res = await apiFetch(`/api/admin/timeline-eras/${encodeURIComponent(editingEra.id.trim())}`, {
      method: "PUT",
      body: JSON.stringify(editingEra),
    });
    const data = (await res.json().catch(() => ({}))) as { entry?: TimelineEra; error?: string };
    if (!res.ok || !data.entry) {
      onStatus(data.error || "Failed to save era");
      return;
    }
    setEras((prev) =>
      prev.some((e) => e.id === data.entry!.id)
        ? prev.map((e) => (e.id === data.entry!.id ? data.entry! : e))
        : [...prev, data.entry!]
    );
    applyLocalOverlay({ type: "timeline_era", edit: { deleted: false, entry: data.entry } });
    setEditingEra(null);
    onStatus(`Saved timeline era "${data.entry.name}".`);
  };

  const saveIfRoute = async () => {
    if (!editingIfRoute || !editingIfRoute.slug.trim()) {
      onStatus("IF Route slug and details are required.");
      return;
    }
    onStatus(null);
    const normalizedIfRoute: TimelineIfRoute = {
      ...editingIfRoute,
      images: normalizeMediaImagesForSave(editingIfRoute.images || []),
      ...(editingIfRoute.events
        ? {
            events: editingIfRoute.events.map((ev) => ({
              ...ev,
              images: normalizeMediaImagesForSave(ev.images || []),
            })),
          }
        : {}),
    };
    const res = await apiFetch(`/api/admin/timeline-ifs/${encodeURIComponent(editingIfRoute.slug.trim())}`, {
      method: "PUT",
      body: JSON.stringify(normalizedIfRoute),
    });
    const data = (await res.json().catch(() => ({}))) as {
      entry?: TimelineIfRoute;
      error?: string;
    };
    if (!res.ok || !data.entry) {
      onStatus(data.error || "Failed to save IF route");
      return;
    }
    setIfRoutes((prev) =>
      prev.some((r) => r.slug === data.entry!.slug)
        ? prev.map((r) => (r.slug === data.entry!.slug ? data.entry! : r))
        : [...prev, data.entry!]
    );
    applyLocalOverlay({ type: "timeline_if", edit: { deleted: false, entry: data.entry } });
    setEditingIfRoute(null);
    onStatus(`Saved timeline IF route "${data.entry.name}".`);
  };

  const saveConstellation = async () => {
    if (!editingConstellation || !editingConstellation.id.trim()) {
      onStatus("Constellation ID is required.");
      return;
    }
    onStatus(null);
    const nextList = constellations.some((c) => c.id === editingConstellation.id)
      ? constellations.map((c) => (c.id === editingConstellation.id ? editingConstellation : c))
      : [...constellations, editingConstellation];
    const res = await apiFetch("/api/admin/constellations/constellations", {
      method: "PUT",
      body: JSON.stringify(nextList),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onStatus(data.error || "Failed to save constellation");
      return;
    }
    setConstellations(nextList);
    applyLocalOverlay({ type: "constellation", constellations: nextList });
    setEditingConstellation(null);
    onStatus(`Saved constellation "${editingConstellation.name}".`);
  };

  const saveConfigJson = async () => {
    setSavingConfig(true);
    onStatus(null);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(configJson);
      } catch {
        onStatus("Invalid JSON syntax.");
        return;
      }
      const res = await apiFetch(`/api/admin/config/${configKey}`, {
        method: "PUT",
        body: JSON.stringify(parsed),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        onStatus(data.error || "Schema validation failed");
        return;
      }
      onStatus(`Saved config "${configKey}" to D1.`);
    } finally {
      setSavingConfig(false);
    }
  };

  const TABS: Array<{ key: TabKey; label: string }> = [
    { key: "timeline", label: "Timeline" },
    { key: "characters", label: "Characters" },
    { key: "power-system", label: "Power System" },
    { key: "anime", label: "Anime & Comments" },
    { key: "stories", label: "Stories & Supplements" },
    { key: "constellations", label: "Constellations" },
    { key: "archive", label: "Q&As & Trivia" },
    { key: "config", label: "Guide & Configs" },
  ];

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text-main)]">Full Content Studio</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Create, search, and edit every D1 collection: timeline events, characters, anime comments, constellations, stories, Q&amp;As, and configs.
          </p>
        </div>
        {tab !== "config" && (
          <input
            className={inputVariants({ size: "sm", className: "sm:w-64" })}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter items..."
          />
        )}
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setFilter("");
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
              tab === t.key
                ? "bg-[var(--accent-solid)] text-white border-[var(--accent)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-main)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <p className="text-xs font-mono text-[var(--text-muted)] py-4">Loading D1 collection...</p>
      )}

      {/* Timeline Tab: ALL Events + Eras + IF Branches */}
      {!loading && tab === "timeline" && (
        <div className="space-y-6">
          {/* All Timeline Events */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Timeline Events ({events.length})
              </span>
              <Button variant="outline" size="xs" onClick={() => openEditor({ type: "timeline" })}>
                + New Timeline Event
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
              {events
                .filter(
                  (ev) =>
                    !q ||
                    ev.name.toLowerCase().includes(q) ||
                    ev.eraId.toLowerCase().includes(q) ||
                    ev.id.toLowerCase().includes(q) ||
                    ev.approxStartDate.toLowerCase().includes(q)
                )
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-main)] truncate">{ev.name}</p>
                      <p className="text-[11px] font-mono text-[var(--text-faint)] truncate">
                        {ev.eraId} · {ev.approxStartDate} · T{ev.importance}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openEditor({ type: "timeline", entry: ev })}
                    >
                      Edit
                    </Button>
                  </div>
                ))}
            </div>
          </div>

          {editingEra && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-[var(--accent)]">
                  {eras.some((e) => e.id === editingEra.id) ? `Editing Era: ${editingEra.id}` : "New Timeline Era"}
                </span>
                <Button variant="ghost" size="xs" onClick={() => setEditingEra(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingEra.id}
                  disabled={eras.some((e) => e.id === editingEra.id)}
                  onChange={(e) => setEditingEra({ ...editingEra, id: e.target.value })}
                  placeholder="ID (e.g. modern-era)"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingEra.name}
                  onChange={(e) => setEditingEra({ ...editingEra, name: e.target.value })}
                  placeholder="Name"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingEra.timeSpan}
                  onChange={(e) => setEditingEra({ ...editingEra, timeSpan: e.target.value })}
                  placeholder="Timespan"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingEra.headline}
                  onChange={(e) => setEditingEra({ ...editingEra, headline: e.target.value })}
                  placeholder="Headline"
                />
              </div>
              <textarea
                rows={3}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                value={editingEra.description}
                onChange={(e) => setEditingEra({ ...editingEra, description: e.target.value })}
                placeholder="Era overview..."
              />
              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={saveEra}>
                  Save Era
                </Button>
              </div>
            </div>
          )}

          {editingIfRoute && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-[var(--accent)]">
                  {ifRoutes.some((r) => r.slug === editingIfRoute.slug)
                    ? `Editing Timeline IF Route: ${editingIfRoute.slug}`
                    : "New Timeline IF Branch"}
                </span>
                <Button variant="ghost" size="xs" onClick={() => setEditingIfRoute(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingIfRoute.slug}
                  disabled={ifRoutes.some((r) => r.slug === editingIfRoute.slug)}
                  onChange={(e) => setEditingIfRoute({ ...editingIfRoute, slug: e.target.value })}
                  placeholder="Slug (e.g. if-pride)"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingIfRoute.name}
                  onChange={(e) => setEditingIfRoute({ ...editingIfRoute, name: e.target.value })}
                  placeholder="Route Name"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingIfRoute.divergesFromEventId}
                  onChange={(e) =>
                    setEditingIfRoute({ ...editingIfRoute, divergesFromEventId: e.target.value })
                  }
                  placeholder="Diverges From Event ID"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingIfRoute.headline}
                  onChange={(e) =>
                    setEditingIfRoute({ ...editingIfRoute, headline: e.target.value })
                  }
                  placeholder="Headline"
                />
              </div>
              <textarea
                rows={3}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                value={editingIfRoute.description}
                onChange={(e) =>
                  setEditingIfRoute({ ...editingIfRoute, description: e.target.value })
                }
                placeholder="Branch description..."
              />
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">
                  Legacy Banner URL (optional fallback)
                </label>
                <input
                  className={inputVariants({ size: "sm", className: "font-mono" })}
                  value={editingIfRoute.image || ""}
                  onChange={(e) =>
                    setEditingIfRoute({
                      ...editingIfRoute,
                      image: e.target.value.trim() ? e.target.value : undefined,
                    })
                  }
                  placeholder="/images/if-default.jpg"
                />
              </div>
              <MediaImageField
                label="IF Route Banner & Gallery Images"
                images={editingIfRoute.images || []}
                onChange={(next) => setEditingIfRoute({ ...editingIfRoute, images: next })}
                arcOptions={arcOptions}
                defaultRole="banner"
                defaultArc={editingIfRoute.slug || "general"}
              />
              {editingIfRoute.events && editingIfRoute.events.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    IF Branch Event Images ({editingIfRoute.events.length})
                  </span>
                  {editingIfRoute.events.map((ev, evIdx) => (
                    <MediaImageField
                      key={ev.id || evIdx}
                      label={`Event: ${ev.name || ev.id}`}
                      images={ev.images || []}
                      onChange={(next) =>
                        setEditingIfRoute({
                          ...editingIfRoute,
                          events: editingIfRoute.events?.map((item, i) =>
                            i === evIdx ? { ...item, images: next } : item
                          ),
                        })
                      }
                      arcOptions={arcOptions}
                      defaultRole="gallery"
                      defaultArc={editingIfRoute.slug || "general"}
                    />
                  ))}
                </div>
              )}
              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={saveIfRoute}>
                  Save IF Route
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Timeline Eras ({eras.length})
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    setEditingEra({
                      id: "",
                      name: "",
                      timeSpan: "",
                      headline: "",
                      description: "",
                      order: eras.length + 1,
                      themeColor: "#b45309",
                      accentColor: "#f59e0b",
                    })
                  }
                >
                  + New Era
                </Button>
              </div>
              {eras.map((era) => (
                <div
                  key={era.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{era.name}</p>
                    <p className="text-[11px] font-mono text-[var(--text-faint)]">{era.timeSpan}</p>
                  </div>
                  <Button variant="outline" size="xs" onClick={() => setEditingEra(era)}>
                    Edit
                  </Button>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Timeline IF Branches ({ifRoutes.length})
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    setEditingIfRoute({
                      slug: "",
                      name: "",
                      kanjiTitle: "",
                      divergesFromEventId: "",
                      divergencePoint: "",
                      direction: "up",
                      approxDate: "",
                      headline: "",
                      description: "",
                      image: "/images/if-default.jpg",
                      images: [],
                      href: "/ifs",
                    })
                  }
                >
                  + New IF Branch
                </Button>
              </div>
              {ifRoutes.map((r) => (
                <div
                  key={r.slug}
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{r.name}</p>
                    <p className="text-[11px] font-mono text-[var(--text-faint)]">
                      diverges at {r.divergesFromEventId}
                    </p>
                  </div>
                  <Button variant="outline" size="xs" onClick={() => setEditingIfRoute(r)}>
                    Edit
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Characters Tab */}
      {!loading && tab === "characters" && (() => {
        const mergedCharacters = mergeCharactersWithOverlay(characters, overlay.characters);
        return (
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-xs font-mono text-[var(--text-muted)]">
              {mergedCharacters.length} characters in D1
            </span>
            <Button variant="outline" size="xs" onClick={() => openEditor({ type: "character" })}>
              + New Character
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
            {mergedCharacters
              .filter(
                (c) =>
                  !q ||
                  c.name.toLowerCase().includes(q) ||
                  c.id.toLowerCase().includes(q) ||
                  c.arc.toLowerCase().includes(q)
              )
              .map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-[var(--text-main)] truncate">{c.name}</p>
                      {(c.relationships?.length ?? 0) > 0 && (
                        <Badge variant="mono" size="xs">
                          {c.relationships.length} rel{c.relationships.length !== 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-[var(--text-faint)] truncate">
                      {c.id} · {c.arc}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={`/relationships?focus=${encodeURIComponent(c.id)}`}
                      className="text-[11px] font-mono px-2 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
                    >
                      Graph
                    </Link>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openEditor({ type: "character", entry: c })}
                    >
                      Edit
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </div>
        );
      })()}

      {/* Anime Tab */}
      {!loading && tab === "anime" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-[var(--text-muted)]">
              {seasons.length} seasons · {episodes.length} episodes
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  setSelectedSeasonEdit({
                    id: "",
                    title: "",
                    type: "season",
                    order: seasons.length + 1,
                    arcs: [],
                    year: String(new Date().getFullYear()),
                    status: "announced",
                    synopsis: "",
                  })
                }
              >
                + New Season
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  setCreatingEpisode({
                    seasonId: seasons[0]?.id || "season-1",
                    episodeNumber: episodes.filter((e) => e.seasonId === (seasons[0]?.id || "season-1")).length + 1,
                    titleEn: "",
                    airDate: "",
                  })
                }
              >
                + New Episode
              </Button>
            </div>
          </div>

          {selectedSeasonEdit && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-[var(--accent)]">
                  {seasons.some((s) => s.id === selectedSeasonEdit.id)
                    ? `Editing Season: ${selectedSeasonEdit.id}`
                    : "New Anime Season"}
                </span>
                <Button variant="ghost" size="xs" onClick={() => setSelectedSeasonEdit(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={selectedSeasonEdit.id}
                  disabled={seasons.some((s) => s.id === selectedSeasonEdit.id)}
                  onChange={(e) =>
                    setSelectedSeasonEdit({ ...selectedSeasonEdit, id: e.target.value })
                  }
                  placeholder="ID (e.g. season-4)"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={selectedSeasonEdit.title}
                  onChange={(e) =>
                    setSelectedSeasonEdit({ ...selectedSeasonEdit, title: e.target.value })
                  }
                  placeholder="Title"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={selectedSeasonEdit.year}
                  onChange={(e) =>
                    setSelectedSeasonEdit({ ...selectedSeasonEdit, year: e.target.value })
                  }
                  placeholder="Year"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={selectedSeasonEdit.studio || ""}
                  onChange={(e) =>
                    setSelectedSeasonEdit({ ...selectedSeasonEdit, studio: e.target.value })
                  }
                  placeholder="Studio"
                />
              </div>
              <textarea
                rows={3}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                value={selectedSeasonEdit.synopsis}
                onChange={(e) =>
                  setSelectedSeasonEdit({ ...selectedSeasonEdit, synopsis: e.target.value })
                }
                placeholder="Season synopsis..."
              />
              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={saveSeasonMeta}>
                  Save Season
                </Button>
              </div>
            </div>
          )}

          {creatingEpisode && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-[var(--accent)]">
                  New Anime Episode
                </span>
                <Button variant="ghost" size="xs" onClick={() => setCreatingEpisode(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={creatingEpisode.seasonId}
                  onChange={(e) =>
                    setCreatingEpisode({ ...creatingEpisode, seasonId: e.target.value })
                  }
                  placeholder="Season ID (e.g. season-3)"
                />
                <input
                  type="number"
                  className={inputVariants({ size: "sm" })}
                  value={creatingEpisode.episodeNumber}
                  onChange={(e) =>
                    setCreatingEpisode({
                      ...creatingEpisode,
                      episodeNumber: parseInt(e.target.value || "1", 10),
                    })
                  }
                  placeholder="Episode #"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={creatingEpisode.titleEn}
                  onChange={(e) =>
                    setCreatingEpisode({ ...creatingEpisode, titleEn: e.target.value })
                  }
                  placeholder="English Episode Title"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={creatingEpisode.airDate}
                  onChange={(e) =>
                    setCreatingEpisode({ ...creatingEpisode, airDate: e.target.value })
                  }
                  placeholder="Air Date (YYYY-MM-DD)"
                />
              </div>
              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={saveNewEpisode}>
                  Create Episode
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {seasons.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--text-main)] truncate">{s.title}</p>
                  <p className="text-[11px] font-mono text-[var(--text-faint)]">
                    {s.id} · {s.year} · {s.status}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button variant="outline" size="xs" onClick={() => setSelectedSeasonEdit(s)}>
                    Meta
                  </Button>
                  <Link
                    href={`/anime/${s.id}`}
                    className="text-[11px] font-mono text-[var(--accent)] px-2 py-1 hover:underline"
                  >
                    Open →
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <span className="text-xs font-mono font-semibold text-[var(--text-muted)] block">
              Episodes ({episodes.length}) — click + Note or open episode to edit live-tweets
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto ui-scrollbar pr-1">
              {episodes
                .filter(
                  (ep) =>
                    !q ||
                    ep.seasonId.toLowerCase().includes(q) ||
                    ep.title.en.toLowerCase().includes(q) ||
                    String(ep.episodeNumber).includes(q)
                )
                .map((ep) => (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-main)] truncate">
                        {ep.seasonId} · Ep {ep.episodeNumber}
                      </p>
                      <p className="text-[11px] text-[var(--text-faint)] truncate">
                        {ep.title.en} ({ep.comments.length} comments)
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditor({ type: "anime_comment", episode: ep })}
                      >
                        + Note
                      </Button>
                      <Link
                        href={`/anime/${ep.seasonId}/${ep.episodeNumber}`}
                        className="text-[11px] font-mono text-[var(--accent)] px-1.5 hover:underline"
                      >
                        ↗
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Stories, Supplements & Twitter Short Stories Tab */}
      {!loading && tab === "stories" && (
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                IF Routes &amp; Side Stories ({stories.length})
              </span>
              <Button variant="outline" size="xs" onClick={() => openEditor({ type: "story" })}>
                + New Story
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {stories
                .filter((s) => !q || s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q))
                .map((s) => (
                  <div
                    key={s.slug}
                    className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-main)] truncate">{s.name}</p>
                      <p className="text-[11px] font-mono text-[var(--text-faint)]">{s.slug}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditor({ type: "story", entry: s })}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => openEditor({ type: "supplement", storySlug: s.slug })}
                      >
                        + Sup
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Supplements ({supplements.length})
              </span>
              <div className="space-y-1.5 max-h-60 overflow-y-auto ui-scrollbar pr-1">
                {supplements
                  .filter(
                    (s) =>
                      !q ||
                      s.storySlug.toLowerCase().includes(q) ||
                      s.entry.title.toLowerCase().includes(q)
                  )
                  .map((s) => (
                    <div
                      key={`${s.storySlug}-${s.entry.id}`}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{s.entry.title}</p>
                        <p className="text-[11px] font-mono text-[var(--text-faint)]">
                          {s.storySlug} · {s.entry.id}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          openEditor({ type: "supplement", storySlug: s.storySlug, entry: s.entry })
                        }
                      >
                        Edit
                      </Button>
                    </div>
                  ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Twitter Short Stories ({twitterStories.length})
                </span>
                <Button variant="outline" size="xs" onClick={() => openEditor({ type: "twitter_story" })}>
                  + New TSS
                </Button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto ui-scrollbar pr-1">
                {twitterStories
                  .filter(
                    (s) =>
                      !q ||
                      (s.title || "").toLowerCase().includes(q) ||
                      s.id.toLowerCase().includes(q)
                  )
                  .map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{s.title || s.id}</p>
                        <p className="text-[11px] font-mono text-[var(--text-faint)]">
                          {s.id} · {s.date}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditor({ type: "twitter_story", entry: s })}
                      >
                        Edit
                      </Button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Constellations Tab */}
      {!loading && tab === "constellations" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-[var(--text-muted)]">
              {constellations.length} constellations · {stars.length} stars · {charStars.length} lore links
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  openEditor({
                    type: "constellation_star",
                    defaultConstellationId: constellations[0]?.id || "ori",
                  })
                }
              >
                + New Star
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  setEditingConstellation({
                    id: "",
                    name: "",
                    englishName: "",
                    family: "Zodiac",
                    lines: [],
                  })
                }
              >
                + New Constellation
              </Button>
            </div>
          </div>

          {editingConstellation && (
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-[var(--accent)]">
                  {constellations.some((c) => c.id === editingConstellation.id)
                    ? `Editing Constellation: ${editingConstellation.id}`
                    : "New Constellation"}
                </span>
                <Button variant="ghost" size="xs" onClick={() => setEditingConstellation(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingConstellation.id}
                  disabled={constellations.some((c) => c.id === editingConstellation.id)}
                  onChange={(e) =>
                    setEditingConstellation({ ...editingConstellation, id: e.target.value })
                  }
                  placeholder="ID (e.g. ori)"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingConstellation.name}
                  onChange={(e) =>
                    setEditingConstellation({ ...editingConstellation, name: e.target.value })
                  }
                  placeholder="Latin Name (e.g. Orion)"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingConstellation.englishName}
                  onChange={(e) =>
                    setEditingConstellation({
                      ...editingConstellation,
                      englishName: e.target.value,
                    })
                  }
                  placeholder="English Name"
                />
                <input
                  className={inputVariants({ size: "sm" })}
                  value={editingConstellation.family}
                  onChange={(e) =>
                    setEditingConstellation({ ...editingConstellation, family: e.target.value })
                  }
                  placeholder="Family"
                />
              </div>
              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={saveConstellation}>
                  Save Constellation
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {constellations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setEditingConstellation(c)}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] text-xs font-mono cursor-pointer"
              >
                {c.name} ({c.id}) · Edit
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
            {stars
              .filter((s) => {
                const cs = charStars.find((c) => c.starId === s.id);
                return (
                  !q ||
                  s.name.toLowerCase().includes(q) ||
                  s.constellationId.toLowerCase().includes(q) ||
                  (cs?.characterName || "").toLowerCase().includes(q)
                );
              })
              .map((s) => {
                const cs = charStars.find((c) => c.starId === s.id) || null;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {s.name} {cs ? `· ${cs.characterName}` : ""}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--text-faint)]">
                        {s.constellationId} · {s.bayer}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        openEditor({ type: "constellation_star", star: s, characterStar: cs })
                      }
                    >
                      Edit
                    </Button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Q&As & Trivia Tab */}
      {!loading && tab === "archive" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Q&amp;As ({qnaSummaries.length})
              </span>
              <Button variant="outline" size="xs" onClick={() => openEditor({ type: "qna" })}>
                + New Q&amp;A
              </Button>
            </div>
            <div className="space-y-1.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
              {qnaSummaries
                .filter(
                  (item) =>
                    !q ||
                    item.question.toLowerCase().includes(q) ||
                    item.id.toLowerCase().includes(q) ||
                    item.arc.toLowerCase().includes(q)
                )
                .slice(0, 100)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{item.question}</p>
                      <p className="text-[11px] font-mono text-[var(--text-faint)]">
                        #{item.id} · {item.arc}
                      </p>
                    </div>
                    <Button variant="outline" size="xs" onClick={() => openFullQna(item.id)}>
                      Edit
                    </Button>
                  </div>
                ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Trivia ({triviaList.length})
              </span>
              <Button variant="outline" size="xs" onClick={() => openEditor({ type: "trivia" })}>
                + New Trivia
              </Button>
            </div>
            <div className="space-y-1.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
              {triviaList
                .filter(
                  (item) =>
                    !q ||
                    (item.title || "").toLowerCase().includes(q) ||
                    item.text.toLowerCase().includes(q) ||
                    item.id.toLowerCase().includes(q)
                )
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{item.title || item.text}</p>
                      <p className="text-[11px] font-mono text-[var(--text-faint)]">
                        {item.id} · {item.arc}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openEditor({ type: "trivia", entry: item })}
                    >
                      Edit
                    </Button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Power System Tab */}
      {!loading && tab === "power-system" && (() => {
        const mergedCats = mergePowerSystemCategories(psCategories, overlay.powerSystemCategories);
        const mergedEntries = mergePowerSystemEntries(psEntries, overlay.powerSystemEntries);
        const filteredEntries = mergedEntries.filter((e) => {
          if (psFilterCat !== "all" && e.category !== psFilterCat) return false;
          if (!q) return true;
          return (
            e.name.toLowerCase().includes(q) ||
            e.id.toLowerCase().includes(q) ||
            e.summary.toLowerCase().includes(q)
          );
        });

        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <Badge
                  variant={psFilterCat === "all" ? "accent" : "neutral"}
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setPsFilterCat("all")}
                >
                  All ({mergedEntries.length})
                </Badge>
                {POWER_SYSTEM_CATEGORIES.map((c) => (
                  <Badge
                    key={c.slug}
                    variant={psFilterCat === c.slug ? "accent" : "neutral"}
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => setPsFilterCat(c.slug)}
                  >
                    {c.shortLabel}
                  </Badge>
                ))}
              </div>
              <Button
                variant="primary"
                size="xs"
                onClick={() =>
                  openEditor({
                    type: "power_system_entry",
                    defaultCategory: psFilterCat === "all" ? undefined : psFilterCat,
                  })
                }
              >
                + New Entry
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Category Overviews ({mergedCats.length})
                </span>
                <div className="space-y-1.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
                  {mergedCats.map((cat) => (
                    <div
                      key={cat.slug}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{cat.name}</p>
                        <p className="text-[11px] font-mono text-[var(--text-faint)]">
                          {cat.slug} · {cat.overviewSections.length} sections
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditor({ type: "power_system_category", category: cat })}
                      >
                        Edit Overview
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Entries ({filteredEntries.length})
                </span>
                <div className="space-y-1.5 max-h-96 overflow-y-auto ui-scrollbar pr-1">
                  {filteredEntries.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] p-4 border border-dashed border-[var(--border-subtle)] rounded-lg text-center">
                      No entries match the current filter.
                    </p>
                  ) : (
                    filteredEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{entry.name}</p>
                          <p className="text-[11px] font-mono text-[var(--text-faint)]">
                            {POWER_SYSTEM_CATEGORY_MAP[entry.category]?.shortLabel} · {entry.arc} ·{" "}
                            {entry.holders.length} holder{entry.holders.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => openEditor({ type: "power_system_entry", entry })}
                        >
                          Edit
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reading Guide & Config KV Tab */}
      {!loading && tab === "config" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["reading_guide", "contributors", "arcs", "characters", "topics"] as const)
                .filter((k) => k !== "contributors" || admin?.role === "owner")
                .map((k) => (
                  <Badge
                    key={k}
                    variant={configKey === k ? "accent" : "neutral"}
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => setConfigKey(k)}
                  >
                    {k}
                  </Badge>
                ))}
            </div>
            {configKey !== "contributors" && (
              <Button variant="primary" size="xs" onClick={saveConfigJson} disabled={savingConfig}>
                {savingConfig ? "Saving..." : `Save ${configKey} to D1`}
              </Button>
            )}
          </div>
          {configKey === "contributors" ? (
            <ContributorsManager
              onSaved={(list) => onStatus(`Saved ${list.length} contributors to D1.`)}
            />
          ) : (
            <textarea
              rows={14}
              value={configJson}
              onChange={(e) => setConfigJson(e.target.value)}
              spellCheck={false}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs font-mono leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            />
          )}
        </div>
      )}
    </Card>
  );
}
