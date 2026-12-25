"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useAdmin, type EditorTarget } from "../../lib/admin-auth";
import { CANON_ARCS, IF_ROUTES } from "../../lib/arc-utils";
import { getIncomingRelationships } from "../../lib/relationship-utils";
import type {
  AuthorComment,
  CharacterDetail,
  CharacterLoreItem,
  CharacterRelationship,
  EpisodeCommentary,
  IfRouteConfig,
  MediaImage,
  SupplementEntry,
  TwitterShortStory,
} from "../../lib/schema";
import type { CharacterStarRecord, ConstellationRecord, StarRecord } from "../../lib/constellation-schema";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Badge, Button, inputVariants } from "../ui";
import { MediaImageField, normalizeMediaImagesForSave } from "./MediaImageField";
import { RelationshipEditorSection } from "./RelationshipEditorSection";
import { TagPicker } from "./TagPicker";

export function LoreItemListEditor({
  label,
  items,
  onChange,
  arcOptions,
  disabledReason,
}: {
  label: string;
  items: CharacterLoreItem[];
  onChange: (next: CharacterLoreItem[]) => void;
  arcOptions: SelectOption[];
  disabledReason?: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {label} ({items.length})
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={Boolean(disabledReason)}
          onClick={() => onChange([...items, { name: "", arc: "general" }])}
        >
          + Add
        </Button>
      </div>
      {disabledReason && (
        <p className="text-[11px] text-[var(--text-faint)]">{disabledReason}</p>
      )}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <div className="sm:col-span-6">
                <input
                  className={inputVariants({ size: "sm" })}
                  value={item.name}
                  placeholder="Name / title"
                  onChange={(e) =>
                    onChange(
                      items.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                    )
                  }
                />
              </div>
              <div className="sm:col-span-5">
                <CustomSelect
                  value={item.arc}
                  onChange={(v) =>
                    onChange(items.map((x, i) => (i === idx ? { ...x, arc: v } : x)))
                  }
                  options={arcOptions}
                  compact
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onChange(items.filter((_, i) => i !== idx))}
                >
                  ×
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CharacterEditor({
  entry,
  arcOptions,
  Frame,
}: {
  entry?: CharacterDetail;
  arcOptions: SelectOption[];
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    onDelete?: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor, openEditor } = useAdmin();
  const isCreate = !entry;

  const [id, setId] = useState(entry?.id || "");
  const [name, setName] = useState(entry?.name || "");
  const [japaneseName, setJapaneseName] = useState(entry?.japaneseName || "");
  const [arc, setArc] = useState(entry?.arc || "arc-1");
  const [gender, setGender] = useState(entry?.gender || "");
  const [age, setAge] = useState(entry?.age || "");
  const [race, setRace] = useState(entry?.race || "");
  const [birthday, setBirthday] = useState(entry?.birthday || "");
  const [link, setLink] = useState(entry?.link || "");
  const [image, setImage] = useState(entry?.image || "");
  const [images, setImages] = useState<MediaImage[]>(entry?.images || []);
  const [description, setDescription] = useState(entry?.description || "");
  const [affiliation, setAffiliation] = useState<string[]>(entry?.affiliation || []);
  const [aliases, setAliases] = useState<CharacterLoreItem[]>(entry?.aliases || []);
  const [divineProtections, setDivineProtections] = useState<CharacterLoreItem[]>(
    entry?.divineProtections || []
  );
  const [authorities, setAuthorities] = useState<CharacterLoreItem[]>(entry?.authorities || []);
  const [relationships, setRelationships] = useState<CharacterRelationship[]>(
    entry?.relationships || []
  );
  const [allCharacters, setAllCharacters] = useState<CharacterDetail[]>([]);
  const [charsLoadError, setCharsLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/characters")
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as { entries?: CharacterDetail[] };
      })
      .then((data) => {
        if (active && data?.entries) {
          setAllCharacters(data.entries);
          setCharsLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setCharsLoadError(err instanceof Error ? err.message : "Failed to load characters");
        }
      });
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const canonArcOptions = useMemo<SelectOption[]>(
    () => [
      { value: "general", label: "General / No Spoilers" },
      ...CANON_ARCS.map((a) => ({ value: a.slug, label: `${a.slug.toUpperCase()} · ${a.name}` })),
    ],
    []
  );

  const entryId = entry?.id;
  const incomingRefs = useMemo(
    () => (entryId ? getIncomingRelationships(entryId, allCharacters) : []),
    [entryId, allCharacters]
  );

  const handleJumpToCharacter = (targetId: string) => {
    const found = allCharacters.find((c) => c.id === targetId);
    if (!found) return;
    const isDirty =
      JSON.stringify(relationships) !== JSON.stringify(entry?.relationships ?? []) ||
      name !== (entry?.name ?? "") ||
      description !== (entry?.description ?? "");
    if (isDirty && !window.confirm(`Switch to editing "${found.name}"? Unsaved changes to this character will be discarded.`)) {
      return;
    }
    openEditor({ type: "character", entry: found });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const cleanLore = (arr: CharacterLoreItem[]) =>
        arr.map((x) => ({ name: x.name.trim(), arc: x.arc })).filter((x) => x.name.length > 0);
      const dp = cleanLore(divineProtections);
      const auth = cleanLore(authorities);
      const payload = {
        id: id.trim(),
        name: name.trim(),
        arc,
        ...(japaneseName.trim() ? { japaneseName: japaneseName.trim() } : {}),
        ...(gender.trim() ? { gender: gender.trim() } : {}),
        ...(age.trim() ? { age: age.trim() } : {}),
        ...(race.trim() ? { race: race.trim() } : {}),
        ...(birthday.trim() ? { birthday: birthday.trim() } : {}),
        ...(link.trim() ? { link: link.trim() } : {}),
        ...(image.trim() ? { image: image.trim() } : {}),
        images: normalizeMediaImagesForSave(images),
        description,
        affiliation,
        aliases: cleanLore(aliases),
        ...(dp.length > 0 ? { divineProtections: dp } : {}),
        ...(auth.length > 0 ? { authorities: auth } : {}),
        ...(relationships.length > 0 ? { relationships } : {}),
      };
      const path = isCreate
        ? "/api/admin/characters"
        : `/api/admin/characters/${encodeURIComponent(entry.id)}`;
      const res = await apiFetch(path, {
        method: isCreate ? "POST" : "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        entry?: CharacterDetail;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "character", edit: { deleted: false, entry: data.entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entry) return;
    const warning =
      incomingRefs.length > 0
        ? `\n\nWarning: ${incomingRefs.length} character(s) link to "${entry.name}" (${incomingRefs
            .map((r) => r.sourceName)
            .join(", ")}). Deleting will leave dangling references until those characters are updated.`
        : "";
    if (!window.confirm(`Soft-delete character "${entry.name}"?${warning}`)) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/characters/${encodeURIComponent(entry.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(d.error || "Delete failed");
        return;
      }
      applyLocalOverlay({ type: "character", edit: { deleted: true, entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Create Character" : `Edit ${entry.name}`}
      badge={`CHARACTER ${id ? `#${id}` : "NEW"}`}
      saving={saving}
      onSave={handleSave}
      onDelete={isCreate ? undefined : handleDelete}
      statusMsg={statusMsg}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Name
              </label>
              <input className={inputVariants({ size: "md" })} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Japanese Name
              </label>
              <input className={inputVariants({ size: "md" })} value={japaneseName} onChange={(e) => setJapaneseName(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Description / Biography
            </label>
            <textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <LoreItemListEditor label="Aliases" items={aliases} onChange={setAliases} arcOptions={arcOptions} />
          <LoreItemListEditor
            label="Divine Protections"
            items={divineProtections}
            onChange={setDivineProtections}
            arcOptions={arcOptions}
            disabledReason={authorities.length > 0 ? "Clear Authorities first (mutually exclusive schema rule)." : undefined}
          />
          <LoreItemListEditor
            label="Authorities"
            items={authorities}
            onChange={setAuthorities}
            arcOptions={arcOptions}
            disabledReason={divineProtections.length > 0 ? "Clear Divine Protections first (mutually exclusive schema rule)." : undefined}
          />
          <MediaImageField
            label="Character Images & Portraits"
            images={images}
            onChange={setImages}
            arcOptions={arcOptions}
            defaultRole="portrait"
            defaultArc={arc}
          />
          <RelationshipEditorSection
            currentCharacterId={id.trim() || entry?.id || ""}
            relationships={relationships}
            onChange={setRelationships}
            allCharacters={allCharacters}
            charactersLoadError={charsLoadError}
            incoming={incomingRefs}
            canonArcOptions={canonArcOptions}
            ifRoutes={IF_ROUTES}
            onEditCharacter={handleJumpToCharacter}
          />
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Character ID (auto if blank)
              </label>
              <input
                className={inputVariants({ size: "sm" })}
                value={id}
                onChange={(e) => setId(e.target.value)}
                disabled={!isCreate}
                placeholder="Auto-slugged from name"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Debut Arc
              </label>
              <CustomSelect value={arc} onChange={setArc} options={arcOptions} compact showSearch />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Gender</label>
              <input className={inputVariants({ size: "sm" })} value={gender} onChange={(e) => setGender(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Age</label>
              <input className={inputVariants({ size: "sm" })} value={age} onChange={(e) => setAge(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Race</label>
              <input className={inputVariants({ size: "sm" })} value={race} onChange={(e) => setRace(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Birthday</label>
              <input className={inputVariants({ size: "sm" })} value={birthday} onChange={(e) => setBirthday(e.target.value)} />
            </div>
            <div className="col-span-2 space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">External Wiki URL</label>
              <input className={inputVariants({ size: "sm", className: "font-mono" })} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://rezero.fandom.com/..." />
            </div>
            <div className="col-span-2 space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Legacy Portrait Image URL (optional fallback)</label>
              <div className="flex items-center gap-2">
                {image.trim() && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={image.trim()}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover object-center border border-[var(--border-strong)] shrink-0 bg-[var(--bg-surface)]"
                  />
                )}
                <input
                  className={inputVariants({ size: "sm", className: "font-mono flex-1 min-w-0" })}
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="https://static.wikia.nocookie.net/..."
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <TagPicker
              label="Affiliations"
              values={affiliation}
              onChange={setAffiliation}
              knownTags={["Emilia Camp", "Crusch Camp", "Priscilla Camp", "Anastasia Camp", "Felt Camp", "Witch Cult", "Vollachia Empire", "Lugunica"]}
              sourceText={description}
              placeholder="Add camp or faction..."
            />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export function AnimeCommentEditor({
  episode,
  comment,
  Frame,
}: {
  episode: EpisodeCommentary;
  comment?: AuthorComment;
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    onDelete?: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor, configs } = useAdmin();
  const isCreate = !comment;
  const maxCommentId = episode.comments.reduce((acc, c) => Math.max(acc, c.id), 0);

  const [commentText, setCommentText] = useState(comment?.text || "");
  const [source, setSource] = useState(comment?.source || "");
  const [characters, setCharacters] = useState<string[]>(comment?.characters || []);
  const [topics, setTopics] = useState<string[]>(comment?.topics || []);
  const [epTitleEn, setEpTitleEn] = useState(episode.title.en);
  const [epAirDate, setEpAirDate] = useState(episode.airDate || "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const saveEpisode = async (nextComments: AuthorComment[]) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const nextEp: EpisodeCommentary = {
        ...episode,
        title: { ...episode.title, en: epTitleEn.trim() || episode.title.en },
        airDate: epAirDate.trim(),
        comments: nextComments,
      };
      const res = await apiFetch(
        `/api/admin/anime/${encodeURIComponent(episode.seasonId)}/${episode.episodeNumber}`,
        { method: "PUT", body: JSON.stringify(nextEp) }
      );
      const data = (await res.json().catch(() => ({}))) as {
        entry?: EpisodeCommentary;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "anime_episode", edit: { deleted: false, entry: data.entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    const updatedItem: AuthorComment = {
      id: comment?.id ?? maxCommentId + 1,
      text: commentText,
      source: source.trim(),
      characters,
      topics,
    };
    const nextComments = isCreate
      ? [...episode.comments, updatedItem]
      : episode.comments.map((c) => (c.id === comment.id ? updatedItem : c));
    return saveEpisode(nextComments);
  };

  const handleDelete = () => {
    if (!comment || !window.confirm(`Remove comment #${comment.id} from Episode ${episode.episodeNumber}?`)) {
      return;
    }
    return saveEpisode(episode.comments.filter((c) => c.id !== comment.id));
  };

  return (
    <Frame
      title={isCreate ? `Add Episode ${episode.episodeNumber} Comment` : `Edit Comment #${comment.id}`}
      badge={`${episode.seasonId.toUpperCase()} · EP ${episode.episodeNumber}`}
      saving={saving}
      onSave={handleSave}
      onDelete={isCreate ? undefined : handleDelete}
      statusMsg={statusMsg}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        <div className="lg:col-span-7 space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Live-Tweet / Author Comment Text
            </label>
            <textarea
              rows={7}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Source URL / Attribution
            </label>
            <input
              className={inputVariants({ size: "md", className: "font-mono" })}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="https://twitter.com/nezumiironyanko/..."
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Episode Metadata
            </span>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Episode Title (EN)</label>
              <input className={inputVariants({ size: "sm" })} value={epTitleEn} onChange={(e) => setEpTitleEn(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Air Date</label>
              <input className={inputVariants({ size: "sm" })} value={epAirDate} onChange={(e) => setEpAirDate(e.target.value)} placeholder="YYYY-MM-DD" />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
            <TagPicker
              label="Characters"
              values={characters}
              onChange={setCharacters}
              knownTags={configs.characters}
              sourceText={commentText}
              placeholder="Search or add character..."
            />
            <TagPicker
              label="Topics"
              values={topics}
              onChange={setTopics}
              knownTags={configs.topics}
              sourceText={commentText}
              placeholder="Search or add topic..."
            />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export function TwitterStoryEditor({
  entry,
  arcOptions,
  Frame,
}: {
  entry?: TwitterShortStory;
  arcOptions: SelectOption[];
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    onDelete?: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor, configs } = useAdmin();
  const isCreate = !entry;

  const [id, setId] = useState(entry?.id || "");
  const [title, setTitle] = useState(entry?.title || "");
  const [story, setStory] = useState(entry?.story || "");
  const [author, setAuthor] = useState(entry?.author || "Tappei Nagatsuki");
  const [arc, setArc] = useState(entry?.arc || "general");
  const [date, setDate] = useState(entry?.date || new Date().toISOString().slice(0, 10));
  const [urlsText, setUrlsText] = useState((entry?.urls?.length ? entry.urls : entry?.url ? [entry.url] : [""]).join("\n"));
  const [characters, setCharacters] = useState<string[]>(entry?.characters || []);
  const [verified, setVerified] = useState(entry?.verified ?? true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const urls = urlsText.split("\n").map((u) => u.trim()).filter(Boolean);
      const payload = {
        ...(id.trim() ? { id: id.trim() } : {}),
        ...(title.trim() ? { title: title.trim() } : {}),
        story,
        author: author.trim() || "Tappei Nagatsuki",
        arc,
        date: date.trim(),
        url: urls[0] || "",
        urls,
        characters,
        verified,
      };
      const path = isCreate
        ? "/api/admin/twitter-stories"
        : `/api/admin/twitter-stories/${encodeURIComponent(entry.id)}`;
      const res = await apiFetch(path, {
        method: isCreate ? "POST" : "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        entry?: TwitterShortStory;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "twitter_story", edit: { deleted: false, entry: data.entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entry || !window.confirm(`Soft-delete Twitter Short Story "${entry.id}"?`)) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/twitter-stories/${encodeURIComponent(entry.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(d.error || "Delete failed");
        return;
      }
      applyLocalOverlay({ type: "twitter_story", edit: { deleted: true, entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Create Twitter Short Story" : `Edit ${entry.id}`}
      badge={id || "AUTO TSS-ID"}
      saving={saving}
      onSave={handleSave}
      onDelete={isCreate ? undefined : handleDelete}
      statusMsg={statusMsg}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        <div className="lg:col-span-7 space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Title (optional)
            </label>
            <input className={inputVariants({ size: "md" })} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Story Text
            </label>
            <textarea
              rows={9}
              value={story}
              onChange={(e) => setStory(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">ID (TSS-XXXX)</label>
                <input className={inputVariants({ size: "sm" })} value={id} onChange={(e) => setId(e.target.value)} disabled={!isCreate} placeholder="Auto-assigned" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Date</label>
                <input className={inputVariants({ size: "sm" })} value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Arc</label>
              <CustomSelect value={arc} onChange={setArc} options={arcOptions} compact showSearch />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Author</label>
              <input className={inputVariants({ size: "sm" })} value={author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer pt-1">
              <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
              <span>Verified Primary Source</span>
            </label>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Tweet URLs (one per line)
            </label>
            <textarea
              rows={3}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <TagPicker label="Characters" values={characters} onChange={setCharacters} knownTags={configs.characters} sourceText={story} placeholder="Search or add character..." />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export function SupplementEditor({
  storySlug,
  entry,
  Frame,
}: {
  storySlug: string;
  entry?: SupplementEntry;
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    onDelete?: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor } = useAdmin();
  const isCreate = !entry;
  const [id, setId] = useState(
    () => entry?.id || `${storySlug}-${Date.now().toString().slice(-4)}`
  );
  const [title, setTitle] = useState(entry?.title || "");
  const [content, setContent] = useState(entry?.content || "");
  const [date, setDate] = useState(entry?.date || "");
  const [sourceType, setSourceType] = useState<"url" | "text">(entry?.source?.type || "url");
  const [sourceVal, setSourceVal] = useState(entry?.source?.value || "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload: SupplementEntry = {
        id: id.trim(),
        title: title.trim(),
        content,
        source: { type: sourceType, value: sourceVal.trim() },
        ...(date.trim() ? { date: date.trim() } : {}),
      };
      const path = isCreate
        ? `/api/admin/supplements/${encodeURIComponent(storySlug)}`
        : `/api/admin/supplements/${encodeURIComponent(storySlug)}/${encodeURIComponent(entry.id)}`;
      const res = await apiFetch(path, {
        method: isCreate ? "POST" : "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        entry?: SupplementEntry;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "supplement", storySlug, edit: { deleted: false, entry: data.entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entry || !window.confirm(`Soft-delete supplement "${entry.title}"?`)) return;
    setSaving(true);
    try {
      const res = await apiFetch(
        `/api/admin/supplements/${encodeURIComponent(storySlug)}/${encodeURIComponent(entry.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(d.error || "Delete failed");
        return;
      }
      applyLocalOverlay({ type: "supplement", storySlug, edit: { deleted: true, entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Add Supplement Note" : "Edit Supplement Note"}
      badge={`${storySlug} · ${id}`}
      saving={saving}
      onSave={handleSave}
      onDelete={isCreate ? undefined : handleDelete}
      statusMsg={statusMsg}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Title</label>
            <input className={inputVariants({ size: "md" })} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">ID</label>
            <input className={inputVariants({ size: "md" })} value={id} onChange={(e) => setId(e.target.value)} disabled={!isCreate} />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Content</label>
          <textarea
            rows={8}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-[var(--text-muted)]">Source Type</label>
            <div className="flex gap-2">
              {(["url", "text"] as const).map((t) => (
                <Badge
                  key={t}
                  variant={sourceType === t ? "accent" : "neutral"}
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setSourceType(t)}
                >
                  {t.toUpperCase()}
                </Badge>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-[var(--text-muted)]">Source Value</label>
            <input className={inputVariants({ size: "sm", className: "font-mono" })} value={sourceVal} onChange={(e) => setSourceVal(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-[var(--text-muted)]">Date</label>
            <input className={inputVariants({ size: "sm" })} value={date} onChange={(e) => setDate(e.target.value)} placeholder="YYYY-MM-DD" />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export function StoryEditor({
  entry,
  Frame,
}: {
  entry?: IfRouteConfig;
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor } = useAdmin();
  const isCreate = !entry;
  const [slug, setSlug] = useState(entry?.slug || "");
  const [name, setName] = useState(entry?.name || "");
  const [storyType, setStoryType] = useState<"if" | "side-story">(entry?.type ?? "if");
  const [timeline, setTimeline] = useState(entry?.timeline || "");
  const [divergesFrom, setDivergesFrom] = useState(entry?.divergesFrom || "");
  const [datePublished, setDatePublished] = useState(entry?.datePublished || "");
  const [description, setDescription] = useState(entry?.description || "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    const cleanSlug =
      slug.trim() ||
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    if (!cleanSlug || !name.trim()) {
      setStatusMsg("Story name and slug are required.");
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload: IfRouteConfig = {
        ...(entry || {}),
        slug: cleanSlug,
        name: name.trim(),
        type: storyType,
        timeline: timeline.trim() || null,
        divergesFrom: divergesFrom.trim() || null,
        ...(datePublished.trim() ? { datePublished: datePublished.trim() } : {}),
        description,
      };
      const res = await apiFetch(`/api/admin/stories/${encodeURIComponent(cleanSlug)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { entry?: IfRouteConfig; error?: string };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay({ type: "story", edit: { deleted: false, entry: data.entry } });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Create IF / Side Story" : `Edit ${entry.name}`}
      badge={`STORY · ${slug || "NEW"}`}
      saving={saving}
      onSave={handleSave}
      statusMsg={statusMsg}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Story Name</label>
            <input className={inputVariants({ size: "md" })} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Slug (auto if blank)</label>
            <input className={inputVariants({ size: "md" })} value={slug} onChange={(e) => setSlug(e.target.value)} disabled={!isCreate} placeholder="e.g. if-pride" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Category</label>
            <div className="flex gap-2">
              {(["if", "side-story"] as const).map((t) => (
                <Badge
                  key={t}
                  variant={storyType === t ? "accent" : "neutral"}
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setStoryType(t)}
                >
                  {t === "if" ? "IF Route" : "Side Story"}
                </Badge>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Date Published</label>
            <input className={inputVariants({ size: "md" })} value={datePublished} onChange={(e) => setDatePublished(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Timeline Placement</label>
            <input className={inputVariants({ size: "sm" })} value={timeline} onChange={(e) => setTimeline(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Diverges From (arc slug)</label>
            <input className={inputVariants({ size: "sm" })} value={divergesFrom} onChange={(e) => setDivergesFrom(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">Premise &amp; Overview</label>
          <textarea
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed"
          />
        </div>
      </div>
    </Frame>
  );
}

export function ConstellationStarEditor({
  star,
  characterStar,
  defaultConstellationId,
  arcOptions,
  Frame,
}: {
  star?: StarRecord;
  characterStar?: CharacterStarRecord | null;
  defaultConstellationId?: string;
  arcOptions: SelectOption[];
  Frame: React.ComponentType<{
    title: string;
    badge: string;
    saving: boolean;
    onSave: () => void;
    statusMsg: string | null;
    children: React.ReactNode;
  }>;
}) {
  const { apiFetch, applyLocalOverlay, closeEditor } = useAdmin();
  const isCreate = !star;
  const [starId, setStarId] = useState(star?.id || "");
  const [constellationId, setConstellationId] = useState(
    star?.constellationId || defaultConstellationId || "ori"
  );
  const [starName, setStarName] = useState(star?.name || "");
  const [bayer, setBayer] = useState(star?.bayer || "");
  const [ra, setRa] = useState(star ? String(star.ra) : "0");
  const [dec, setDec] = useState(star ? String(star.dec) : "0");
  const [mag, setMag] = useState(star ? String(star.magnitude) : "1.0");
  const [spectralClass, setSpectralClass] = useState(star?.spectralClass || "G2V");
  const [distanceLy, setDistanceLy] = useState(star ? String(star.distanceLy) : "100");

  const [csEnabled, setCsEnabled] = useState(Boolean(characterStar));
  const [charId, setCharId] = useState(characterStar?.characterId || "");
  const [charName, setCharName] = useState(characterStar?.characterName || "");
  const [arc, setArc] = useState(characterStar?.arc || "general");
  const [affiliation, setAffiliation] = useState(characterStar?.affiliation || "");
  const [loreTitle, setLoreTitle] = useState(characterStar?.loreTitle || "");
  const [loreDescription, setLoreDescription] = useState(characterStar?.loreDescription || "");
  const [pageUrl, setPageUrl] = useState(characterStar?.characterPageUrl || "/characters");

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    const cleanStarId =
      starId.trim() ||
      starName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    if (!cleanStarId || !starName.trim()) {
      setStatusMsg("Star name is required.");
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const nextStar: StarRecord = {
        id: cleanStarId,
        name: starName.trim(),
        bayer: bayer.trim(),
        constellationId: constellationId.trim(),
        ra: Number(ra),
        dec: Number(dec),
        magnitude: Number(mag),
        spectralClass: spectralClass.trim(),
        distanceLy: Number(distanceLy),
      };
      const nextCs: CharacterStarRecord | undefined = csEnabled
        ? {
            characterId: charId.trim(),
            characterName: charName.trim(),
            starId: cleanStarId,
            starName: starName.trim(),
            constellationId: constellationId.trim(),
            arc,
            affiliation: affiliation.trim(),
            loreTitle: loreTitle.trim(),
            loreDescription,
            characterPageUrl: pageUrl.trim(),
          }
        : undefined;

      const res = await apiFetch("/api/admin/constellations/star-bundle", {
        method: "PUT",
        body: JSON.stringify({ star: nextStar, characterStar: nextCs }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMsg(data.error || "Save failed");
        return;
      }

      const fullRes = await apiFetch("/api/admin/constellations");
      if (fullRes.ok) {
        const full = (await fullRes.json()) as {
          stars?: StarRecord[];
          constellations?: ConstellationRecord[];
          characterStars?: CharacterStarRecord[];
        };
        applyLocalOverlay({
          type: "constellation",
          stars: full.stars,
          constellations: full.constellations,
          characterStars: full.characterStars,
        });
      }
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Frame
      title={isCreate ? "Create Star" : `Edit Star: ${star.name}`}
      badge={`STAR · ${constellationId.toUpperCase()}`}
      saving={saving}
      onSave={handleSave}
      statusMsg={statusMsg}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Astronomical Data
            </span>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Star ID</label>
                <input className={inputVariants({ size: "sm" })} value={starId} onChange={(e) => setStarId(e.target.value)} disabled={!isCreate} placeholder="Auto if blank" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Constellation ID</label>
                <input className={inputVariants({ size: "sm" })} value={constellationId} onChange={(e) => setConstellationId(e.target.value)} placeholder="e.g. ori" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-muted)]">Star Name</label>
              <input className={inputVariants({ size: "sm" })} value={starName} onChange={(e) => setStarName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Bayer</label>
                <input className={inputVariants({ size: "sm" })} value={bayer} onChange={(e) => setBayer(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Spectral Class</label>
                <input className={inputVariants({ size: "sm" })} value={spectralClass} onChange={(e) => setSpectralClass(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">RA (deg)</label>
                <input type="number" step="any" className={inputVariants({ size: "sm" })} value={ra} onChange={(e) => setRa(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Dec (deg)</label>
                <input type="number" step="any" className={inputVariants({ size: "sm" })} value={dec} onChange={(e) => setDec(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Magnitude</label>
                <input type="number" step="any" className={inputVariants({ size: "sm" })} value={mag} onChange={(e) => setMag(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-[var(--text-muted)]">Distance (ly)</label>
                <input type="number" step="any" className={inputVariants({ size: "sm" })} value={distanceLy} onChange={(e) => setDistanceLy(e.target.value)} />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Character Star Naming Lore
              </span>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={csEnabled} onChange={(e) => setCsEnabled(e.target.checked)} />
                <span>Linked to Re:Zero character</span>
              </label>
            </div>
            {csEnabled && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Character ID</label>
                    <input className={inputVariants({ size: "sm" })} value={charId} onChange={(e) => setCharId(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Character Name</label>
                    <input className={inputVariants({ size: "sm" })} value={charName} onChange={(e) => setCharName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Affiliation</label>
                    <input className={inputVariants({ size: "sm" })} value={affiliation} onChange={(e) => setAffiliation(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Arc</label>
                    <CustomSelect value={arc} onChange={setArc} options={arcOptions} compact />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Lore Headline</label>
                    <input className={inputVariants({ size: "sm" })} value={loreTitle} onChange={(e) => setLoreTitle(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono text-[var(--text-muted)]">Character Page URL</label>
                    <input className={inputVariants({ size: "sm", className: "font-mono" })} value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-[var(--text-muted)]">Star Lore Description</label>
                  <textarea
                    rows={5}
                    value={loreDescription}
                    onChange={(e) => setLoreDescription(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm leading-relaxed"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Frame>
  );
}

export type ExtraTarget = Exclude<EditorTarget, { type: "qna" } | { type: "trivia" } | { type: "timeline" }>;
