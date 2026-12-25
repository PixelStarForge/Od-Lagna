"use client";

import React, { useMemo, useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import type { CharacterLoreItem, QnaSource } from "../../lib/schema";
import {
  POWER_SYSTEM_CATEGORIES,
  powerSystemCategorySchema,
  powerSystemEntrySchema,
  type PowerSystemArcItem,
  type PowerSystemCategoryOverview,
  type PowerSystemCategorySlug,
  type PowerSystemDetails,
  type PowerSystemEntry,
  type PowerSystemHolder,
  type PowerSystemHolderStatus,
  type PowerSystemImage,
  type PowerSystemSection,
} from "../../lib/power-system-schema";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Button, inputVariants } from "../ui";
import { LoreItemListEditor } from "./ExtraEditors";
import { TagPicker } from "./TagPicker";

type FrameComponent = React.ComponentType<{
  title: string;
  badge: string;
  headerBadgeExtra?: React.ReactNode;
  saving: boolean;
  onSave: () => void;
  onDelete?: () => void;
  leftFooterExtra?: React.ReactNode;
  disableSave?: boolean;
  statusMsg: string | null;
  children: React.ReactNode;
}>;

function slugifyId(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function SectionsListEditor({
  sections,
  onChange,
  arcOptions,
  label,
}: {
  sections: PowerSystemSection[];
  onChange: (next: PowerSystemSection[]) => void;
  arcOptions: SelectOption[];
  label: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {label} ({sections.length})
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() =>
            onChange([
              ...sections,
              {
                id: `sec-${Date.now().toString(36)}`,
                title: "",
                content: "",
                arc: "general",
              },
            ])
          }
        >
          + Add Section
        </Button>
      </div>
      {sections.map((sec, idx) => (
        <div
          key={sec.id || idx}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <div className="sm:col-span-6">
              <input
                className={inputVariants({ size: "sm" })}
                value={sec.title}
                onChange={(e) =>
                  onChange(
                    sections.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s))
                  )
                }
                placeholder="Section title"
              />
            </div>
            <div className="sm:col-span-4">
              <CustomSelect
                value={sec.arc}
                onChange={(arc) =>
                  onChange(sections.map((s, i) => (i === idx ? { ...s, arc } : s)))
                }
                options={arcOptions}
                showSearch
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onChange(sections.filter((_, i) => i !== idx))}
              >
                Remove
              </Button>
            </div>
          </div>
          <textarea
            rows={3}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            value={sec.content}
            onChange={(e) =>
              onChange(
                sections.map((s, i) => (i === idx ? { ...s, content: e.target.value } : s))
              )
            }
            placeholder="Lore / mechanics content..."
          />
        </div>
      ))}
    </div>
  );
}

function normalizeImageForSave(img: PowerSystemImage): PowerSystemImage {
  const cleanOpt = (v: string | null | undefined): string | null | undefined => {
    if (typeof v !== "string") return v;
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };
  return {
    ...img,
    url: cleanOpt(img.url) ?? undefined,
    creditName: img.mediaId ? img.creditName : cleanOpt(img.creditName),
    creditUrl: cleanOpt(img.creditUrl),
    sourceLabel: cleanOpt(img.sourceLabel),
    sourceUrl: img.mediaId ? img.sourceUrl : cleanOpt(img.sourceUrl),
  };
}

function ImagesListEditor({
  images,
  onChange,
  arcOptions,
}: {
  images: PowerSystemImage[];
  onChange: (next: PowerSystemImage[]) => void;
  arcOptions: SelectOption[];
}) {
  const [open, setOpen] = useState(images.length > 0);
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] cursor-pointer hover:text-[var(--text-main)]"
        >
          Images &amp; Credits ({images.length}) {open ? "▾" : "▸"}
        </button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => {
            setOpen(true);
            onChange([...images, { url: "", arc: "general" }]);
          }}
        >
          + Add Image
        </Button>
      </div>
      {open && (
        <div className="space-y-3">
          {images.length === 0 ? (
            <p className="text-xs text-[var(--text-faint)]">
              Image hosting/upload will be added later; URL, credit, and source fields added here are stored cleanly.
            </p>
          ) : (
            images.map((img, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.url || ""}
                    onChange={(e) =>
                      onChange(images.map((im, i) => (i === idx ? { ...im, url: e.target.value } : im)))
                    }
                    placeholder="Image URL (e.g. https://... or /images/...)"
                  />
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.caption || ""}
                    onChange={(e) =>
                      onChange(
                        images.map((im, i) => (i === idx ? { ...im, caption: e.target.value } : im))
                      )
                    }
                    placeholder="Caption (optional)"
                  />
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.creditName || ""}
                    onChange={(e) => {
                      const next = e.target.value.trim() ? e.target.value : img.mediaId ? null : undefined;
                      onChange(
                        images.map((im, i) => (i === idx ? { ...im, creditName: next } : im))
                      );
                    }}
                    placeholder="Credit / Illustrator name"
                  />
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.creditUrl || ""}
                    onChange={(e) => {
                      const next = e.target.value.trim() ? e.target.value : undefined;
                      onChange(
                        images.map((im, i) => (i === idx ? { ...im, creditUrl: next } : im))
                      );
                    }}
                    placeholder="Credit URL (optional)"
                  />
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.sourceLabel || ""}
                    onChange={(e) => {
                      const next = e.target.value.trim() ? e.target.value : undefined;
                      onChange(
                        images.map((im, i) => (i === idx ? { ...im, sourceLabel: next } : im))
                      );
                    }}
                    placeholder="Source label (e.g. LN Vol. 15)"
                  />
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={img.sourceUrl || ""}
                    onChange={(e) => {
                      const next = e.target.value.trim() ? e.target.value : img.mediaId ? null : undefined;
                      onChange(
                        images.map((im, i) => (i === idx ? { ...im, sourceUrl: next } : im))
                      );
                    }}
                    placeholder="Source URL (optional)"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="w-52">
                    <CustomSelect
                      value={img.arc || "general"}
                      onChange={(arc) =>
                        onChange(images.map((im, i) => (i === idx ? { ...im, arc } : im)))
                      }
                      options={arcOptions}
                      showSearch
                    />
                  </div>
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
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SourcesListEditor({
  sources,
  onChange,
}: {
  sources: QnaSource[];
  onChange: (next: QnaSource[]) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Sources ({sources.length})
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onChange([...sources, { type: "text", value: "" }])}
        >
          + Add Source
        </Button>
      </div>
      {sources.map((src, idx) => (
        <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <div className="sm:col-span-3">
            <select
              className={inputVariants({ size: "sm" })}
              value={src.type}
              onChange={(e) =>
                onChange(
                  sources.map((s, i) =>
                    i === idx ? { ...s, type: e.target.value as "url" | "text" } : s
                  )
                )
              }
            >
              <option value="text">Text</option>
              <option value="url">URL</option>
            </select>
          </div>
          <div className="sm:col-span-7">
            <input
              className={inputVariants({ size: "sm" })}
              value={src.value || ""}
              onChange={(e) =>
                onChange(sources.map((s, i) => (i === idx ? { ...s, value: e.target.value } : s)))
              }
              placeholder={src.type === "url" ? "https://..." : "Volume / Chapter / Q&A ref"}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            {sources.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onChange(sources.filter((_, i) => i !== idx))}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

const HOLDER_STATUS_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "former", label: "Former" },
  { value: "stolen", label: "Stolen / Transferred" },
  { value: "broken", label: "Broken / Severed" },
  { value: "temporary", label: "Temporary" },
  { value: "unknown", label: "Unknown" },
];

export function PowerSystemCategoryEditor({
  category,
  arcOptions,
  Frame,
}: {
  category: PowerSystemCategoryOverview;
  arcOptions: SelectOption[];
  Frame: FrameComponent;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor } = useAdmin();
  const [name, setName] = useState(category.name);
  const [shortDescription, setShortDescription] = useState(category.shortDescription);
  const [overviewSections, setOverviewSections] = useState<PowerSystemSection[]>(
    category.overviewSections || []
  );
  const [images, setImages] = useState<PowerSystemImage[]>(category.images || []);
  const [sources, setSources] = useState<QnaSource[]>(
    category.sources?.length ? category.sources : [{ type: "text", value: "" }]
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload: PowerSystemCategoryOverview = {
        slug: category.slug,
        name: name.trim(),
        shortDescription: shortDescription.trim(),
        arc: category.arc || "general",
        verified: Boolean(category.verified),
        overviewSections: overviewSections
          .map((s) => ({
            ...s,
            id: s.id.trim() || slugifyId(s.title) || `sec-${Date.now().toString(36)}`,
            title: s.title.trim(),
            content: s.content.trim(),
          }))
          .filter((s) => s.title && s.content),
        images: images.filter((i) => Boolean(i.mediaId || i.url?.trim())).map(normalizeImageForSave),
        sources: sources.filter((s) => (s.value || "").trim().length > 0),
      };

      const check = powerSystemCategorySchema.safeParse(payload);
      if (!check.success) {
        setStatusMsg(check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        return;
      }

      const res = await apiFetch(
        `/api/admin/power-system/category/${encodeURIComponent(category.slug)}`,
        { method: "PUT", body: JSON.stringify(check.data) }
      );
      const data = (await res.json().catch(() => ({}))) as {
        category?: PowerSystemCategoryOverview;
        error?: string;
      };
      if (!res.ok || !data.category) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "power_system_category", category: data.category });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={`Edit Category Overview: ${category.name}`}
      badge={`CATEGORY #${category.slug}`}
      saving={saving}
      onSave={handleSave}
      statusMsg={statusMsg}
    >
      <div className="space-y-1.5">
        <label className="text-xs font-mono uppercase text-[var(--text-muted)]">Title</label>
        <input
          className={inputVariants({ size: "md" })}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-mono uppercase text-[var(--text-muted)]">
          Short Description
        </label>
        <textarea
          rows={2}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
          value={shortDescription}
          onChange={(e) => setShortDescription(e.target.value)}
        />
      </div>

      <SectionsListEditor
        label="Overview & Mechanics Sections"
        sections={overviewSections}
        onChange={setOverviewSections}
        arcOptions={arcOptions}
      />

      <ImagesListEditor images={images} onChange={setImages} arcOptions={arcOptions} />

      <SourcesListEditor sources={sources} onChange={setSources} />
    </Frame>
  );
}

export function PowerSystemEntryEditor({
  entry,
  defaultCategory,
  arcOptions,
  Frame,
}: {
  entry?: PowerSystemEntry;
  defaultCategory?: PowerSystemCategorySlug;
  arcOptions: SelectOption[];
  Frame: FrameComponent;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor, configs } = useAdmin();
  const isCreate = !entry;

  const [category, setCategory] = useState<PowerSystemCategorySlug>(
    entry?.category || defaultCategory || "witch-factors"
  );
  const [id, setId] = useState(entry?.id || "");
  const [name, setName] = useState(entry?.name || "");
  const [japaneseName, setJapaneseName] = useState(entry?.japaneseName || "");
  const [arc, setArc] = useState(entry?.arc || "general");
  const [verified, setVerified] = useState(entry?.verified || false);
  const [summary, setSummary] = useState(entry?.summary || "");
  const [aliases, setAliases] = useState<CharacterLoreItem[]>(entry?.aliases || []);
  const [holders, setHolders] = useState<PowerSystemHolder[]>(entry?.holders || []);
  const [loreSections, setLoreSections] = useState<PowerSystemSection[]>(
    entry?.loreSections || []
  );
  const [details, setDetails] = useState<PowerSystemDetails>(entry?.details || {});
  const [relatedIdsText, setRelatedIdsText] = useState((entry?.relatedEntryIds || []).join(", "));
  const [topics, setTopics] = useState<string[]>(entry?.topics || []);
  const [images, setImages] = useState<PowerSystemImage[]>(entry?.images || []);
  const [sources, setSources] = useState<QnaSource[]>(
    entry?.sources?.length ? entry.sources : [{ type: "text", value: "" }]
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const categoryOptions = useMemo<SelectOption[]>(
    () => POWER_SYSTEM_CATEGORIES.map((c) => ({ value: c.slug, label: c.name })),
    []
  );

  const patchDetail = <K extends keyof PowerSystemDetails>(
    key: K,
    value: PowerSystemDetails[K]
  ) => {
    setDetails((prev) => ({ ...prev, [key]: value }));
  };

  const renderArcItemList = (
    field: "abilities" | "terms",
    label: string
  ) => {
    const items: PowerSystemArcItem[] = details[field] || [];
    return (
      <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono uppercase text-[var(--text-muted)]">
            {label} ({items.length})
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              patchDetail(field, [...items, { name: "", description: "", arc: "general" }])
            }
          >
            + Add
          </Button>
        </div>
        {items.map((item, idx) => (
          <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <input
              className={`${inputVariants({ size: "sm" })} sm:col-span-4`}
              value={item.name}
              onChange={(e) =>
                patchDetail(
                  field,
                  items.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                )
              }
              placeholder="Name / Clause"
            />
            <input
              className={`${inputVariants({ size: "sm" })} sm:col-span-4`}
              value={item.description || ""}
              onChange={(e) =>
                patchDetail(
                  field,
                  items.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                )
              }
              placeholder="Description"
            />
            <div className="sm:col-span-3">
              <CustomSelect
                value={item.arc}
                onChange={(a) =>
                  patchDetail(
                    field,
                    items.map((it, i) => (i === idx ? { ...it, arc: a } : it))
                  )
                }
                options={arcOptions}
                showSearch
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="sm:col-span-1"
              onClick={() =>
                patchDetail(
                  field,
                  items.filter((_, i) => i !== idx)
                )
              }
            >
              ✕
            </Button>
          </div>
        ))}
      </div>
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const resolvedId = (id.trim() || slugifyId(name)).toLowerCase();
      const cleanedDetails: PowerSystemDetails = {
        ...details,
        ...(details.abilities
          ? { abilities: details.abilities.filter((a) => a.name.trim().length > 0) }
          : {}),
        ...(details.terms
          ? { terms: details.terms.filter((t) => t.name.trim().length > 0) }
          : {}),
      };

      const payload: PowerSystemEntry = {
        id: resolvedId,
        category,
        name: name.trim(),
        ...(japaneseName.trim() ? { japaneseName: japaneseName.trim() } : {}),
        aliases: aliases.filter((a) => a.name.trim().length > 0),
        arc,
        summary: summary.trim(),
        loreSections: loreSections
          .map((s) => ({
            ...s,
            id: s.id.trim() || slugifyId(s.title) || `sec-${Date.now().toString(36)}`,
            title: s.title.trim(),
            content: s.content.trim(),
          }))
          .filter((s) => s.title && s.content),
        holders: holders
          .map((h) => ({
            ...h,
            characterId: h.characterId?.trim() || undefined,
            characterName: h.characterName.trim(),
            role: h.role?.trim() || undefined,
            abilityName: h.abilityName?.trim() || undefined,
            description: h.description?.trim() || undefined,
          }))
          .filter((h) => h.characterName.length > 0),
        details: cleanedDetails,
        relatedEntryIds: relatedIdsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        topics,
        images: images.filter((img) => Boolean(img.mediaId || img.url?.trim())).map(normalizeImageForSave),
        sources: sources.filter((s) => (s.value || "").trim().length > 0),
        verified,
      };

      const check = powerSystemEntrySchema.safeParse(payload);
      if (!check.success) {
        setStatusMsg(check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        return;
      }

      const res = await apiFetch(
        isCreate
          ? "/api/admin/power-system/entry"
          : `/api/admin/power-system/entry/${encodeURIComponent(entry!.id)}`,
        {
          method: isCreate ? "POST" : "PUT",
          body: JSON.stringify(check.data),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        entry?: PowerSystemEntry;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({
        type: "power_system_entry",
        edit: { deleted: false, entry: data.entry },
      });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entry) return;
    if (!window.confirm(`Soft-delete Power System entry "${entry.name}"?`)) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch(
        `/api/admin/power-system/entry/${encodeURIComponent(entry.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(d.error || "Delete failed");
        return;
      }
      applyLocalOverlay({
        type: "power_system_entry",
        edit: { deleted: true, entry },
      });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Create Power System Entry" : `Edit ${entry!.name}`}
      badge={isCreate ? "POWER SYSTEM NEW" : `POWER SYSTEM #${entry!.id}`}
      saving={saving}
      onSave={handleSave}
      onDelete={isCreate ? undefined : handleDelete}
      statusMsg={statusMsg}
    >
      {/* Core Identity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">Category</label>
          <CustomSelect
            value={category}
            onChange={(val) => setCategory(val as PowerSystemCategorySlug)}
            options={categoryOptions}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">Name</label>
          <input
            className={inputVariants({ size: "sm" })}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (isCreate && !id) {
                // Keep ID synchronized while creating until manually edited
              }
            }}
            placeholder="e.g. Authority of Greed"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">Slug ID</label>
          <input
            className={inputVariants({ size: "sm" })}
            value={id}
            disabled={!isCreate}
            onChange={(e) => setId(e.target.value)}
            placeholder={slugifyId(name) || "kebab-case-slug"}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">
            Japanese Name
          </label>
          <input
            className={inputVariants({ size: "sm" })}
            value={japaneseName}
            onChange={(e) => setJapaneseName(e.target.value)}
            placeholder="Optional JP title"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">
            Spoiler Arc
          </label>
          <CustomSelect value={arc} onChange={setArc} options={arcOptions} showSearch />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-mono uppercase text-[var(--text-muted)]">
            Related Entry IDs (comma-separated)
          </label>
          <input
            className={inputVariants({ size: "sm" })}
            value={relatedIdsText}
            onChange={(e) => setRelatedIdsText(e.target.value)}
            placeholder="e.g. dragon-sword-reid, great-spirit-puck"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
          />
          <span>Verified Primary Source</span>
        </label>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-mono uppercase text-[var(--text-muted)]">Summary</label>
        <textarea
          rows={3}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Concise summary shown on cards and top of entry..."
        />
      </div>

      {/* Category-Specific Details */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
          Category-Specific Details ({category})
        </span>

        {category === "witch-factors" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              className={inputVariants({ size: "sm" })}
              value={details.sin || ""}
              onChange={(e) => patchDetail("sin", e.target.value)}
              placeholder="Sin (e.g. Sloth, Greed, Envy)"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.factorOrigin || ""}
              onChange={(e) => patchDetail("factorOrigin", e.target.value)}
              placeholder="Factor Origin / Notes"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.compatibilityNotes || ""}
              onChange={(e) => patchDetail("compatibilityNotes", e.target.value)}
              placeholder="Compatibility / Drawbacks"
            />
          </div>
        )}

        {category === "divine-protections" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              className={inputVariants({ size: "sm" })}
              value={details.rarity || ""}
              onChange={(e) =>
                patchDetail(
                  "rarity",
                  (e.target.value || undefined) as PowerSystemDetails["rarity"]
                )
              }
            >
              <option value="">Rarity (optional)</option>
              <option value="unique">Unique</option>
              <option value="inherited">Inherited</option>
              <option value="common">Common</option>
              <option value="unknown">Unknown</option>
            </select>
            <input
              className={inputVariants({ size: "sm" })}
              value={details.grantConditions || ""}
              onChange={(e) => patchDetail("grantConditions", e.target.value)}
              placeholder="Grant / Transfer Conditions"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.mechanics || ""}
              onChange={(e) => patchDetail("mechanics", e.target.value)}
              placeholder="Core Mechanics"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.limitations || ""}
              onChange={(e) => patchDetail("limitations", e.target.value)}
              placeholder="Limitations"
            />
          </div>
        )}

        {category === "magic" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              className={inputVariants({ size: "sm" })}
              value={details.entryKind || ""}
              onChange={(e) => patchDetail("entryKind", e.target.value)}
              placeholder="Kind (element / spell / concept)"
            />
            <select
              className={inputVariants({ size: "sm" })}
              value={details.element || ""}
              onChange={(e) =>
                patchDetail(
                  "element",
                  (e.target.value || undefined) as PowerSystemDetails["element"]
                )
              }
            >
              <option value="">Element (optional)</option>
              <option value="fire">Fire</option>
              <option value="water">Water</option>
              <option value="wind">Wind</option>
              <option value="earth">Earth</option>
              <option value="yin">Yin</option>
              <option value="yang">Yang</option>
              <option value="mixed">Mixed</option>
              <option value="none">None</option>
            </select>
            <select
              className={inputVariants({ size: "sm" })}
              value={details.tier || ""}
              onChange={(e) =>
                patchDetail("tier", (e.target.value || undefined) as PowerSystemDetails["tier"])
              }
            >
              <option value="">Spell Tier (optional)</option>
              <option value="base">Base</option>
              <option value="el">El</option>
              <option value="ul">Ul</option>
              <option value="al">Al</option>
              <option value="forbidden">Forbidden</option>
              <option value="concept">Concept</option>
            </select>
            <input
              className={inputVariants({ size: "sm" })}
              value={details.manaCostOrGateNotes || ""}
              onChange={(e) => patchDetail("manaCostOrGateNotes", e.target.value)}
              placeholder="Mana / Gate notes"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.effects || ""}
              onChange={(e) => patchDetail("effects", e.target.value)}
              placeholder="Effects"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.counters || ""}
              onChange={(e) => patchDetail("counters", e.target.value)}
              placeholder="Counters / Limitations"
            />
          </div>
        )}

        {category === "spirits" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                className={inputVariants({ size: "sm" })}
                value={details.spiritRank || ""}
                onChange={(e) =>
                  patchDetail(
                    "spiritRank",
                    (e.target.value || undefined) as PowerSystemDetails["spiritRank"]
                  )
                }
              >
                <option value="">Spirit Rank</option>
                <option value="lesser">Lesser</option>
                <option value="quasi">Quasi</option>
                <option value="great">Great</option>
                <option value="artificial">Artificial</option>
                <option value="concept">Concept</option>
              </select>
              <select
                className={inputVariants({ size: "sm" })}
                value={details.element || ""}
                onChange={(e) =>
                  patchDetail(
                    "element",
                    (e.target.value || undefined) as PowerSystemDetails["element"]
                  )
                }
              >
                <option value="">Element</option>
                <option value="fire">Fire</option>
                <option value="water">Water</option>
                <option value="wind">Wind</option>
                <option value="earth">Earth</option>
                <option value="yin">Yin</option>
                <option value="yang">Yang</option>
                <option value="mixed">Mixed</option>
              </select>
              <input
                className={inputVariants({ size: "sm" })}
                value={details.trueFormOrOrigin || ""}
                onChange={(e) => patchDetail("trueFormOrOrigin", e.target.value)}
                placeholder="True Form / Origin"
              />
            </div>
            <input
              className={inputVariants({ size: "sm" })}
              value={details.contractTermsSummary || ""}
              onChange={(e) => patchDetail("contractTermsSummary", e.target.value)}
              placeholder="Contract Terms Summary"
            />
            {renderArcItemList("abilities", "Spirit Abilities")}
          </div>
        )}

        {category === "flow-method" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              className={inputVariants({ size: "sm" })}
              value={details.mechanism || ""}
              onChange={(e) => patchDetail("mechanism", e.target.value)}
              placeholder="Mechanism"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.requirements || ""}
              onChange={(e) => patchDetail("requirements", e.target.value)}
              placeholder="Requirements"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.physicalLimitsAndRisks || ""}
              onChange={(e) => patchDetail("physicalLimitsAndRisks", e.target.value)}
              placeholder="Limits & Risks"
            />
          </div>
        )}

        {category === "curses" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              className={inputVariants({ size: "sm" })}
              value={details.curseType || ""}
              onChange={(e) => patchDetail("curseType", e.target.value)}
              placeholder="Curse Type"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.activationCondition || ""}
              onChange={(e) => patchDetail("activationCondition", e.target.value)}
              placeholder="Activation Condition"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.effectsAndProgression || ""}
              onChange={(e) => patchDetail("effectsAndProgression", e.target.value)}
              placeholder="Effects & Progression"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.dispellingAndCounters || ""}
              onChange={(e) => patchDetail("dispellingAndCounters", e.target.value)}
              placeholder="Dispelling & Counters"
            />
          </div>
        )}

        {category === "contracts" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                className={inputVariants({ size: "sm" })}
                value={details.contractKind || ""}
                onChange={(e) =>
                  patchDetail(
                    "contractKind",
                    (e.target.value || undefined) as PowerSystemDetails["contractKind"]
                  )
                }
              >
                <option value="">Agreement Kind</option>
                <option value="spirit-contract">Spirit Contract</option>
                <option value="oath">Oath</option>
                <option value="covenant">Covenant</option>
                <option value="vow">Vow</option>
                <option value="concept">Concept</option>
              </select>
              <input
                className={inputVariants({ size: "sm" })}
                value={details.bindingMechanism || ""}
                onChange={(e) => patchDetail("bindingMechanism", e.target.value)}
                placeholder="Binding Mechanism"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={details.breakingConsequences || ""}
                onChange={(e) => patchDetail("breakingConsequences", e.target.value)}
                placeholder="Breaking Consequences"
              />
            </div>
            {renderArcItemList("terms", "Terms & Clauses")}
          </div>
        )}

        {category === "metias" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              className={inputVariants({ size: "sm" })}
              value={details.metiaType || ""}
              onChange={(e) => patchDetail("metiaType", e.target.value)}
              placeholder="Metia Type"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.powerSource || ""}
              onChange={(e) => patchDetail("powerSource", e.target.value)}
              placeholder="Power Source"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.function || ""}
              onChange={(e) => patchDetail("function", e.target.value)}
              placeholder="Function"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.limitationsAndSideEffects || ""}
              onChange={(e) => patchDetail("limitationsAndSideEffects", e.target.value)}
              placeholder="Limitations & Side Effects"
            />
          </div>
        )}

        {category === "enchanted-swords" && (
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(details.isTenSwordsOfPower)}
                onChange={(e) => patchDetail("isTenSwordsOfPower", e.target.checked)}
              />
              <span>One of the Ten Swords of Power</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                className={inputVariants({ size: "sm" })}
                value={details.forgerOrOrigin || ""}
                onChange={(e) => patchDetail("forgerOrOrigin", e.target.value)}
                placeholder="Forger / Origin"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={details.bladeTraits || ""}
                onChange={(e) => patchDetail("bladeTraits", e.target.value)}
                placeholder="Blade Traits"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={details.wielderRequirements || ""}
                onChange={(e) => patchDetail("wielderRequirements", e.target.value)}
                placeholder="Wielder Requirements"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={details.drawbacks || ""}
                onChange={(e) => patchDetail("drawbacks", e.target.value)}
                placeholder="Drawbacks"
              />
            </div>
          </div>
        )}

        {category === "techniques" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              className={inputVariants({ size: "sm" })}
              value={details.techniqueType || ""}
              onChange={(e) =>
                patchDetail(
                  "techniqueType",
                  (e.target.value || undefined) as PowerSystemDetails["techniqueType"]
                )
              }
            >
              <option value="">Technique Type</option>
              <option value="soul-marriage">Soul Marriage</option>
              <option value="shinobi-art">Shinobi Art</option>
              <option value="martial-art">Martial Art</option>
              <option value="bloodline-trait">Bloodline Trait</option>
              <option value="other">Other</option>
            </select>
            <input
              className={inputVariants({ size: "sm" })}
              value={details.originOrFaction || ""}
              onChange={(e) => patchDetail("originOrFaction", e.target.value)}
              placeholder="Origin / Faction"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.mechanics || ""}
              onChange={(e) => patchDetail("mechanics", e.target.value)}
              placeholder="Mechanics"
            />
            <input
              className={inputVariants({ size: "sm" })}
              value={details.conditionsAndCosts || ""}
              onChange={(e) => patchDetail("conditionsAndCosts", e.target.value)}
              placeholder="Conditions & Costs"
            />
          </div>
        )}
      </div>

      {/* Holders / Users / Wielders Repeater */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Linked Characters / Holders ({holders.length})
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              setHolders([
                ...holders,
                {
                  characterId: "",
                  characterName: "",
                  role: "",
                  abilityName: "",
                  status: "active",
                  description: "",
                  arc: "general",
                },
              ])
            }
          >
            + Add Holder
          </Button>
        </div>

        {holders.map((holder, idx) => (
          <div
            key={idx}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                className={inputVariants({ size: "sm" })}
                value={holder.characterName}
                onChange={(e) =>
                  setHolders(
                    holders.map((h, i) =>
                      i === idx ? { ...h, characterName: e.target.value } : h
                    )
                  )
                }
                placeholder="Character Name"
                list="ps-character-names"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={holder.characterId || ""}
                onChange={(e) =>
                  setHolders(
                    holders.map((h, i) =>
                      i === idx ? { ...h, characterId: e.target.value } : h
                    )
                  )
                }
                placeholder="Character slug ID (optional, e.g. natsuki-subaru)"
              />
              <input
                className={inputVariants({ size: "sm" })}
                value={holder.abilityName || ""}
                onChange={(e) =>
                  setHolders(
                    holders.map((h, i) =>
                      i === idx ? { ...h, abilityName: e.target.value } : h
                    )
                  )
                }
                placeholder="Unique manifestation / title (optional)"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                className={`${inputVariants({ size: "sm" })} sm:col-span-3`}
                value={holder.role || ""}
                onChange={(e) =>
                  setHolders(
                    holders.map((h, i) => (i === idx ? { ...h, role: e.target.value } : h))
                  )
                }
                placeholder="Role (Host, Wielder...)"
              />
              <div className="sm:col-span-3">
                <CustomSelect
                  value={holder.status}
                  onChange={(status) =>
                    setHolders(
                      holders.map((h, i) =>
                        i === idx
                          ? { ...h, status: status as PowerSystemHolderStatus }
                          : h
                      )
                    )
                  }
                  options={HOLDER_STATUS_OPTIONS}
                />
              </div>
              <div className="sm:col-span-4">
                <CustomSelect
                  value={holder.arc}
                  onChange={(a) =>
                    setHolders(
                      holders.map((h, i) => (i === idx ? { ...h, arc: a } : h))
                    )
                  }
                  options={arcOptions}
                  showSearch
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setHolders(holders.filter((_, i) => i !== idx))}
                >
                  Remove
                </Button>
              </div>
            </div>

            <input
              className={inputVariants({ size: "sm" })}
              value={holder.description || ""}
              onChange={(e) =>
                setHolders(
                  holders.map((h, i) =>
                    i === idx ? { ...h, description: e.target.value } : h
                  )
                )
              }
              placeholder="Holder-specific notes / manifestation details..."
            />
          </div>
        ))}
        <datalist id="ps-character-names">
          {configs.characters.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>

      <LoreItemListEditor
        label="Aliases"
        items={aliases}
        onChange={setAliases}
        arcOptions={arcOptions}
      />

      <SectionsListEditor
        label="Detailed Lore & Mechanics Sections"
        sections={loreSections}
        onChange={setLoreSections}
        arcOptions={arcOptions}
      />

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
        <TagPicker
          label="Related Archive Topics"
          values={topics}
          onChange={setTopics}
          knownTags={configs.topics}
          sourceText={`${name} ${summary}`}
          placeholder="Type to search or add topic..."
        />
      </div>

      <ImagesListEditor images={images} onChange={setImages} arcOptions={arcOptions} />

      <SourcesListEditor sources={sources} onChange={setSources} />
    </Frame>
  );
}
