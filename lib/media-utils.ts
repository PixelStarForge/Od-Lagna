import { getArcMetadata, isArcSpoiler } from "./arc-utils";
import type { MediaImage } from "./schema";

export const MEDIA_CDN_BASE =
  process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "https://od-lagna-media.pages.dev";

function isSafeLegacyUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveImageUrl(
  img: Pick<MediaImage, "mediaId" | "format" | "url">,
  variant: "thumb" | "full",
  pendingMediaIds?: ReadonlySet<string>,
  apiBase = ""
): string | null {
  if (img.mediaId) {
    const ext = variant === "full" && img.format === "gif" ? "gif" : "webp";
    if (pendingMediaIds?.has(img.mediaId)) {
      const base = apiBase.replace(/\/+$/, "");
      return `${base}/api/media/${variant}/${img.mediaId}.${ext}`;
    }
    const cdnBase = MEDIA_CDN_BASE.replace(/\/+$/, "");
    return `${cdnBase}/v1/${img.mediaId}-${variant}.${ext}`;
  }

  if (img.url) {
    return isSafeLegacyUrl(img.url) ? img.url.trim() : null;
  }

  return null;
}

export function filterVisibleImages(
  images: readonly MediaImage[] | undefined,
  removedMediaIds?: ReadonlySet<string>
): MediaImage[] {
  if (!images || images.length === 0) return [];
  if (!removedMediaIds || removedMediaIds.size === 0) return [...images];
  return images.filter((img) => !img.mediaId || !removedMediaIds.has(img.mediaId));
}

function normalizeSpoilerArc(spoilerArc: number | string | undefined): number | undefined {
  if (typeof spoilerArc === "number" && Number.isFinite(spoilerArc)) {
    return spoilerArc;
  }
  if (typeof spoilerArc === "string") {
    const trimmed = spoilerArc.trim();
    if (!trimmed) return undefined;
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    if (trimmed === "general") return 0;
    const meta = getArcMetadata(trimmed);
    if (meta.type === "canon" && typeof meta.order === "number") {
      return meta.order;
    }
  }
  return undefined;
}

function normalizeAllowedIf(
  allowedIfRoutes: ReadonlySet<string> | readonly string[] | boolean | undefined
): boolean | string[] {
  if (typeof allowedIfRoutes === "boolean") return allowedIfRoutes;
  if (!allowedIfRoutes) return [];
  if (Array.isArray(allowedIfRoutes)) return [...allowedIfRoutes];
  return Array.from(allowedIfRoutes);
}

function isImageSafeForCutoff(
  img: MediaImage,
  fallbackArc: string,
  spoilerArcNum: number | undefined,
  allowedIf: boolean | string[]
): boolean {
  if (spoilerArcNum === undefined) return true;
  if (isArcSpoiler(img.arc || fallbackArc, spoilerArcNum, allowedIf)) {
    return false;
  }
  if (img.ifRoute && isArcSpoiler(img.ifRoute, spoilerArcNum, allowedIf)) {
    return false;
  }
  return true;
}

export interface PrimaryImageOptions {
  spoilerArc?: number | string;
  allowedIfRoutes?: ReadonlySet<string> | readonly string[] | boolean;
  removedMediaIds?: ReadonlySet<string>;
}

export function getPrimaryCharacterImage(
  character: { image?: string; images?: MediaImage[] },
  options?: PrimaryImageOptions
): MediaImage | null {
  const visible = filterVisibleImages(character.images, options?.removedMediaIds);
  const spoilerArcNum = normalizeSpoilerArc(options?.spoilerArc);
  const allowedIf = normalizeAllowedIf(options?.allowedIfRoutes);
  const safe = visible.filter((img) =>
    isImageSafeForCutoff(img, "general", spoilerArcNum, allowedIf)
  );

  const portrait = safe.find((img) => img.role === "portrait");
  if (portrait) return portrait;

  const managed = safe.find((img) => Boolean(img.mediaId));
  if (managed) return managed;

  if (safe.length > 0) return safe[0];

  if (character.image) {
    return { url: character.image, arc: "general" };
  }

  return null;
}

export function getPrimaryEntityImage(
  entity: { image?: string; images?: MediaImage[]; arc?: string },
  preferredRole: "banner" | "portrait" | "gallery" = "banner",
  options?: PrimaryImageOptions
): MediaImage | null {
  const fallbackArc = entity.arc || "general";
  const visible = filterVisibleImages(entity.images, options?.removedMediaIds);
  const spoilerArcNum = normalizeSpoilerArc(options?.spoilerArc);
  const allowedIf = normalizeAllowedIf(options?.allowedIfRoutes);
  const safe = visible.filter((img) =>
    isImageSafeForCutoff(img, fallbackArc, spoilerArcNum, allowedIf)
  );

  const preferred = safe.find((img) => img.role === preferredRole);
  if (preferred) return preferred;

  if (safe.length > 0) return safe[0];

  if (entity.image) {
    return { url: entity.image, arc: fallbackArc };
  }

  return null;
}
