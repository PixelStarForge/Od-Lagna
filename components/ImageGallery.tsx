"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { isArcSpoiler } from "../lib/arc-utils";
import { useAdmin } from "../lib/admin-auth";
import { filterVisibleImages } from "../lib/media-utils";
import { usePreferences } from "../lib/preferences";
import type { MediaImage } from "../lib/schema";
import {
  AttributedImage,
  hasImageAttribution,
  ImageAttribution,
} from "./AttributedImage";
import { Card, cn, Modal } from "./ui";

export interface ImageGalleryProps {
  images: MediaImage[];
  fallbackArc?: string;
  fallbackAlt: string;
  compact?: boolean;
  columns?: 1 | 2 | 3 | 4;
  showAttribution?: boolean;
  className?: string;
}

const COLUMN_CLASSES: Record<1 | 2 | 3 | 4, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
};

function getImageKey(img: MediaImage, index: number): string {
  return `${img.mediaId ?? img.url ?? "img"}-${index}`;
}

export function ImageGallery({
  images,
  fallbackArc = "general",
  fallbackAlt,
  compact = false,
  columns = 2,
  showAttribution = true,
  className,
}: ImageGalleryProps) {
  const { overlay } = useAdmin();
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  const visibleImages = useMemo(
    () => filterVisibleImages(images, removedSet),
    [images, removedSet]
  );

  const safeIndex =
    activeIndex !== null && visibleImages.length > 0
      ? Math.min(activeIndex, visibleImages.length - 1)
      : null;

  const activeImage = safeIndex !== null ? visibleImages[safeIndex] : null;
  const activeKey =
    safeIndex !== null && activeImage ? getImageKey(activeImage, safeIndex) : null;

  const isImageSpoiled = useCallback(
    (img: MediaImage, key: string) => {
      if (!mounted || revealedKeys[key]) return false;
      const imgArc = img.arc || fallbackArc;
      const arcSpoiled = isArcSpoiler(imgArc, spoilerArc, allowedIfRoutes);
      const ifSpoiled = img.ifRoute
        ? isArcSpoiler(img.ifRoute, spoilerArc, allowedIfRoutes)
        : false;
      return arcSpoiled || ifSpoiled;
    },
    [allowedIfRoutes, fallbackArc, mounted, revealedKeys, spoilerArc]
  );

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => {
      if (prev === null || visibleImages.length <= 1) return prev;
      const current = Math.min(prev, visibleImages.length - 1);
      return (current - 1 + visibleImages.length) % visibleImages.length;
    });
  }, [visibleImages.length]);

  const goNext = useCallback(() => {
    setActiveIndex((prev) => {
      if (prev === null || visibleImages.length <= 1) return prev;
      const current = Math.min(prev, visibleImages.length - 1);
      return (current + 1) % visibleImages.length;
    });
  }, [visibleImages.length]);

  useEffect(() => {
    if (safeIndex === null || visibleImages.length <= 1) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, safeIndex, visibleImages.length]);

  if (visibleImages.length === 0) {
    return null;
  }

  const activeIsSpoiled =
    activeImage && activeKey ? isImageSpoiled(activeImage, activeKey) : false;
  const activeHasFooterAttribution =
    Boolean(activeImage && !activeIsSpoiled && hasImageAttribution(activeImage, false));
  const showLightboxFooter =
    Boolean(activeImage && (activeHasFooterAttribution || visibleImages.length > 1));

  return (
    <>
      <div className={cn("grid gap-4", COLUMN_CLASSES[columns], className)}>
        {visibleImages.map((img, idx) => {
          const key = getImageKey(img, idx);
          return (
            <Card key={key} className="overflow-hidden">
              <AttributedImage
                image={img}
                variant="thumb"
                fallbackArc={fallbackArc}
                fallbackAlt={fallbackAlt}
                showAttribution={showAttribution}
                revealed={Boolean(revealedKeys[key])}
                onReveal={() =>
                  setRevealedKeys((prev) => ({ ...prev, [key]: true }))
                }
                onClick={() => setActiveIndex(idx)}
                imgClassName={cn(
                  "w-full object-cover",
                  compact ? "h-52" : "h-64 sm:h-72"
                )}
              />
            </Card>
          );
        })}
      </div>

      <Modal
        open={safeIndex !== null && activeImage !== null}
        onOpenChange={(open) => {
          if (!open) setActiveIndex(null);
        }}
        maxWidth="4xl"
        ariaLabel={
          activeIsSpoiled
            ? "Spoiler-protected image"
            : activeImage?.alt || activeImage?.caption || fallbackAlt
        }
        closeLabel="Close image lightbox"
        bodyClassName="flex items-center justify-center bg-[var(--bg-elevated)] p-2 sm:p-4"
        headerExtra={
          visibleImages.length > 1 && safeIndex !== null ? (
            <span className="inline-block font-mono text-[11px] font-semibold text-[var(--text-muted)]">
              {safeIndex + 1} / {visibleImages.length}
            </span>
          ) : undefined
        }
        title={
          activeIsSpoiled
            ? "Spoiler-protected image"
            : activeImage?.caption || activeImage?.alt || fallbackAlt
        }
        footer={
          showLightboxFooter && activeImage ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="min-w-0 flex-1">
                {activeHasFooterAttribution && (
                  <ImageAttribution
                    image={activeImage}
                    showCaption={false}
                    as="div"
                    className="p-0 sm:p-0 border-t-0 bg-transparent"
                  />
                )}
              </div>
              {visibleImages.length > 1 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous image"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-main)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 19l-7-7 7-7"
                      />
                    </svg>
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next image"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-white transition-colors cursor-pointer"
                  >
                    <span>Next</span>
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5l7 7-7 7"
                      />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          ) : undefined
        }
      >
        {activeImage && activeKey && (
          <AttributedImage
            key={activeKey}
            image={activeImage}
            variant="full"
            fallbackArc={fallbackArc}
            fallbackAlt={fallbackAlt}
            showAttribution={false}
            priority
            revealed={Boolean(revealedKeys[activeKey])}
            onReveal={() =>
              setRevealedKeys((prev) => ({ ...prev, [activeKey]: true }))
            }
            className="w-full flex items-center justify-center"
            imgClassName="max-h-[68vh] h-auto w-auto max-w-full object-contain mx-auto rounded-lg"
          />
        )}
      </Modal>
    </>
  );
}
