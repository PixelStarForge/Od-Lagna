"use client";

import React, { useState } from "react";
import { getArcMetadata, isArcSpoiler } from "../lib/arc-utils";
import { usePreferences } from "../lib/preferences";
import type { PowerSystemImage } from "../lib/power-system-schema";
import { Card } from "./ui";

interface PowerSystemImageGalleryProps {
  images: PowerSystemImage[];
  fallbackArc: string;
  fallbackAlt: string;
  compact?: boolean;
}

export function PowerSystemImageGallery({
  images,
  fallbackArc,
  fallbackAlt,
  compact = false,
}: PowerSystemImageGalleryProps) {
  const { spoilerArc, allowedIfRoutes, mounted } = usePreferences();
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  if (!images || images.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {images.map((img, idx) => {
        const imgArc = img.arc || fallbackArc;
        const arcMeta = getArcMetadata(imgArc);
        const isSpoiled =
          mounted && isArcSpoiler(imgArc, spoilerArc, allowedIfRoutes) && !revealed[idx];

        return (
          <Card key={`${img.url}-${idx}`} className="overflow-hidden">
            {isSpoiled ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  Spoiler-protected image ({arcMeta.name.split(":")[0]})
                </p>
                <button
                  type="button"
                  onClick={() => setRevealed((prev) => ({ ...prev, [idx]: true }))}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer font-medium"
                >
                  <span>⚠️ Spoiler ({arcMeta.name.split(":")[0]})</span>
                  <span className="underline font-semibold">Reveal Image</span>
                </button>
              </div>
            ) : (
              <div className="t-reveal-in">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.alt || img.caption || fallbackAlt}
                  className={`w-full ${compact ? "h-52" : "max-h-80"} object-cover border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]`}
                />
                {(img.caption || img.creditName || img.sourceLabel) && (
                  <div className="p-3.5 space-y-1 text-xs text-[var(--text-muted)]">
                    {img.caption && (
                      <p className="text-[var(--text-main)] font-medium">{img.caption}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                      {img.creditName && (
                        <span>
                          Credit:{" "}
                          {img.creditUrl ? (
                            <a
                              href={img.creditUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--accent)] hover:underline"
                            >
                              {img.creditName}
                            </a>
                          ) : (
                            img.creditName
                          )}
                        </span>
                      )}
                      {img.sourceLabel && (
                        <span>
                          Source:{" "}
                          {img.sourceUrl ? (
                            <a
                              href={img.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--accent)] hover:underline"
                            >
                              {img.sourceLabel}
                            </a>
                          ) : (
                            img.sourceLabel
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
