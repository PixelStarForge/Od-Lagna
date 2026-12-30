"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import { IF_ROUTES } from "../../lib/arc-utils";
import { processImageFile, type ProcessedImage } from "../../lib/media-client";
import { resolveImageUrl } from "../../lib/media-utils";
import {
  MEDIA_ROLES,
  MEDIA_SOURCE_TYPES,
  type MediaImage,
  type MediaRole,
  type MediaSourceType,
} from "../../lib/schema";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Badge, Button, inputVariants, Modal } from "../ui";

interface MediaAssetRecord {
  mediaId: string;
  status: string;
  format: "webp" | "gif";
  width: number;
  height: number;
  dominantColor: string | null;
  hasAlpha: boolean;
  fullSize: number;
  thumbSize: number;
  creditName: string | null;
  creditUrl: string | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceType: string;
  permissionNote: string | null;
  createdAt: string;
  createdBy: string | null;
  syncedAt: string | null;
  removedAt: string | null;
  purgedAt: string | null;
}

const ROLE_OPTIONS: SelectOption[] = [
  { value: "portrait", label: "Portrait" },
  { value: "banner", label: "Banner" },
  { value: "gallery", label: "Gallery" },
  { value: "diagram", label: "Diagram" },
  { value: "icon", label: "Icon" },
];

const SOURCE_TYPE_OPTIONS: SelectOption[] = [
  { value: "official-ln", label: "Official LN" },
  { value: "official-anime", label: "Official Anime" },
  { value: "official-game", label: "Official Game" },
  { value: "official-other", label: "Official (Other)" },
  { value: "fanart", label: "Fanart" },
  { value: "edit", label: "Edit / Composite" },
  { value: "other", label: "Other" },
];

const STATUS_FILTER_OPTIONS: SelectOption[] = [
  { value: "", label: "All Statuses" },
  { value: "pending", label: "Pending sync" },
  { value: "synced", label: "Synced" },
  { value: "removed", label: "Removed" },
  { value: "purged", label: "Purged" },
];

const FORMAT_FILTER_OPTIONS: SelectOption[] = [
  { value: "", label: "All Formats" },
  { value: "webp", label: "WebP" },
  { value: "gif", label: "Animated GIF" },
];

const LIBRARY_SOURCE_FILTER_OPTIONS: SelectOption[] = [
  { value: "", label: "All Sources" },
  ...SOURCE_TYPE_OPTIONS,
];

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidSourceType(value: string | undefined): value is MediaSourceType {
  return Boolean(value && (MEDIA_SOURCE_TYPES as readonly string[]).includes(value));
}

function isValidRole(value: string | undefined): value is MediaRole {
  return Boolean(value && (MEDIA_ROLES as readonly string[]).includes(value));
}

function cleanOptionalText(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Normalizes a list of MediaImage entries before Zod schema validation / API save.
 * Drops completely empty legacy URL stubs while preserving managed mediaId entries
 * and explicit null attribution values.
 */
export function normalizeMediaImagesForSave(images: MediaImage[]): MediaImage[] {
  return images
    .filter((img) => Boolean(img.mediaId || img.url?.trim()))
    .map((img) => {
      if (img.mediaId) {
        const next: MediaImage = {
          ...img,
          url: undefined,
          creditName:
            img.creditName === null
              ? null
              : typeof img.creditName === "string"
                ? img.creditName.trim()
                : "",
          sourceUrl:
            img.sourceUrl === null
              ? null
              : typeof img.sourceUrl === "string"
                ? img.sourceUrl.trim()
                : "",
          creditUrl:
            img.creditUrl === null
              ? null
              : cleanOptionalText(img.creditUrl) ?? undefined,
          sourceLabel:
            img.sourceLabel === null
              ? null
              : cleanOptionalText(img.sourceLabel) ?? undefined,
          alt: cleanOptionalText(img.alt),
          caption: cleanOptionalText(img.caption),
          ifRoute: cleanOptionalText(img.ifRoute),
          spoilerLabel: cleanOptionalText(img.spoilerLabel),
          arc: img.arc?.trim() || "general",
        };
        delete next.url;
        return next;
      }

      return {
        ...img,
        url: cleanOptionalText(img.url),
        creditName: cleanOptionalText(img.creditName),
        creditUrl: cleanOptionalText(img.creditUrl),
        sourceLabel: cleanOptionalText(img.sourceLabel),
        sourceUrl: cleanOptionalText(img.sourceUrl),
        alt: cleanOptionalText(img.alt),
        caption: cleanOptionalText(img.caption),
        ifRoute: cleanOptionalText(img.ifRoute),
        spoilerLabel: cleanOptionalText(img.spoilerLabel),
        arc: img.arc?.trim() || "general",
      };
    });
}

function buildMediaImageFromAsset(
  asset: MediaAssetRecord,
  defaults: {
    role: MediaRole;
    arc: string;
    ifRoute?: string;
    alt?: string;
    caption?: string;
    spoilerLabel?: string;
  }
): MediaImage {
  return {
    mediaId: asset.mediaId,
    format: asset.format,
    width: asset.width,
    height: asset.height,
    ...(asset.dominantColor ? { dominantColor: asset.dominantColor } : {}),
    hasAlpha: asset.hasAlpha,
    role: defaults.role,
    sourceType: isValidSourceType(asset.sourceType) ? asset.sourceType : "other",
    creditName: asset.creditName ?? null,
    creditUrl: asset.creditUrl ?? null,
    sourceLabel: asset.sourceLabel ?? null,
    sourceUrl: asset.sourceUrl ?? null,
    arc: defaults.arc || "general",
    ...(defaults.ifRoute?.trim() ? { ifRoute: defaults.ifRoute.trim() } : {}),
    ...(defaults.alt?.trim() ? { alt: defaults.alt.trim() } : {}),
    ...(defaults.caption?.trim() ? { caption: defaults.caption.trim() } : {}),
    ...(defaults.spoilerLabel?.trim() ? { spoilerLabel: defaults.spoilerLabel.trim() } : {}),
  };
}

function ImageStatusBadge({
  img,
  pendingSet,
  removedSet,
}: {
  img: MediaImage;
  pendingSet: ReadonlySet<string>;
  removedSet: ReadonlySet<string>;
}) {
  if (!img.mediaId) {
    return (
      <Badge variant="neutral" size="xs" className="font-mono">
        Legacy URL
      </Badge>
    );
  }
  if (removedSet.has(img.mediaId)) {
    return (
      <Badge
        variant="neutral"
        size="xs"
        className="border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 font-mono"
      >
        Removed
      </Badge>
    );
  }
  if (pendingSet.has(img.mediaId)) {
    return (
      <Badge variant="accent" size="xs" className="font-mono">
        Pending sync
      </Badge>
    );
  }
  return (
    <Badge variant="verified" size="xs" className="font-mono">
      Synced
    </Badge>
  );
}

function FocalPointPicker({
  src,
  alt,
  dominantColor,
  focalPoint,
  emptyLabel,
  onChange,
}: {
  src: string | null;
  alt?: string;
  dominantColor?: string;
  focalPoint?: { x: number; y: number };
  emptyLabel?: string;
  onChange: (next: { x: number; y: number } | undefined) => void;
}) {
  const fx = focalPoint?.x ?? 0.5;
  const fy = focalPoint?.y ?? 0.5;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 1000));
    const y = Math.min(1, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 1000));
    onChange({ x, y });
  };

  return (
    <div className="space-y-1.5 shrink-0 w-36 sm:w-40">
      <button
        type="button"
        onClick={handleClick}
        title="Click anywhere on preview to set focal point"
        className="relative block w-full aspect-square rounded-lg border border-[var(--border-strong)] overflow-hidden cursor-crosshair focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-ring)]"
        style={{ backgroundColor: dominantColor || "var(--bg-elevated)" }}
      >
        {src ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={alt || "Image preview"}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover select-none pointer-events-none"
            style={{ objectPosition: `${fx * 100}% ${fy * 100}%` }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-2 text-center text-[11px] font-mono text-[var(--text-faint)]">
            {emptyLabel || "No preview"}
          </div>
        )}
        <span
          aria-hidden="true"
          className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white bg-[var(--accent-solid)] shadow-md ring-1 ring-black/60 pointer-events-none"
          style={{ left: `${fx * 100}%`, top: `${fy * 100}%` }}
        />
      </button>
      <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-[var(--text-faint)]">
        <span>
          Focal {Math.round(fx * 100)}%, {Math.round(fy * 100)}%
        </span>
        {focalPoint && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="text-[var(--accent)] hover:underline cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

function UploadMediaModal({
  open,
  onClose,
  onUploaded,
  arcOptions,
  ifRouteSelectOptions,
  defaultRole,
  defaultArc,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: (image: MediaImage, notice?: string) => void;
  arcOptions: SelectOption[];
  ifRouteSelectOptions: SelectOption[];
  defaultRole: MediaRole;
  defaultArc: string;
}) {
  const { apiFetch, updateMediaOverlay } = useAdmin();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [processed, setProcessed] = useState<ProcessedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [creditName, setCreditName] = useState("");
  const [artistUnknown, setArtistUnknown] = useState(false);
  const [creditUrl, setCreditUrl] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceUrlMissing, setSourceUrlMissing] = useState(false);
  const [sourceType, setSourceType] = useState<MediaSourceType>("official-ln");
  const [permissionNote, setPermissionNote] = useState("");

  const [role, setRole] = useState<MediaRole>(defaultRole);
  const [arc, setArc] = useState(defaultArc || "general");
  const [ifRoute, setIfRoute] = useState("");
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [spoilerLabel, setSpoilerLabel] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProcessing(true);
    try {
      const result = await processImageFile(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(result.full));
      setProcessed(result);
    } catch (err) {
      setProcessed(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setError(err instanceof Error ? err.message : "Failed to process image.");
    } finally {
      setProcessing(false);
    }
  };

  const resetAndClose = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setProcessed(null);
    setError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!processed) {
      setError("Please select an image first.");
      return;
    }

    const trimmedCreditName = creditName.trim();
    if (!artistUnknown && !trimmedCreditName) {
      setError('Enter the artist/credit name or check "Original artist unknown / not found".');
      return;
    }

    const trimmedSourceUrl = sourceUrl.trim();
    if (!sourceUrlMissing && !trimmedSourceUrl) {
      setError('Enter the source URL or check "Source URL not found".');
      return;
    }
    if (!sourceUrlMissing && !isValidHttpUrl(trimmedSourceUrl)) {
      setError("Source URL must be a valid http:// or https:// link.");
      return;
    }

    const trimmedCreditUrl = creditUrl.trim();
    if (trimmedCreditUrl && !isValidHttpUrl(trimmedCreditUrl)) {
      setError("Credit URL must be a valid http:// or https:// link.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("full", processed.full, `${processed.previewHash}.${processed.format}`);
      form.append("thumb", processed.thumb, `${processed.previewHash}-thumb.webp`);
      form.append(
        "metadata",
        JSON.stringify({
          format: processed.format,
          width: processed.width,
          height: processed.height,
          dominantColor: processed.dominantColor,
          hasAlpha: processed.hasAlpha,
          creditName: artistUnknown ? null : trimmedCreditName,
          creditUrl: trimmedCreditUrl || null,
          sourceLabel: sourceLabel.trim() || null,
          sourceUrl: sourceUrlMissing ? null : trimmedSourceUrl,
          sourceType,
          permissionNote: permissionNote.trim() || null,
        })
      );

      const res = await apiFetch("/api/admin/media", {
        method: "POST",
        body: form,
      });

      const data = (await res.json().catch(() => ({}))) as {
        deduped?: boolean;
        asset?: MediaAssetRecord;
        error?: string;
      };

      if (res.status === 409) {
        setError(
          data.error ||
            "This image was previously removed and cannot be re-uploaded."
        );
        return;
      }

      if (!res.ok || !data.asset) {
        setError(data.error || `Upload failed (HTTP ${res.status}).`);
        return;
      }

      if (data.asset.status === "pending") {
        updateMediaOverlay({ addPending: [data.asset.mediaId] });
      }

      const nextImg = buildMediaImageFromAsset(data.asset, {
        role,
        arc,
        ifRoute,
        alt,
        caption,
        spoilerLabel,
      });

      const notice = data.deduped
        ? `Reused existing asset ${data.asset.mediaId} (identical file already stored).`
        : `Uploaded ${data.asset.mediaId} (${data.asset.format.toUpperCase()}) — pending sync.`;
      onUploaded(nextImg, notice);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during upload.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) resetAndClose();
      }}
      title="Upload Image"
      description="Static images are resized to WebP in your browser. Animated GIFs (≤ 1.6 MB) keep their animation."
      maxWidth="3xl"
      contentClassName="max-h-[92vh]"
      bodyClassName="p-4 sm:p-6 overflow-y-auto ui-scrollbar space-y-4"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
          <div className="text-xs text-red-600 dark:text-red-400 break-words leading-snug">
            {error || ""}
          </div>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button type="button" variant="ghost" size="sm" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!processed || processing || submitting}
              onClick={handleSubmit}
            >
              {submitting ? "Uploading..." : "Upload & Attach"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Dropzone / File Preview */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
            dragOver
              ? "border-[var(--accent)] bg-[var(--accent-bg)]"
              : "border-[var(--border-strong)] bg-[var(--bg-elevated)]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {processed && previewUrl ? (
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div
                className="w-28 h-28 rounded-lg border border-[var(--border-subtle)] overflow-hidden shrink-0"
                style={{ backgroundColor: processed.dominantColor }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Upload preview"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="accent" size="xs" className="font-mono uppercase">
                    {processed.format}
                  </Badge>
                  <Badge variant="neutral" size="xs" className="font-mono">
                    {processed.width}×{processed.height}
                  </Badge>
                  <Badge variant="neutral" size="xs" className="font-mono">
                    Full {formatBytes(processed.full.size)}
                  </Badge>
                  <Badge variant="neutral" size="xs" className="font-mono">
                    Thumb {formatBytes(processed.thumb.size)}
                  </Badge>
                  <Badge variant="neutral" size="xs" className="font-mono">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-sm border border-white/30"
                      style={{ backgroundColor: processed.dominantColor }}
                    />
                    {processed.dominantColor}
                  </Badge>
                  {processed.hasAlpha && (
                    <Badge variant="neutral" size="xs" className="font-mono">
                      Alpha
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] font-mono text-[var(--text-faint)]">
                  SHA-256 prefix: {processed.previewHash}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose different file
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-5 gap-2 text-center">
              <p className="text-sm font-medium text-[var(--text-main)]">
                {processing ? "Processing image in browser..." : "Drop an image here or browse"}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                PNG, JPEG, WebP, or GIF (max 15 MB input; GIFs ≤ 1.6 MB)
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={processing}
                onClick={() => fileInputRef.current?.click()}
              >
                Select Image File
              </Button>
            </div>
          )}
        </div>

        {/* Attribution (Required) */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
          <div className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Attribution &amp; Source (Required)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Credit / Illustrator Name *
              </label>
              <input
                className={inputVariants({ size: "sm" })}
                value={artistUnknown ? "" : creditName}
                disabled={artistUnknown}
                onChange={(e) => setCreditName(e.target.value)}
                placeholder={artistUnknown ? "Marked as unknown (null)" : "e.g. Shinichirou Otsuka"}
              />
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={artistUnknown}
                  onChange={(e) => setArtistUnknown(e.target.checked)}
                />
                <span>Original artist unknown / not found</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Source URL *
              </label>
              <input
                className={inputVariants({ size: "sm", className: "font-mono" })}
                value={sourceUrlMissing ? "" : sourceUrl}
                disabled={sourceUrlMissing}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder={sourceUrlMissing ? "Marked as not found (null)" : "https://..."}
              />
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={sourceUrlMissing}
                  onChange={(e) => setSourceUrlMissing(e.target.checked)}
                />
                <span>Source URL not found</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Credit URL (optional)
              </label>
              <input
                className={inputVariants({ size: "sm", className: "font-mono" })}
                value={creditUrl}
                onChange={(e) => setCreditUrl(e.target.value)}
                placeholder="https://x.com/..."
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Source Label (optional)
              </label>
              <input
                className={inputVariants({ size: "sm" })}
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="e.g. LN Vol. 15 Color Insert"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Source Type
              </label>
              <select
                className={inputVariants({ size: "sm" })}
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as MediaSourceType)}
              >
                {SOURCE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                Permission Note (internal, optional)
              </label>
              <input
                className={inputVariants({ size: "sm" })}
                value={permissionNote}
                onChange={(e) => setPermissionNote(e.target.value)}
                placeholder="e.g. Artist granted repost permission"
              />
            </div>
          </div>
        </div>

        {/* Placement metadata */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
          <div className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Placement &amp; Spoiler Settings
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Role</label>
              <select
                className={inputVariants({ size: "sm" })}
                value={role}
                onChange={(e) => setRole(e.target.value as MediaRole)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Arc</label>
              <select
                className={inputVariants({ size: "sm" })}
                value={arc}
                onChange={(e) => setArc(e.target.value)}
              >
                {arcOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">
                IF Route (optional)
              </label>
              <select
                className={inputVariants({ size: "sm" })}
                value={ifRoute}
                onChange={(e) => setIfRoute(e.target.value)}
              >
                {ifRouteSelectOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <input
              className={inputVariants({ size: "sm" })}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              placeholder="Alt text (optional)"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Caption (optional)"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={spoilerLabel}
              onChange={(e) => setSpoilerLabel(e.target.value)}
              placeholder="Spoiler label (optional)"
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

function LibraryPickerModal({
  open,
  onClose,
  onPick,
  onAssetPatched,
  defaultRole,
  defaultArc,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (image: MediaImage, notice?: string) => void;
  onAssetPatched: (asset: MediaAssetRecord) => void;
  defaultRole: MediaRole;
  defaultArc: string;
}) {
  const { admin, apiBase, apiFetch, overlay, updateMediaOverlay } = useAdmin();
  const isOwner = admin?.role === "owner";

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState("");
  const [formatFilter, setFormatFilter] = useState("");

  const [items, setItems] = useState<MediaAssetRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCreditName, setEditCreditName] = useState("");
  const [editArtistUnknown, setEditArtistUnknown] = useState(false);
  const [editCreditUrl, setEditCreditUrl] = useState("");
  const [editSourceLabel, setEditSourceLabel] = useState("");
  const [editSourceUrl, setEditSourceUrl] = useState("");
  const [editSourceUrlMissing, setEditSourceUrlMissing] = useState(false);
  const [editSourceType, setEditSourceType] = useState<MediaSourceType>("other");
  const [editPermissionNote, setEditPermissionNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const pendingSet = useMemo(() => {
    const set = new Set(overlay.pendingMediaIds || []);
    for (const item of items) {
      if (item.status === "pending") set.add(item.mediaId);
    }
    return set;
  }, [overlay.pendingMediaIds, items]);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", "40");
      params.set("offset", "0");
      if (query.trim()) params.set("q", query.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (sourceTypeFilter) params.set("sourceType", sourceTypeFilter);
      if (formatFilter) params.set("format", formatFilter);

      const res = await apiFetch(`/api/admin/media?${params.toString()}`);
      const data = (await res.json().catch(() => ({}))) as {
        items?: MediaAssetRecord[];
        total?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || `Failed to load media library (HTTP ${res.status}).`);
        return;
      }
      setItems(data.items || []);
      setTotal(data.total ?? (data.items?.length || 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading media library.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, query, statusFilter, sourceTypeFilter, formatFilter]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      void loadAssets();
    }, 150);
    return () => clearTimeout(timer);
  }, [open, loadAssets]);

  const startEdit = (asset: MediaAssetRecord) => {
    setEditingId(asset.mediaId);
    setEditArtistUnknown(asset.creditName === null);
    setEditCreditName(asset.creditName || "");
    setEditCreditUrl(asset.creditUrl || "");
    setEditSourceLabel(asset.sourceLabel || "");
    setEditSourceUrlMissing(asset.sourceUrl === null);
    setEditSourceUrl(asset.sourceUrl || "");
    setEditSourceType(isValidSourceType(asset.sourceType) ? asset.sourceType : "other");
    setEditPermissionNote(asset.permissionNote || "");
    setError(null);
    setFeedback(null);
  };

  const saveEdit = async (mediaId: string) => {
    const trimmedCreditName = editCreditName.trim();
    if (!editArtistUnknown && !trimmedCreditName) {
      setError('Credit name is required unless "Original artist unknown" is checked.');
      return;
    }
    const trimmedSourceUrl = editSourceUrl.trim();
    if (!editSourceUrlMissing && !trimmedSourceUrl) {
      setError('Source URL is required unless "Source URL not found" is checked.');
      return;
    }
    if (!editSourceUrlMissing && !isValidHttpUrl(trimmedSourceUrl)) {
      setError("Source URL must be a valid http:// or https:// URL.");
      return;
    }
    const trimmedCreditUrl = editCreditUrl.trim();
    if (trimmedCreditUrl && !isValidHttpUrl(trimmedCreditUrl)) {
      setError("Credit URL must be a valid http:// or https:// URL.");
      return;
    }

    setSavingEdit(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/admin/media/${encodeURIComponent(mediaId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          creditName: editArtistUnknown ? null : trimmedCreditName,
          creditUrl: trimmedCreditUrl || null,
          sourceLabel: editSourceLabel.trim() || null,
          sourceUrl: editSourceUrlMissing ? null : trimmedSourceUrl,
          sourceType: editSourceType,
          permissionNote: editPermissionNote.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        asset?: MediaAssetRecord;
        propagation?: { updatedEntities: number };
        error?: string;
      };
      if (!res.ok || !data.asset) {
        setError(data.error || "Failed to update attribution.");
        return;
      }
      setItems((prev) => prev.map((it) => (it.mediaId === mediaId ? data.asset! : it)));
      onAssetPatched(data.asset);
      setEditingId(null);
      setFeedback(
        `Updated attribution for ${mediaId} (${data.propagation?.updatedEntities ?? 0} entities synced).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while updating attribution.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTakedown = async (asset: MediaAssetRecord) => {
    if (
      !window.confirm(
        `Remove asset ${asset.mediaId}? This clears its D1 blobs and marks it for physical deletion on next sync.`
      )
    ) {
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/admin/media/${encodeURIComponent(asset.mediaId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "removed" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        asset?: MediaAssetRecord;
        error?: string;
      };
      if (!res.ok || !data.asset) {
        setError(data.error || "Failed to remove asset.");
        return;
      }
      setItems((prev) => prev.map((it) => (it.mediaId === asset.mediaId ? data.asset! : it)));
      updateMediaOverlay({ addRemoved: [asset.mediaId] });
      setFeedback(`Removed asset ${asset.mediaId}. It will be purged from CDN on next sync.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while removing asset.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Media Library"
      description={`Reuse an existing deduplicated asset (${total} matching).${isOwner ? " Owners can edit global attribution or issue takedowns." : ""}`}
      maxWidth="4xl"
      contentClassName="lg:max-w-5xl overflow-visible"
      bodyClassName="p-4 sm:p-6 overflow-visible space-y-4"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
          <div className="text-xs break-words leading-snug">
            {error ? (
              <span className="text-red-600 dark:text-red-400">{error}</span>
            ) : feedback ? (
              <span className="text-[var(--verified-text)]">{feedback}</span>
            ) : null}
          </div>
          <Button type="button" variant="ghost" size="sm" className="shrink-0 self-end sm:self-auto" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {/* Filters kept outside scroll area so CustomSelect dropdowns do not clip */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center relative z-20">
        <div className="sm:col-span-5">
          <input
            className={inputVariants({ size: "sm" })}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search credit, source label, or mediaId..."
          />
        </div>
        <div className="sm:col-span-2">
          <CustomSelect
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_FILTER_OPTIONS}
            compact
          />
        </div>
        <div className="sm:col-span-3">
          <CustomSelect
            value={sourceTypeFilter}
            onChange={setSourceTypeFilter}
            options={LIBRARY_SOURCE_FILTER_OPTIONS}
            compact
          />
        </div>
        <div className="sm:col-span-2">
          <CustomSelect
            value={formatFilter}
            onChange={setFormatFilter}
            options={FORMAT_FILTER_OPTIONS}
            compact
          />
        </div>
      </div>

      {/* Results grid */}
      <div className="max-h-[55vh] overflow-y-auto ui-scrollbar pr-1">
        {loading ? (
          <p className="text-xs text-[var(--text-muted)] py-8 text-center">Loading assets...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-[var(--text-faint)] py-8 text-center">
            No matching media assets found.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((asset) => {
              const isDead = asset.status === "removed" || asset.status === "purged";
              const thumbUrl = isDead
                ? null
                : resolveImageUrl(
                    { mediaId: asset.mediaId, format: asset.format },
                    "thumb",
                    pendingSet,
                    apiBase
                  );
              const isEditing = editingId === asset.mediaId;

              return (
                <div
                  key={asset.mediaId}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex flex-col gap-2.5"
                >
                  <div className="flex gap-3 items-start">
                    <div
                      className="w-16 h-16 rounded-lg border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: asset.dominantColor || "var(--bg-elevated)" }}
                    >
                      {thumbUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={thumbUrl}
                          alt={asset.sourceLabel || asset.mediaId}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] font-mono text-[var(--text-faint)] uppercase">
                          {asset.status}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            asset.status === "synced"
                              ? "verified"
                              : asset.status === "pending"
                                ? "accent"
                                : "neutral"
                          }
                          size="xs"
                          className={`font-mono ${isDead ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : ""}`}
                        >
                          {asset.status === "pending" ? "Pending sync" : asset.status}
                        </Badge>
                        <Badge variant="neutral" size="xs" className="font-mono uppercase">
                          {asset.format}
                        </Badge>
                      </div>
                      <p className="text-[11px] font-mono text-[var(--text-faint)] truncate">
                        {asset.mediaId} · {asset.width}×{asset.height}
                      </p>
                      <p className="text-xs text-[var(--text-main)] truncate">
                        {asset.creditName ?? "Unknown artist"}
                      </p>
                      {asset.sourceLabel && (
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {asset.sourceLabel}
                        </p>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                      <input
                        className={inputVariants({ size: "sm" })}
                        value={editArtistUnknown ? "" : editCreditName}
                        disabled={editArtistUnknown}
                        onChange={(e) => setEditCreditName(e.target.value)}
                        placeholder={editArtistUnknown ? "Unknown (null)" : "Credit name *"}
                      />
                      <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editArtistUnknown}
                          onChange={(e) => setEditArtistUnknown(e.target.checked)}
                        />
                        <span>Original artist unknown / not found</span>
                      </label>
                      <input
                        className={inputVariants({ size: "sm", className: "font-mono" })}
                        value={editCreditUrl}
                        onChange={(e) => setEditCreditUrl(e.target.value)}
                        placeholder="Credit URL (optional)"
                      />
                      <input
                        className={inputVariants({ size: "sm" })}
                        value={editSourceLabel}
                        onChange={(e) => setEditSourceLabel(e.target.value)}
                        placeholder="Source label (optional)"
                      />
                      <input
                        className={inputVariants({ size: "sm", className: "font-mono" })}
                        value={editSourceUrlMissing ? "" : editSourceUrl}
                        disabled={editSourceUrlMissing}
                        onChange={(e) => setEditSourceUrl(e.target.value)}
                        placeholder={editSourceUrlMissing ? "Not found (null)" : "Source URL *"}
                      />
                      <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editSourceUrlMissing}
                          onChange={(e) => setEditSourceUrlMissing(e.target.checked)}
                        />
                        <span>Source URL not found</span>
                      </label>
                      <select
                        className={inputVariants({ size: "sm" })}
                        value={editSourceType}
                        onChange={(e) => setEditSourceType(e.target.value as MediaSourceType)}
                      >
                        {SOURCE_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        className={inputVariants({ size: "sm" })}
                        value={editPermissionNote}
                        onChange={(e) => setEditPermissionNote(e.target.value)}
                        placeholder="Permission note (internal)"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="xs"
                          disabled={savingEdit}
                          onClick={() => void saveEdit(asset.mediaId)}
                        >
                          {savingEdit ? "Saving..." : "Save & Propagate"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[var(--border-subtle)] mt-auto">
                      <Button
                        type="button"
                        variant="primary"
                        size="xs"
                        disabled={isDead}
                        onClick={() => {
                          if (asset.status === "pending") {
                            updateMediaOverlay({ addPending: [asset.mediaId] });
                          }
                          onPick(
                            buildMediaImageFromAsset(asset, {
                              role: defaultRole,
                              arc: defaultArc,
                            }),
                            `Attached existing asset ${asset.mediaId}.`
                          );
                          onClose();
                        }}
                      >
                        Use Asset
                      </Button>
                      {isOwner && (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => startEdit(asset)}
                          >
                            Edit Attribution
                          </Button>
                          {!isDead && (
                            <Button
                              type="button"
                              variant="danger"
                              size="xs"
                              onClick={() => void handleTakedown(asset)}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export interface MediaImageFieldProps {
  images: MediaImage[];
  onChange: (next: MediaImage[]) => void;
  arcOptions: SelectOption[];
  defaultRole?: MediaRole;
  defaultArc?: string;
  label?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  ifRouteOptions?: SelectOption[];
}

export function MediaImageField({
  images,
  onChange,
  arcOptions,
  defaultRole = "gallery",
  defaultArc = "general",
  label = "Images & Credits",
  collapsible = true,
  defaultOpen,
  ifRouteOptions,
}: MediaImageFieldProps) {
  const { apiBase, overlay } = useAdmin();
  const [open, setOpen] = useState(defaultOpen ?? images.length > 0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const pendingSet = useMemo(() => new Set(overlay.pendingMediaIds || []), [overlay.pendingMediaIds]);
  const removedSet = useMemo(() => new Set(overlay.removedMediaIds || []), [overlay.removedMediaIds]);

  const ifRouteSelectOptions = useMemo<SelectOption[]>(() => {
    const base = ifRouteOptions
      ? ifRouteOptions
      : IF_ROUTES.map((r) => ({ value: r.slug, label: r.name }));
    return [{ value: "", label: "None (Mainline)" }, ...base];
  }, [ifRouteOptions]);

  const updateAt = (idx: number, patch: Partial<MediaImage>) => {
    onChange(images.map((im, i) => (i === idx ? { ...im, ...patch } : im)));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    const copy = [...images];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const handleAttach = (img: MediaImage, msg?: string) => {
    setOpen(true);
    onChange([...images, img]);
    if (msg) setNotice(msg);
  };

  const handleAssetPatched = (asset: MediaAssetRecord) => {
    onChange(
      images.map((im) =>
        im.mediaId === asset.mediaId
          ? {
              ...im,
              creditName: asset.creditName ?? null,
              creditUrl: asset.creditUrl ?? null,
              sourceLabel: asset.sourceLabel ?? null,
              sourceUrl: asset.sourceUrl ?? null,
              sourceType: isValidSourceType(asset.sourceType) ? asset.sourceType : im.sourceType,
            }
          : im
      )
    );
  };

  const isVisible = !collapsible || open;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-main)]"
          >
            {label} ({images.length}) {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {label} ({images.length})
          </span>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="primary"
            size="xs"
            onClick={() => {
              setNotice(null);
              setUploadOpen(true);
            }}
          >
            + Upload Image
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              setNotice(null);
              setLibraryOpen(true);
            }}
          >
            Pick from Library
          </Button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-1.5 text-xs text-[var(--accent-text)]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-mono text-[11px] hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {isVisible && (
        <div className="space-y-3">
          {images.length === 0 ? (
            <p className="text-xs text-[var(--text-faint)]">
              No images attached yet. Upload a new image or reuse an existing asset from the library.
            </p>
          ) : (
            images.map((img, idx) => {
              const isManaged = Boolean(img.mediaId);
              const isRemoved = Boolean(img.mediaId && removedSet.has(img.mediaId));
              const isArtistUnknown = isManaged && img.creditName === null;
              const isSourceMissing = isManaged && img.sourceUrl === null;
              const previewSrc = isRemoved
                ? null
                : resolveImageUrl(img, "thumb", pendingSet, apiBase);
              const missingCredit = isManaged && !isArtistUnknown && !img.creditName?.trim();
              const missingSource = isManaged && !isSourceMissing && !img.sourceUrl?.trim();

              return (
                <div
                  key={img.mediaId ? `${img.mediaId}-${idx}` : `legacy-${idx}`}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-3"
                >
                  {/* Top row: status + actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ImageStatusBadge
                        img={img}
                        pendingSet={pendingSet}
                        removedSet={removedSet}
                      />
                      {isManaged && (
                        <Badge variant="neutral" size="xs" className="font-mono uppercase">
                          {img.format || "webp"}
                        </Badge>
                      )}
                      {isManaged && img.width && img.height && (
                        <Badge variant="neutral" size="xs" className="font-mono">
                          {img.width}×{img.height}
                        </Badge>
                      )}
                      {isManaged && (
                        <span className="text-[11px] font-mono text-[var(--text-faint)]">
                          {img.mediaId}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        aria-label="Move image up"
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={idx === images.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        aria-label="Move image down"
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => onChange(images.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>

                  {/* Preview with focal point + metadata */}
                  <div className="flex flex-col sm:flex-row gap-3 items-start">
                    <FocalPointPicker
                      src={previewSrc}
                      alt={img.alt || img.caption}
                      dominantColor={img.dominantColor}
                      focalPoint={img.focalPoint}
                      emptyLabel={isRemoved ? "Taken down / removed" : undefined}
                      onChange={(focalPoint) => updateAt(idx, { focalPoint })}
                    />

                    <div className="flex-1 min-w-0 w-full space-y-2.5">
                      {!isManaged && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Legacy External URL
                          </label>
                          <input
                            className={inputVariants({ size: "sm", className: "font-mono" })}
                            value={img.url || ""}
                            onChange={(e) => updateAt(idx, { url: e.target.value })}
                            placeholder="https://..."
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Role
                          </label>
                          <CustomSelect
                            value={isValidRole(img.role) ? img.role : "gallery"}
                            onChange={(v) => updateAt(idx, { role: v as MediaRole })}
                            options={ROLE_OPTIONS}
                            compact
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Source Type
                          </label>
                          <CustomSelect
                            value={isValidSourceType(img.sourceType) ? img.sourceType : "other"}
                            onChange={(v) => updateAt(idx, { sourceType: v as MediaSourceType })}
                            options={SOURCE_TYPE_OPTIONS}
                            compact
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Arc
                          </label>
                          <CustomSelect
                            value={img.arc || "general"}
                            onChange={(arc) => updateAt(idx, { arc })}
                            options={arcOptions}
                            compact
                            showSearch
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            IF Route (optional)
                          </label>
                          <CustomSelect
                            value={img.ifRoute || ""}
                            onChange={(val) => updateAt(idx, { ifRoute: val || undefined })}
                            options={ifRouteSelectOptions}
                            compact
                            showSearch
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          className={inputVariants({ size: "sm" })}
                          value={img.alt || ""}
                          onChange={(e) => updateAt(idx, { alt: e.target.value })}
                          placeholder="Alt text (optional)"
                        />
                        <input
                          className={inputVariants({ size: "sm" })}
                          value={img.caption || ""}
                          onChange={(e) => updateAt(idx, { caption: e.target.value })}
                          placeholder="Caption (optional)"
                        />
                        <input
                          className={inputVariants({ size: "sm" })}
                          value={img.spoilerLabel || ""}
                          onChange={(e) => updateAt(idx, { spoilerLabel: e.target.value })}
                          placeholder="Spoiler label (optional)"
                        />
                      </div>

                      {/* Attribution fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[var(--border-subtle)]">
                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Credit / Illustrator {isManaged ? "*" : "(optional)"}
                          </label>
                          <input
                            className={inputVariants({ size: "sm" })}
                            value={isArtistUnknown ? "" : img.creditName || ""}
                            disabled={isArtistUnknown}
                            onChange={(e) =>
                              updateAt(idx, {
                                creditName: isManaged
                                  ? e.target.value
                                  : e.target.value || undefined,
                              })
                            }
                            placeholder={
                              isArtistUnknown ? "Unknown (null)" : "Illustrator / artist name"
                            }
                          />
                          {isManaged && (
                            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isArtistUnknown}
                                onChange={(e) =>
                                  updateAt(idx, {
                                    creditName: e.target.checked ? null : "",
                                  })
                                }
                              />
                              <span>Original artist unknown / not found</span>
                            </label>
                          )}
                          {missingCredit && (
                            <p className="text-[11px] text-red-600 dark:text-red-400">
                              Required — enter a name or mark as unknown.
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-mono text-[var(--text-muted)]">
                            Source URL {isManaged ? "*" : "(optional)"}
                          </label>
                          <input
                            className={inputVariants({ size: "sm", className: "font-mono" })}
                            value={isSourceMissing ? "" : img.sourceUrl || ""}
                            disabled={isSourceMissing}
                            onChange={(e) =>
                              updateAt(idx, {
                                sourceUrl: isManaged
                                  ? e.target.value
                                  : e.target.value || undefined,
                              })
                            }
                            placeholder={isSourceMissing ? "Not found (null)" : "https://..."}
                          />
                          {isManaged && (
                            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isSourceMissing}
                                onChange={(e) =>
                                  updateAt(idx, {
                                    sourceUrl: e.target.checked ? null : "",
                                  })
                                }
                              />
                              <span>Source URL not found</span>
                            </label>
                          )}
                          {missingSource && (
                            <p className="text-[11px] text-red-600 dark:text-red-400">
                              Required — enter a URL or mark as not found.
                            </p>
                          )}
                        </div>

                        <input
                          className={inputVariants({ size: "sm", className: "font-mono" })}
                          value={img.creditUrl || ""}
                          onChange={(e) =>
                            updateAt(idx, {
                              creditUrl: e.target.value || (isManaged ? null : undefined),
                            })
                          }
                          placeholder="Credit URL (optional)"
                        />
                        <input
                          className={inputVariants({ size: "sm" })}
                          value={img.sourceLabel || ""}
                          onChange={(e) =>
                            updateAt(idx, {
                              sourceLabel: e.target.value || (isManaged ? null : undefined),
                            })
                          }
                          placeholder="Source label (e.g. LN Vol. 15)"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {uploadOpen && (
        <UploadMediaModal
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploaded={handleAttach}
          arcOptions={arcOptions}
          ifRouteSelectOptions={ifRouteSelectOptions}
          defaultRole={defaultRole}
          defaultArc={defaultArc}
        />
      )}

      {libraryOpen && (
        <LibraryPickerModal
          open={libraryOpen}
          onClose={() => setLibraryOpen(false)}
          onPick={handleAttach}
          onAssetPatched={handleAssetPatched}
          defaultRole={defaultRole}
          defaultArc={defaultArc}
        />
      )}
    </div>
  );
}
