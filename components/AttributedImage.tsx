"use client";

import React, { useMemo, useState } from "react";
import { getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { useAdmin } from "../lib/admin-auth";
import { resolveImageUrl } from "../lib/media-utils";
import { usePreferences } from "../lib/preferences";
import type { MediaImage } from "../lib/schema";
import { cn } from "./ui";

export interface AttributedImageProps {
  image: MediaImage;
  variant?: "thumb" | "full";
  fallbackArc?: string;
  fallbackAlt: string;
  showAttribution?: boolean;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
  priority?: boolean;
  revealed?: boolean;
  onReveal?: () => void;
}

function safeHttpHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function formatSourceHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Source";
  }
}

export function getImageSpoilerLabel(
  image: Pick<MediaImage, "arc" | "ifRoute" | "spoilerLabel">,
  fallbackArc: string,
  spoilerArc: number,
  allowedIfRoutes: string[]
): string {
  if (image.spoilerLabel && image.spoilerLabel.trim()) {
    return image.spoilerLabel.trim();
  }
  const imgArc = image.arc || fallbackArc;
  const arcSpoiled = isArcSpoiler(imgArc, spoilerArc, allowedIfRoutes);
  const ifSpoiled = image.ifRoute
    ? isArcSpoiler(image.ifRoute, spoilerArc, allowedIfRoutes)
    : false;
  const arcShort = getArcMetadata(imgArc).name.split(":")[0];
  const ifShort = image.ifRoute
    ? getArcMetadata(image.ifRoute).name.split(":")[0]
    : null;

  if (arcSpoiled && ifSpoiled && ifShort) {
    return `${arcShort} / ${ifShort}`;
  }
  if (ifSpoiled && ifShort) {
    return ifShort;
  }
  return arcShort;
}

export interface ImageAttributionProps {
  image: Pick<
    MediaImage,
    "caption" | "creditName" | "creditUrl" | "sourceLabel" | "sourceUrl"
  >;
  className?: string;
  showCaption?: boolean;
  as?: "figcaption" | "div";
}

export function hasImageAttribution(
  image: Pick<
    MediaImage,
    "caption" | "creditName" | "creditUrl" | "sourceLabel" | "sourceUrl"
  >,
  showCaption = true
): boolean {
  const hasCredit = image.creditName !== undefined;
  const sourceHref = safeHttpHref(image.sourceUrl);
  const hasSource =
    image.sourceUrl === null ||
    Boolean(sourceHref) ||
    (typeof image.sourceLabel === "string" && image.sourceLabel.length > 0);
  const hasCaption =
    showCaption && typeof image.caption === "string" && image.caption.length > 0;
  return hasCaption || hasCredit || hasSource;
}

export function ImageAttribution({
  image,
  className,
  showCaption = true,
  as: Tag = "figcaption",
}: ImageAttributionProps) {
  const hasCredit = image.creditName !== undefined;
  const hasSource =
    image.sourceUrl !== undefined ||
    (typeof image.sourceLabel === "string" && image.sourceLabel.length > 0);
  const hasCaption =
    showCaption && typeof image.caption === "string" && image.caption.length > 0;

  if (!hasCaption && !hasCredit && !hasSource) {
    return null;
  }

  const creditHref = safeHttpHref(image.creditUrl);
  const sourceHref = safeHttpHref(image.sourceUrl);
  const sourceText =
    image.sourceUrl === null
      ? image.sourceLabel || "Not found"
      : sourceHref
        ? image.sourceLabel || formatSourceHostname(sourceHref)
        : image.sourceLabel || null;

  return (
    <Tag
      className={cn(
        "p-3 sm:p-3.5 space-y-1 text-xs text-[var(--text-muted)] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        className
      )}
    >
      {hasCaption && (
        <p className="text-[var(--text-main)] font-medium leading-snug">
          {image.caption}
        </p>
      )}
      {(hasCredit || (hasSource && sourceText)) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
          {hasCredit && (
            <span>
              Credit:{" "}
              {image.creditName === null ? (
                <span>Unknown</span>
              ) : creditHref ? (
                <a
                  href={creditHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--accent)] hover:underline"
                >
                  {image.creditName}
                </a>
              ) : (
                <span>{image.creditName}</span>
              )}
            </span>
          )}
          {hasSource && sourceText && (
            <span>
              Source:{" "}
              {sourceHref ? (
                <a
                  href={sourceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--accent)] hover:underline"
                >
                  {sourceText}
                </a>
              ) : (
                <span>{sourceText}</span>
              )}
            </span>
          )}
        </div>
      )}
    </Tag>
  );
}

export function AttributedImage({
  image,
  variant = "thumb",
  fallbackArc = "general",
  fallbackAlt,
  showAttribution = true,
  className,
  imgClassName,
  onClick,
  priority = false,
  revealed: controlledRevealed,
  onReveal,
}: AttributedImageProps) {
  const { overlay, apiBase } = useAdmin();
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const [internalRevealed, setInternalRevealed] = useState(false);

  const pendingSet = useMemo(
    () => new Set(overlay.pendingMediaIds ?? []),
    [overlay.pendingMediaIds]
  );
  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  if (image.mediaId && removedSet.has(image.mediaId)) {
    return null;
  }

  const src = resolveImageUrl(image, variant, pendingSet, apiBase);
  if (!src) {
    return null;
  }

  const isRevealed = controlledRevealed ?? internalRevealed;
  const imgArc = image.arc || fallbackArc;
  const arcSpoiled = isArcSpoiler(imgArc, spoilerArc, allowedIfRoutes);
  const ifSpoiled = image.ifRoute
    ? isArcSpoiler(image.ifRoute, spoilerArc, allowedIfRoutes)
    : false;
  const isSpoiled = mounted && (arcSpoiled || ifSpoiled) && !isRevealed;

  const handleReveal = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onReveal) {
      onReveal();
    } else {
      setInternalRevealed(true);
    }
  };

  if (isSpoiled) {
    const spoilerText = getImageSpoilerLabel(
      image,
      fallbackArc,
      spoilerArc,
      allowedIfRoutes
    );
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center min-h-[7rem] p-5 sm:p-6 text-center gap-2 bg-[var(--bg-elevated)]",
          className
        )}
      >
        <p className="text-xs font-mono text-[var(--text-muted)]">
          Spoiler-protected image ({spoilerText})
        </p>
        <button
          type="button"
          onClick={handleReveal}
          className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer font-medium"
        >
          <span>Spoiler ({spoilerText})</span>
          <span className="underline font-semibold">Reveal Image</span>
        </button>
      </div>
    );
  }

  const altText = image.alt || image.caption || fallbackAlt;
  const objectPosition = image.focalPoint
    ? `${image.focalPoint.x * 100}% ${image.focalPoint.y * 100}%`
    : undefined;
  const imgStyle: React.CSSProperties = {
    backgroundColor: image.dominantColor || undefined,
    objectPosition,
  };
  const bgClass = image.dominantColor
    ? ""
    : image.hasAlpha
      ? "bg-transparent"
      : "bg-[var(--bg-elevated)]";

  const imgElement = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={altText}
      width={image.width}
      height={image.height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      style={imgStyle}
      className={cn("block", bgClass, imgClassName)}
    />
  );

  return (
    <figure className={cn("overflow-hidden t-reveal-in", className)}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={`Open full image: ${altText}`}
          className="block w-full text-left cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
        >
          {imgElement}
        </button>
      ) : (
        imgElement
      )}
      {showAttribution && <ImageAttribution image={image} />}
    </figure>
  );
}
