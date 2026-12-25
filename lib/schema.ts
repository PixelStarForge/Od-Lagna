import { z } from "zod";

/**
 * Zod is used here strictly as a build-time and development validation tool
 * to enforce schema integrity on static Q&A JSON files in content/qna/.
 * It prevents malformed data from ever entering the static build.
 */
export const qnaSourceSchema = z.object({
  type: z.enum(["url", "text"], {
    message: "Source type must be either 'url' or 'text'",
  }),
  value: z.string().optional(),
});

export const qnaEntrySchema = z
  .object({
    id: z.string().min(1, "ID is required"),
    question: z.string().min(1, "Question is required"),
    answer: z.string().min(1, "Answer is required"),
    characters: z.array(z.string()).default([]),
    topics: z.array(z.string()).default([]),
    // arc is validated dynamically against arcs.json, stories.json, and "general" in validator
    arc: z.string().min(1, "Arc is required"),
    source: z.union([qnaSourceSchema, z.array(qnaSourceSchema)]).optional(),
    sources: z.array(qnaSourceSchema).optional(),
    verified: z.boolean(),
    dateTime: z.string().optional(),
    date: z.string().optional(),
  })
  .refine(
    (data) =>
      data.source !== undefined ||
      (Array.isArray(data.sources) && data.sources.length > 0),
    {
      message: "Either 'source' or 'sources' is required",
      path: ["source"],
    }
  );

export type QnaEntry = z.infer<typeof qnaEntrySchema>;
export type QnaSource = z.infer<typeof qnaSourceSchema>;

/**
 * Returns a normalized array of sources from a QnaEntry,
 * supporting single object 'source', array 'source', or array 'sources'.
 */
export function getEntrySources(
  entry:
    | Pick<QnaEntry, "source" | "sources">
    | Pick<TriviaEntry, "source" | "sources">
    | { url?: string; urls?: string[]; source?: QnaSource | QnaSource[]; sources?: QnaSource[] }
): QnaSource[] {
  if ("urls" in entry && Array.isArray(entry.urls) && entry.urls.length > 0) {
    return entry.urls.map((u) => ({ type: "url", value: u }));
  }
  if ("url" in entry && typeof entry.url === "string" && entry.url.length > 0) {
    return [{ type: "url", value: entry.url }];
  }
  if (Array.isArray(entry.sources) && entry.sources.length > 0) {
    return entry.sources;
  }
  if (Array.isArray(entry.source)) {
    return entry.source;
  }
  if (entry.source) {
    return [entry.source];
  }
  return [];
}

export interface ArcConfig {
  slug: string;
  order: number;
  name: string;
}

export interface IfRouteConfig {
  slug: string;
  name: string;
  divergesFrom?: string | null;
  timeline?: string | null;
  type?: "if" | "side-story";
  description?: string;
  datePublished?: string;
}

export interface SupplementEntry {
  id: string;
  title: string;
  content: string;
  source: { type: "url" | "text"; value?: string };
  date?: string;
}

export interface StoryDetail extends IfRouteConfig {
  supplements: SupplementEntry[];
}

export const contributorLinkSchema = z.object({
  platform: z.string().min(1, "Platform is required"),
  handle: z.string().optional(),
  url: z.string().url("Must be a valid URL").or(z.literal("")).optional(),
});

export type ContributorLink = z.infer<typeof contributorLinkSchema>;

export const contributorSchema = z
  .object({
    username: z.string().min(1, "Username is required"),
    platform: z.string().min(1, "Platform is required").optional(),
    url: z.string().optional(),
    links: z.array(contributorLinkSchema).optional(),
    description: z.string().min(1, "Description is required"),
    contribution: z.string().optional(),
    avatar: z.string().optional(),
  })
  .refine(
    (data) =>
      (typeof data.platform === "string" && data.platform.trim().length > 0) ||
      (Array.isArray(data.links) && data.links.length > 0),
    {
      message: "Either 'platform' or at least one social link is required",
      path: ["platform"],
    }
  );

export type Contributor = z.infer<typeof contributorSchema>;

/** Returns normalized multi-platform links, falling back cleanly to legacy platform/url fields. */
export function getContributorLinks(contributor: Contributor): ContributorLink[] {
  if (Array.isArray(contributor.links) && contributor.links.length > 0) {
    return contributor.links;
  }
  if (contributor.platform || contributor.url) {
    return [
      {
        platform: contributor.platform || "Reddit",
        ...(contributor.url ? { url: contributor.url } : {}),
      },
    ];
  }
  return [];
}

export const triviaEntrySchema = z
  .object({
    id: z.string().regex(/^TR-\d{4,}$/, "ID must follow TR-XXXX format (e.g. TR-0001)"),
    title: z.string().optional(),
    text: z.string().min(1, "Trivia/Comment text is required"),
    arc: z.string().min(1, "Arc is required"),
    characters: z.array(z.string()).default([]),
    topics: z.array(z.string()).default([]),
    source: z.union([qnaSourceSchema, z.array(qnaSourceSchema)]).optional(),
    sources: z.array(qnaSourceSchema).optional(),
    verified: z.boolean(),
    dateTime: z.string().optional(),
    date: z.string().optional(),
  })
  .refine(
    (data) =>
      data.source !== undefined ||
      (Array.isArray(data.sources) && data.sources.length > 0),
    {
      message: "Either 'source' or 'sources' is required",
      path: ["source"],
    }
  );

export type TriviaEntry = z.infer<typeof triviaEntrySchema>;

export type ArchiveEntry =
  | ({ entryType: "qna" } & QnaEntry)
  | ({ entryType: "trivia" } & TriviaEntry);

export const MEDIA_ROLES = [
  "portrait",
  "banner",
  "gallery",
  "diagram",
  "icon",
] as const;

export const mediaRoleSchema = z.enum(MEDIA_ROLES);
export type MediaRole = z.infer<typeof mediaRoleSchema>;

export const MEDIA_SOURCE_TYPES = [
  "official-ln",
  "official-anime",
  "official-game",
  "official-other",
  "fanart",
  "edit",
  "other",
] as const;

export const mediaSourceTypeSchema = z.enum(MEDIA_SOURCE_TYPES);
export type MediaSourceType = z.infer<typeof mediaSourceTypeSchema>;

export const httpUrlSchema = z.string().url("Must be a valid URL").refine(
  (val) => {
    try {
      const protocol = new URL(val).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  },
  { message: "URL must use http:// or https:// protocol" }
);

export const mediaImageSchema = z
  .object({
    id: z.string().min(1).optional(),
    mediaId: z
      .string()
      .regex(/^[a-f0-9]{16}$/, "mediaId must be a 16-character lowercase hex SHA-256 prefix")
      .optional(),
    format: z.enum(["webp", "gif"]).optional(),
    url: httpUrlSchema.optional(),
    role: mediaRoleSchema.optional(),
    width: z.number().int().positive("Width must be a positive integer").optional(),
    height: z.number().int().positive("Height must be a positive integer").optional(),
    dominantColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "dominantColor must be a #rrggbb hex string")
      .optional(),
    focalPoint: z
      .object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      })
      .optional(),
    hasAlpha: z.boolean().optional(),
    alt: z.string().optional(),
    caption: z.string().optional(),
    creditName: z
      .string()
      .trim()
      .min(1, "Credit name cannot be empty; use null if unknown")
      .nullable()
      .optional(),
    creditUrl: httpUrlSchema.nullable().optional(),
    sourceLabel: z
      .string()
      .trim()
      .min(1, "Source label cannot be empty; use null if unknown")
      .nullable()
      .optional(),
    sourceUrl: httpUrlSchema.nullable().optional(),
    sourceType: mediaSourceTypeSchema.optional(),
    arc: z.string().min(1, "Arc is required").default("general"),
    ifRoute: z.string().min(1).optional(),
    spoilerLabel: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const hasMediaId = data.mediaId !== undefined;
    const hasUrl = data.url !== undefined;

    if (!hasMediaId && !hasUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either 'mediaId' or 'url' is required.",
        path: ["mediaId"],
      });
      return;
    }

    if (hasMediaId && hasUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Managed images with 'mediaId' must not also specify legacy 'url'.",
        path: ["url"],
      });
    }

    if (hasMediaId) {
      if (data.width === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Managed image requires 'width'.",
          path: ["width"],
        });
      }
      if (data.height === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Managed image requires 'height'.",
          path: ["height"],
        });
      }
      if (data.creditName === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Managed image requires 'creditName' key (use null if unknown).",
          path: ["creditName"],
        });
      }
      if (data.sourceUrl === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Managed image requires 'sourceUrl' key (use null if not found).",
          path: ["sourceUrl"],
        });
      }
    }
  })
  .transform((data) =>
    data.mediaId !== undefined && data.format === undefined
      ? { ...data, format: "webp" as const }
      : data
  );

export type MediaImage = z.infer<typeof mediaImageSchema>;

export const characterLoreItemSchema = z.object({
  name: z.string().min(1, "Name is required"),
  arc: z.string().min(1, "Arc is required"),
});

export type CharacterLoreItem = z.infer<typeof characterLoreItemSchema>;

export const RELATIONSHIP_TYPES = [
  "romantic",
  "crush",
  "husband",
  "wife",
  "friendship",
  "platonic",
  "siblings",
  "parent",
  "child",
  "relative",
  "mentor",
  "student",
  "master",
  "servant",
  "contract",
  "ally",
  "rival",
  "enemy",
  "acquaintance",
] as const;

export const relationshipTypeSchema = z.enum(RELATIONSHIP_TYPES);
export type RelationshipType = z.infer<typeof relationshipTypeSchema>;

export const RELATIONSHIP_TIERS = ["core", "close", "outer"] as const;
export const relationshipTierSchema = z.enum(RELATIONSHIP_TIERS);
export type RelationshipTier = z.infer<typeof relationshipTierSchema>;

export const relationshipStateSchema = z
  .object({
    arc: z.string().min(1, "Arc is required"),
    ifRoute: z.string().min(1).optional(),
    type: relationshipTypeSchema,
    tags: z.array(relationshipTypeSchema).optional(),
    tier: relationshipTierSchema,
    label: z.string().max(80).optional(),
    note: z.string().max(600).optional(),
  })
  .superRefine((state, ctx) => {
    if (!state.tags || state.tags.length === 0) return;
    const seenTags = new Set<string>();
    for (let i = 0; i < state.tags.length; i++) {
      const tag = state.tags[i];
      if (tag === state.type) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Tag "${tag}" repeats the primary relationship type.`,
          path: ["tags", i],
        });
      } else if (seenTags.has(tag)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate tag "${tag}".`,
          path: ["tags", i],
        });
      }
      seenTags.add(tag);
    }
  });

export type RelationshipState = z.infer<typeof relationshipStateSchema>;

export const characterRelationshipSchema = z
  .object({
    targetId: z.string().min(1, "Target character ID is required"),
    states: z.array(relationshipStateSchema).min(1, "At least one state is required"),
  })
  .superRefine((rel, ctx) => {
    const seenStateKeys = new Set<string>();
    for (let i = 0; i < rel.states.length; i++) {
      const st = rel.states[i];
      const key = `${st.arc}::${st.ifRoute ?? "canon"}`;
      if (seenStateKeys.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate relationship state for arc "${st.arc}" (${st.ifRoute ?? "canon"}).`,
          path: ["states", i],
        });
      }
      seenStateKeys.add(key);
    }
  });

export type CharacterRelationship = z.infer<typeof characterRelationshipSchema>;

export const characterSchema = z
  .object({
    id: z.string().min(1, "ID is required"),
    name: z.string().min(1, "Name is required"),
    arc: z.string().min(1, "Arc is required"),
    japaneseName: z.string().optional(),
    aliases: z.array(characterLoreItemSchema).default([]),
    gender: z.string().optional(),
    birthday: z.string().optional(),
    age: z.string().optional(),
    race: z.string().optional(),
    affiliation: z.array(z.string()).default([]),
    description: z.string().min(1, "Description is required"),
    link: z.string().url("Must be a valid URL").optional(),
    image: z.string().url("Must be a valid URL").optional(),
    images: z.array(mediaImageSchema).default([]),
    divineProtections: z.array(characterLoreItemSchema).optional(),
    authorities: z.array(characterLoreItemSchema).optional(),
    relationships: z.array(characterRelationshipSchema).default([]),
  })
  .superRefine((data, ctx) => {
    const hasDp = Array.isArray(data.divineProtections) && data.divineProtections.length > 0;
    const hasAuth = Array.isArray(data.authorities) && data.authorities.length > 0;
    if (hasDp && hasAuth) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A character cannot possess both Divine Protections and Authorities at the same time.",
        path: ["divineProtections"],
      });
    }

    const seenTargets = new Set<string>();
    for (let i = 0; i < data.relationships.length; i++) {
      const rel = data.relationships[i];
      if (rel.targetId === data.id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Character "${data.id}" cannot have a relationship with itself.`,
          path: ["relationships", i, "targetId"],
        });
      } else if (seenTargets.has(rel.targetId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate relationship targetId "${rel.targetId}".`,
          path: ["relationships", i, "targetId"],
        });
      }
      seenTargets.add(rel.targetId);
    }
  });

export type CharacterDetail = z.infer<typeof characterSchema>;

export const animeCatalogEntrySchema = z.object({
  id: z.string().min(1, "ID is required"),
  title: z.string().min(1, "Title is required"),
  japaneseTitle: z.string().optional(),
  type: z.enum(["season", "ova", "break-time"]),
  order: z.number().int().positive(),
  seasonNumber: z.number().int().positive().optional(),
  arcs: z.array(z.string()).default([]),
  episodesCount: z.number().int().nonnegative().nullable().optional(),
  year: z.string().min(1, "Year is required"),
  status: z.enum(["completed", "in-progress", "announced", "planned"]),
  synopsis: z.string().min(1, "Synopsis is required"),
  duration: z.string().optional(),
  timeline: z.string().optional(),
  studio: z.string().optional(),
  broadcast: z.string().optional(),
});

export type AnimeCatalogEntry = z.infer<typeof animeCatalogEntrySchema>;

export const authorCommentSchema = z.object({
  id: z.number().int().positive(),
  text: z.string().min(1, "Comment text is required"),
  source: z.string().optional().default(""),
  characters: z.array(z.string()).default([]),
  topics: z.array(z.string()).default([]),
});

export type AuthorComment = z.infer<typeof authorCommentSchema>;

export const episodeCommentarySchema = z.object({
  id: z.string().min(1, "ID is required"),
  seasonId: z.string().min(1, "Season ID is required"),
  episodeNumber: z.number().int().nonnegative(),
  title: z.object({
    en: z.string().min(1, "English title is required"),
    jp: z.string().optional(),
  }),
  airDate: z.string().optional().default(""),
  translationSource: z
    .object({
      type: z.enum(["reddit", "url", "text"]),
      name: z.string().optional(),
      url: z.string().url("Must be a valid URL"),
    })
    .optional(),
  comments: z.array(authorCommentSchema).default([]),
});

export type EpisodeCommentary = z.infer<typeof episodeCommentarySchema>;

export interface FlatAnimeComment extends AuthorComment {
  seasonId: string;
  seasonTitle: string;
  episodeNumber: number;
  episodeTitle: string;
  airDate?: string;
}

/**
 * Returns a human-friendly badge label for a season or release.
 * e.g., "Season 01", "Director's Cut", "Season 02", "Break Time S1", "Re:Petit", etc.
 */
export function getSeasonBadgeLabel(season: AnimeCatalogEntry): string {
  if (season.id === "re-petit") return "Re:Petit";
  if (season.type === "break-time") {
    if (season.seasonNumber) return `Break Time S${season.seasonNumber}`;
    return "Break Time";
  }
  if (season.type === "ova") return "Canon OVA";
  if (season.id === "season-1-dc") return "Director's Cut";
  if (typeof season.seasonNumber === "number") {
    return `Season 0${season.seasonNumber}`;
  }
  const match = season.id.match(/^season-(\d+)$/);
  if (match) {
    return `Season 0${match[1]}`;
  }
  return `Season 0${season.order}`;
}

export const twitterShortStorySchema = z.preprocess(
  (val: unknown) => {
    if (typeof val === "object" && val !== null) {
      const copy = { ...(val as Record<string, unknown>) };
      if (!copy.story && typeof copy.text === "string") copy.story = copy.text;
      if (!copy.story && typeof copy.content === "string") copy.story = copy.content;
      if (typeof copy.story === "string") {
        copy.story = copy.story
          .split("\n")
          .map((line: string) => line.replace(/^[ \t\u3000]+/, ""))
          .join("\n");
      }
      if (!copy.author) copy.author = "Tappei Nagatsuki";
      if (!copy.url && typeof (copy.source as { value?: string } | undefined)?.value === "string") {
        copy.url = (copy.source as { value: string }).value;
      }
      const rawUrls = copy.urls;
      const rawUrl = copy.url;
      if (Array.isArray(rawUrls) && rawUrls.length > 0) {
        if (!copy.url) copy.url = rawUrls[0];
      } else if (Array.isArray(rawUrl)) {
        copy.urls = rawUrl;
        copy.url = rawUrl[0];
      } else if (typeof rawUrl === "string") {
        copy.urls = [rawUrl];
      }
      return copy;
    }
    return val;
  },
  z.object({
    id: z.string().regex(/^TSS-\d{4,}$/, "ID must follow TSS-XXXX format (e.g. TSS-0001)"),
    title: z.string().optional(),
    story: z.string().min(1, "Story text is required"),
    author: z.string().optional().default("Tappei Nagatsuki"),
    url: z.string().url("Must be a valid URL"),
    urls: z.array(z.string().url("Must be a valid URL")).default([]),
    date: z.string().min(1, "Date is required"),
    characters: z.array(z.string()).default([]),
    arc: z.string().optional().default("general"),
    verified: z.boolean().default(true),
    translationSource: z
      .object({
        name: z.string().optional(),
        url: z.string().url("Must be a valid URL").optional(),
      })
      .optional(),
  })
);

export type TwitterShortStory = z.infer<typeof twitterShortStorySchema>;

export const readingGuideTerminologySchema = z.object({
  id: z.string(),
  badge: z.string(),
  status: z.string(),
  title: z.string(),
  description: z.string(),
});

export const readingGuideSeasonSchema = z.object({
  id: z.string(),
  seasonName: z.string(),
  adaptedCoverage: z.string(),
  lnStart: z.object({
    volume: z.string(),
  }),
  wnStart: z.object({
    arc: z.string(),
    chapter: z.string(),
  }),
  nextArcSlug: z.string(),
});

export const readingGuideFaqSchema = z.object({
  q: z.string(),
  a: z.string(),
});

export const readingGuideSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  terminologies: z.array(readingGuideTerminologySchema),
  seasons: z.array(readingGuideSeasonSchema),
  faqs: z.array(readingGuideFaqSchema),
});

export type ReadingGuideData = z.infer<typeof readingGuideSchema>;
export type ReadingGuideSeason = z.infer<typeof readingGuideSeasonSchema>;
export type ReadingGuideTerminology = z.infer<typeof readingGuideTerminologySchema>;
export type ReadingGuideFaq = z.infer<typeof readingGuideFaqSchema>;

export const timelineSourceSchema = z.union([
  z.string(),
  z.object({
    title: z.string(),
    url: z.string().optional(),
  }),
]);

export const timelineEventSchema = z.object({
  id: z.string().min(1, "Event ID is required"),
  eraId: z.enum([
    "ancient-era",
    "witch-era",
    "great-calamity-era",
    "mystery-era",
    "old-era",
    "modern-era",
  ]),
  name: z.string().min(1, "Event name is required"),
  approxStartDate: z.string().min(1, "Approx start date is required"),
  duration: z.string().optional(),
  location: z.string().min(1, "Location is required"),
  characters: z.array(z.string()).default([]),
  topic: z.string().min(1, "Topic tag is required"),
  importance: z.number().int().min(1).max(5),
  description: z.string().min(1, "Description is required"),
  image: z.string().optional(),
  images: z.array(mediaImageSchema).default([]),
  source: timelineSourceSchema.optional(),
  order: z.number().int().optional(),
});

export const timelineEraSchema = z.object({
  id: z.string().min(1, "Era ID is required"),
  name: z.string().min(1, "Era name is required"),
  timeSpan: z.string().min(1, "Timespan is required"),
  headline: z.string().min(1, "Headline is required"),
  description: z.string().min(1, "Description is required"),
  order: z.number().int(),
  themeColor: z.string().min(1, "Theme color is required"),
  accentColor: z.string().min(1, "Accent color is required"),
});

export type TimelineEvent = z.infer<typeof timelineEventSchema>;
export type TimelineEra = z.infer<typeof timelineEraSchema>;
export type TimelineSource = z.infer<typeof timelineSourceSchema>;

export const timelineIfEventSchema = z.object({
  id: z.string().min(1, "Event ID is required"),
  name: z.string().min(1, "Event name is required"),
  approxStartDate: z.string().min(1, "Approx start date is required"),
  duration: z.string().optional(),
  location: z.string().min(1, "Location is required"),
  characters: z.array(z.string()).default([]),
  importance: z.number().int().min(1).max(5).default(2),
  description: z.string().min(1, "Description is required"),
  image: z.string().optional(),
  images: z.array(mediaImageSchema).default([]),
});

export const timelineIfRouteSchema = z
  .object({
    slug: z.string().min(1, "Route slug is required"),
    name: z.string().min(1, "Route name is required"),
    kanjiTitle: z.string().min(1, "Kanji title is required"),
    divergesFromEventId: z.string().min(1, "Divergence event ID is required"),
    divergencePoint: z.string().min(1, "Divergence point label is required"),
    divergenceSummary: z.string().optional(),
    direction: z.enum(["up", "down"]),
    approxDate: z.string().min(1, "Approx date is required"),
    headline: z.string().min(1, "Headline is required"),
    description: z.string().min(1, "Description is required"),
    image: z.string().min(1, "Image URL is required").optional(),
    images: z.array(mediaImageSchema).default([]),
    href: z.string().min(1, "Link href is required"),
    subEvents: z.array(z.string()).optional(),
    events: z.array(timelineIfEventSchema).optional(),
  })
  .refine(
    (data) =>
      (typeof data.image === "string" && data.image.trim().length > 0) ||
      data.images.length > 0,
    {
      message: "Either 'image' or at least one entry in 'images' is required",
      path: ["image"],
    }
  );

export type TimelineIfEvent = z.infer<typeof timelineIfEventSchema>;
export type TimelineIfRoute = z.infer<typeof timelineIfRouteSchema>;



