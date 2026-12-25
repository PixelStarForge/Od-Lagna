"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ArcConfig,
  AuthorComment,
  CharacterDetail,
  Contributor,
  EpisodeCommentary,
  IfRouteConfig,
  QnaEntry,
  SupplementEntry,
  TimelineEra,
  TimelineEvent,
  TimelineIfRoute,
  TriviaEntry,
  TwitterShortStory,
} from "./schema";
import type {
  CharacterStarRecord,
  ConstellationRecord,
  StarRecord,
} from "./constellation-schema";
import type {
  PowerSystemCategoryOverview,
  PowerSystemCategorySlug,
  PowerSystemEntry,
} from "./power-system-schema";
import { CANON_ARCS, IF_ROUTES } from "./arc-utils";
import { isApp } from "./is-app";
import {
  fetchRecentEdits,
  type OverlayEdit,
  type RecentEditsPayload,
} from "./shard-client";

const SESSION_KEY = "od-lagna-admin-token";
const EXPLICIT_API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

function usesBearerFallback(): boolean {
  if (EXPLICIT_API_BASE) return true;
  if (typeof window === "undefined") return false;
  return (
    isApp() ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
  );
}

function resolveApiBase(): string {
  if (EXPLICIT_API_BASE) return EXPLICIT_API_BASE;
  if (typeof window === "undefined") return "";
  if (isApp()) return "https://od-lagna.pages.dev";
  if (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
  ) {
    return "http://127.0.0.1:8787";
  }
  return "";
}

export interface AdminProfile {
  id: string;
  username: string;
  displayName: string;
  role: "owner" | "editor";
}

export interface AdminConfigs {
  arcs: ArcConfig[];
  ifRoutes: IfRouteConfig[];
  characters: string[];
  topics: string[];
}

export type EditorTarget =
  | { type: "qna"; entry?: QnaEntry }
  | { type: "trivia"; entry?: TriviaEntry }
  | { type: "timeline"; entry?: TimelineEvent }
  | { type: "character"; entry?: CharacterDetail }
  | { type: "anime_comment"; episode: EpisodeCommentary; comment?: AuthorComment }
  | { type: "twitter_story"; entry?: TwitterShortStory }
  | { type: "supplement"; storySlug: string; entry?: SupplementEntry }
  | { type: "story"; entry?: IfRouteConfig }
  | {
      type: "constellation_star";
      star?: StarRecord;
      characterStar?: CharacterStarRecord | null;
      defaultConstellationId?: string;
    }
  | {
      type: "power_system_entry";
      entry?: PowerSystemEntry;
      defaultCategory?: PowerSystemCategorySlug;
    }
  | {
      type: "power_system_category";
      category: PowerSystemCategoryOverview;
    };

export type OverlayUpdate =
  | { type: "qna"; edit: OverlayEdit<QnaEntry> }
  | { type: "trivia"; edit: OverlayEdit<TriviaEntry> }
  | { type: "timeline"; edit: OverlayEdit<TimelineEvent> }
  | { type: "character"; edit: OverlayEdit<CharacterDetail> }
  | { type: "anime_episode"; edit: OverlayEdit<EpisodeCommentary> }
  | { type: "twitter_story"; edit: OverlayEdit<TwitterShortStory> }
  | { type: "supplement"; storySlug: string; edit: OverlayEdit<SupplementEntry> }
  | { type: "story"; edit: OverlayEdit<IfRouteConfig> }
  | { type: "timeline_era"; edit: OverlayEdit<TimelineEra> }
  | { type: "timeline_if"; edit: OverlayEdit<TimelineIfRoute> }
  | { type: "contributors"; entries: Contributor[] }
  | {
      type: "constellation";
      stars?: StarRecord[];
      constellations?: ConstellationRecord[];
      characterStars?: CharacterStarRecord[];
    }
  | { type: "power_system_entry"; edit: OverlayEdit<PowerSystemEntry> }
  | { type: "power_system_category"; category: PowerSystemCategoryOverview };

export function getEditorTargetKey(target: EditorTarget): string {
  switch (target.type) {
    case "anime_comment":
      return `anime-${target.episode.seasonId}-${target.episode.episodeNumber}-${target.comment?.id ?? "new"}`;
    case "supplement":
      return `supplement-${target.storySlug}-${target.entry?.id ?? "new"}`;
    case "story":
      return `story-${target.entry?.slug ?? "new"}`;
    case "constellation_star":
      return `star-${target.star?.id ?? "new"}`;
    case "power_system_entry":
      return `ps-entry-${target.entry?.id ?? target.defaultCategory ?? "new"}`;
    case "power_system_category":
      return `ps-cat-${target.category.slug}`;
    default:
      return `${target.type}-${target.entry?.id ?? "new"}`;
  }
}

export interface MediaOverlayChange {
  addPending?: string[];
  addRemoved?: string[];
  removePending?: string[];
}

interface AdminContextValue {
  admin: AdminProfile | null;
  token: string | null;
  mounted: boolean;
  apiBase: string;
  configs: AdminConfigs;
  isLoginOpen: boolean;
  editingTarget: EditorTarget | null;
  overlay: RecentEditsPayload;
  openLogin: () => void;
  closeLogin: () => void;
  openEditor: (target: EditorTarget) => void;
  closeEditor: () => void;
  login: (
    username: string,
    password: string,
    turnstileToken?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
  applyLocalOverlay: (
    typeOrUpdate: "qna" | "trivia" | "timeline" | OverlayUpdate,
    edit?: OverlayEdit<QnaEntry | TriviaEntry | TimelineEvent>
  ) => void;
  updateMediaOverlay: (change: MediaOverlayChange) => void;
}

const DEFAULT_CONFIGS: AdminConfigs = {
  arcs: CANON_ARCS,
  ifRoutes: IF_ROUTES,
  characters: [],
  topics: [],
};

const EMPTY_OVERLAY: RecentEditsPayload = {
  since: "",
  qnas: [],
  trivia: [],
  timelineEvents: [],
  animeEpisodes: [],
  characters: [],
  twitterStories: [],
  supplements: [],
  stories: [],
  timelineEras: [],
  timelineIfRoutes: [],
  constellationData: {},
  powerSystemCategories: [],
  powerSystemEntries: [],
  pendingMediaIds: [],
  removedMediaIds: [],
};

const emptySubscribe = () => () => {};

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [configs, setConfigs] = useState<AdminConfigs>(DEFAULT_CONFIGS);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<EditorTarget | null>(null);
  const [overlay, setOverlay] = useState<RecentEditsPayload>(EMPTY_OVERLAY);

  const apiBase = mounted ? resolveApiBase() : EXPLICIT_API_BASE;

  const apiFetch = useCallback(
    async (path: string, init?: RequestInit): Promise<Response> => {
      const base = resolveApiBase();
      const headers = new Headers(init?.headers);
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      return fetch(`${base}${path}`, {
        ...init,
        headers,
        credentials: "include",
      });
    },
    [token]
  );

  // Hydrate existing admin session, configs, and recent D1 edits overlay
  useEffect(() => {
    let active = true;
    const base = resolveApiBase();

    fetchRecentEdits(base).then((data) => {
      if (active && data) setOverlay(data);
    });

    fetch(`${base}/api/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<AdminConfigs> | null) => {
        if (!active || !data) return;
        setConfigs({
          arcs: data.arcs?.length ? data.arcs : CANON_ARCS,
          ifRoutes: data.ifRoutes?.length ? data.ifRoutes : IF_ROUTES,
          characters: data.characters || [],
          topics: data.topics || [],
        });
      })
      .catch(() => {});

    const bearerMode = usesBearerFallback();
    try {
      const savedToken = bearerMode ? sessionStorage.getItem(SESSION_KEY) : null;
      if (!bearerMode) {
        sessionStorage.removeItem(SESSION_KEY);
      }
      if (!bearerMode || savedToken) {
        fetch(`${base}/api/admin/me`, {
          headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : undefined,
          credentials: "include",
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { admin?: AdminProfile } | null) => {
            if (!active) return;
            if (data?.admin) {
              if (bearerMode && savedToken) setToken(savedToken);
              setAdmin(data.admin);
            } else if (savedToken) {
              sessionStorage.removeItem(SESSION_KEY);
            }
          })
          .catch(() => {});
      }
    } catch {
      // sessionStorage unavailable
    }

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (username: string, password: string, turnstileToken?: string) => {
      const base = resolveApiBase();
      try {
        const res = await fetch(`${base}/api/admin/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ username, password, turnstileToken }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          admin?: AdminProfile;
          token?: string;
          error?: string;
        };
        if (!res.ok || !data.admin) {
          return { ok: false, error: data.error || "Sign in failed" };
        }
        const bearerMode = usesBearerFallback();
        try {
          if (bearerMode && data.token) {
            sessionStorage.setItem(SESSION_KEY, data.token);
          } else {
            sessionStorage.removeItem(SESSION_KEY);
          }
        } catch {
          // ignore storage quota errors
        }
        setToken(bearerMode && data.token ? data.token : null);
        setAdmin(data.admin);
        setIsLoginOpen(false);
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error — unable to reach admin API" };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/admin/logout", { method: "POST" });
    } catch {
      // ignore network failure on logout
    } finally {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {}
      setToken(null);
      setAdmin(null);
      setEditingTarget(null);
    }
  }, [apiFetch]);

  const applyLocalOverlay = useCallback(
    (
      typeOrUpdate: "qna" | "trivia" | "timeline" | OverlayUpdate,
      legacyEdit?: OverlayEdit<QnaEntry | TriviaEntry | TimelineEvent>
    ) => {
      const update: OverlayUpdate =
        typeof typeOrUpdate === "string"
          ? ({ type: typeOrUpdate, edit: legacyEdit! } as OverlayUpdate)
          : typeOrUpdate;

      setOverlay((prev) => {
        switch (update.type) {
          case "qna": {
            const rest = prev.qnas.filter((x) => x.entry.id !== update.edit.entry.id);
            return { ...prev, qnas: [update.edit, ...rest] };
          }
          case "trivia": {
            const rest = prev.trivia.filter((x) => x.entry.id !== update.edit.entry.id);
            return { ...prev, trivia: [update.edit, ...rest] };
          }
          case "timeline": {
            const rest = prev.timelineEvents.filter((x) => x.id !== update.edit.entry.id);
            return { ...prev, timelineEvents: [{ id: update.edit.entry.id, ...update.edit }, ...rest] };
          }
          case "character": {
            const rest = (prev.characters || []).filter((x) => x.id !== update.edit.entry.id);
            return { ...prev, characters: [{ id: update.edit.entry.id, ...update.edit }, ...rest] };
          }
          case "anime_episode": {
            const rest = (prev.animeEpisodes || []).filter((x) => x.id !== update.edit.entry.id);
            return {
              ...prev,
              animeEpisodes: [
                { id: update.edit.entry.id, seasonId: update.edit.entry.seasonId, ...update.edit },
                ...rest,
              ],
            };
          }
          case "twitter_story": {
            const rest = (prev.twitterStories || []).filter((x) => x.id !== update.edit.entry.id);
            return { ...prev, twitterStories: [{ id: update.edit.entry.id, ...update.edit }, ...rest] };
          }
          case "supplement": {
            const rest = (prev.supplements || []).filter(
              (x) => !(x.storySlug === update.storySlug && x.id === update.edit.entry.id)
            );
            return {
              ...prev,
              supplements: [
                { id: update.edit.entry.id, storySlug: update.storySlug, ...update.edit },
                ...rest,
              ],
            };
          }
          case "story": {
            const rest = (prev.stories || []).filter((x) => x.slug !== update.edit.entry.slug);
            return { ...prev, stories: [{ slug: update.edit.entry.slug, ...update.edit }, ...rest] };
          }
          case "timeline_era": {
            const rest = (prev.timelineEras || []).filter((x) => x.id !== update.edit.entry.id);
            return { ...prev, timelineEras: [{ id: update.edit.entry.id, ...update.edit }, ...rest] };
          }
          case "timeline_if": {
            const rest = (prev.timelineIfRoutes || []).filter((x) => x.slug !== update.edit.entry.slug);
            return {
              ...prev,
              timelineIfRoutes: [{ slug: update.edit.entry.slug, ...update.edit }, ...rest],
            };
          }
          case "contributors": {
            return {
              ...prev,
              contributors: update.entries,
            };
          }
          case "constellation": {
            return {
              ...prev,
              constellationData: {
                ...prev.constellationData,
                ...(update.stars ? { stars: update.stars } : {}),
                ...(update.constellations ? { constellations: update.constellations } : {}),
                ...(update.characterStars ? { characterStars: update.characterStars } : {}),
              },
            };
          }
          case "power_system_entry": {
            const rest = (prev.powerSystemEntries || []).filter((x) => x.id !== update.edit.entry.id);
            return {
              ...prev,
              powerSystemEntries: [{ id: update.edit.entry.id, ...update.edit }, ...rest],
            };
          }
          case "power_system_category": {
            const rest = (prev.powerSystemCategories || []).filter((c) => c.slug !== update.category.slug);
            return {
              ...prev,
              powerSystemCategories: [update.category, ...rest],
            };
          }
        }
      });
    },
    []
  );

  const updateMediaOverlay = useCallback((change: MediaOverlayChange) => {
    setOverlay((prev) => {
      const pending = new Set(prev.pendingMediaIds || []);
      const removed = new Set(prev.removedMediaIds || []);

      if (change.removePending) {
        for (const id of change.removePending) pending.delete(id);
      }
      if (change.addRemoved) {
        for (const id of change.addRemoved) {
          removed.add(id);
          pending.delete(id);
        }
      }
      if (change.addPending) {
        for (const id of change.addPending) {
          if (!removed.has(id)) pending.add(id);
        }
      }

      return {
        ...prev,
        pendingMediaIds: Array.from(pending),
        removedMediaIds: Array.from(removed),
      };
    });
  }, []);

  const value = useMemo<AdminContextValue>(
    () => ({
      admin,
      token,
      mounted,
      apiBase,
      configs,
      isLoginOpen,
      editingTarget,
      overlay,
      openLogin: () => setIsLoginOpen(true),
      closeLogin: () => setIsLoginOpen(false),
      openEditor: (target) => setEditingTarget(target),
      closeEditor: () => setEditingTarget(null),
      login,
      logout,
      apiFetch,
      applyLocalOverlay,
      updateMediaOverlay,
    }),
    [
      admin,
      token,
      mounted,
      apiBase,
      configs,
      isLoginOpen,
      editingTarget,
      overlay,
      login,
      logout,
      apiFetch,
      applyLocalOverlay,
      updateMediaOverlay,
    ]
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    return {
      admin: null,
      token: null,
      mounted: false,
      apiBase: "",
      configs: DEFAULT_CONFIGS,
      isLoginOpen: false,
      editingTarget: null,
      overlay: EMPTY_OVERLAY,
      openLogin: () => {},
      closeLogin: () => {},
      openEditor: () => {},
      closeEditor: () => {},
      login: async () => ({ ok: false, error: "AdminProvider missing" }),
      logout: async () => {},
      apiFetch: async () => new Response(null, { status: 500 }),
      applyLocalOverlay: () => {},
      updateMediaOverlay: () => {},
    };
  }
  return ctx;
}
