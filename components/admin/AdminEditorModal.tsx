"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import {
  getEntrySources,
  type MediaImage,
  type QnaEntry,
  type QnaSource,
  type TimelineEvent,
  type TriviaEntry,
} from "../../lib/schema";
import { parseQuickPaste, parseTriviaQuickPaste } from "../../tools/admin/utils";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Badge, Button, inputVariants, Modal } from "../ui";
import { MediaImageField, normalizeMediaImagesForSave } from "./MediaImageField";
import { TagPicker } from "./TagPicker";
import {
  AnimeCommentEditor,
  CharacterEditor,
  ConstellationStarEditor,
  StoryEditor,
  SupplementEditor,
  TwitterStoryEditor,
} from "./ExtraEditors";
import {
  PowerSystemCategoryEditor,
  PowerSystemEntryEditor,
} from "./PowerSystemEditor";

const ERA_OPTIONS: SelectOption[] = [
  { value: "ancient-era", label: "Ancient Era" },
  { value: "witch-era", label: "Witch Era" },
  { value: "great-calamity-era", label: "Great Calamity Era" },
  { value: "mystery-era", label: "Mystery Era" },
  { value: "old-era", label: "Old Era" },
  { value: "modern-era", label: "Modern Era" },
];

function splitDateParts(raw?: string): { date: string; time: string } {
  if (!raw) return { date: "", time: "" };
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (m) return { date: m[1], time: m[2] || "" };
  return { date: "", time: "" };
}

function combineDateParts(date: string, time: string): string {
  if (!date) return "";
  return time ? `${date}T${time}:00` : date;
}

function EditorModalFrame({
  title,
  badge,
  headerBadgeExtra,
  saving,
  onSave,
  onDelete,
  leftFooterExtra,
  disableSave,
  statusMsg,
  children,
}: {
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
}) {
  const { closeEditor } = useAdmin();

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) closeEditor();
      }}
      title={title}
      headerExtra={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="mono" size="xs">
            {badge}
          </Badge>
          {headerBadgeExtra}
        </div>
      }
      maxWidth="4xl"
      contentClassName="lg:max-w-5xl"
      bodyClassName="p-5 sm:p-6 lg:p-8"
      onContentKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          if (!disableSave && !saving) onSave();
        }
      }}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
          <div className="flex flex-wrap items-center gap-2">
            {onDelete && (
              <Button type="button" variant="danger" size="sm" onClick={onDelete} disabled={saving}>
                Soft Delete
              </Button>
            )}
            {leftFooterExtra}
          </div>
          <div className="flex items-center justify-end gap-2">
            <span className="hidden md:inline text-[11px] font-mono text-[var(--text-faint)] mr-1">
              Ctrl+Enter to save
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={closeEditor}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onSave}
              disabled={saving || Boolean(disableSave)}
            >
              {saving ? "Saving..." : "Save to D1"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        {children}
        {statusMsg && (
          <p className="text-xs text-[var(--accent)] bg-[var(--accent-bg)] border border-[var(--accent-border)] rounded-lg px-3.5 py-2.5">
            {statusMsg}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function AdminEditorModal() {
  const { editingTarget, closeEditor, openEditor, apiFetch, applyLocalOverlay, configs } = useAdmin();

  const arcOptions = useMemo<SelectOption[]>(() => {
    return [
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
    ];
  }, [configs.arcs, configs.ifRoutes]);

  const isCore =
    editingTarget?.type === "qna" ||
    editingTarget?.type === "trivia" ||
    editingTarget?.type === "timeline";

  const initialQna = editingTarget?.type === "qna" ? (editingTarget.entry as (QnaEntry & { importance?: number }) | undefined) : undefined;
  const initialTrivia = editingTarget?.type === "trivia" ? (editingTarget.entry as (TriviaEntry & { importance?: number }) | undefined) : undefined;
  const initialTimeline = editingTarget?.type === "timeline" ? editingTarget.entry : undefined;

  const [id, setId] = useState(
    initialQna?.id || initialTrivia?.id || initialTimeline?.id || ""
  );
  const [titleOrQuestion, setTitleOrQuestion] = useState(
    initialQna?.question || initialTrivia?.title || initialTimeline?.name || ""
  );
  const [bodyOrAnswer, setBodyOrAnswer] = useState(
    initialQna?.answer || initialTrivia?.text || initialTimeline?.description || ""
  );
  const [arc, setArc] = useState(initialQna?.arc || initialTrivia?.arc || "general");
  const [characterList, setCharacterList] = useState<string[]>(
    initialQna?.characters || initialTrivia?.characters || initialTimeline?.characters || []
  );
  const [topicList, setTopicList] = useState<string[]>(
    initialQna?.topics || initialTrivia?.topics || []
  );

  const initialDateParts = splitDateParts(
    initialQna?.dateTime || initialQna?.date || initialTrivia?.dateTime || initialTrivia?.date
  );
  const [datePart, setDatePart] = useState(initialDateParts.date);
  const [timePart, setTimePart] = useState(initialDateParts.time);
  const [verified, setVerified] = useState(
    initialQna?.verified ?? initialTrivia?.verified ?? true
  );
  const [importance, setImportance] = useState<number | null>(() => {
    const val = initialQna?.importance ?? initialTrivia?.importance ?? initialTimeline?.importance;
    return typeof val === "number" ? val : editingTarget?.type === "timeline" ? 3 : null;
  });
  const [sources, setSources] = useState<QnaSource[]>(() => {
    const srcEntry = initialQna || initialTrivia;
    if (!srcEntry) return [{ type: "url", value: "" }];
    const list = getEntrySources(srcEntry);
    return list.length > 0 ? list : [{ type: "url", value: "" }];
  });

  // Timeline-specific fields
  const [eraId, setEraId] = useState<TimelineEvent["eraId"]>(initialTimeline?.eraId || "modern-era");
  const [approxStartDate, setApproxStartDate] = useState(initialTimeline?.approxStartDate || "");
  const [location, setLocation] = useState(initialTimeline?.location || "");
  const [timelineTopic, setTimelineTopic] = useState(initialTimeline?.topic || "Lore");
  const [timelineImages, setTimelineImages] = useState<MediaImage[]>(
    initialTimeline?.images || []
  );

  const [showQuickPaste, setShowQuickPaste] = useState(false);
  const [quickPaste, setQuickPaste] = useState("");
  const [dupState, setDupState] = useState<{
    kind: "none" | "exact" | "similar" | "ok";
    text: string;
  }>({ kind: "none", text: "" });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Auto-debounced duplicate check on question / trivia text
  const checkText =
    editingTarget?.type === "qna"
      ? titleOrQuestion
      : editingTarget?.type === "trivia"
      ? bodyOrAnswer
      : "";

  useEffect(() => {
    if (!editingTarget || (editingTarget.type !== "qna" && editingTarget.type !== "trivia")) return;
    const trimmed = checkText.trim();
    if (trimmed.length < 12) return;

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const endpoint =
          editingTarget.type === "trivia"
            ? "/api/admin/trivia/check-duplicate"
            : "/api/admin/qna/check-duplicate";
        const payload =
          editingTarget.type === "trivia"
            ? { text: trimmed, currentId: id || undefined }
            : { question: trimmed, currentId: id || undefined };
        const res = await apiFetch(endpoint, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          isExactDuplicate?: boolean;
          exactMatch?: { id: string };
          similarMatches?: Array<{ id: string; similarity: number }>;
        };
        if (data.isExactDuplicate && data.exactMatch) {
          setDupState({
            kind: "exact",
            text: `Exact duplicate of #${data.exactMatch.id}`,
          });
        } else if (data.similarMatches && data.similarMatches.length > 0) {
          const top = data.similarMatches[0];
          setDupState({
            kind: "similar",
            text: `Similar to #${top.id} (${Math.round(top.similarity * 100)}%)`,
          });
        } else {
          setDupState({ kind: "ok", text: "Unique entry" });
        }
      } catch {
        // ignore background check failure
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [checkText, editingTarget, id, apiFetch]);

  if (!editingTarget) return null;

  if (!isCore) {
    switch (editingTarget.type) {
      case "character":
        return (
          <CharacterEditor
            key={editingTarget.entry?.id ?? "new-character"}
            entry={editingTarget.entry}
            arcOptions={arcOptions}
            Frame={EditorModalFrame}
          />
        );
      case "anime_comment":
        return <AnimeCommentEditor episode={editingTarget.episode} comment={editingTarget.comment} Frame={EditorModalFrame} />;
      case "twitter_story":
        return <TwitterStoryEditor entry={editingTarget.entry} arcOptions={arcOptions} Frame={EditorModalFrame} />;
      case "supplement":
        return <SupplementEditor storySlug={editingTarget.storySlug} entry={editingTarget.entry} Frame={EditorModalFrame} />;
      case "story":
        return <StoryEditor entry={editingTarget.entry} Frame={EditorModalFrame} />;
      case "constellation_star":
        return (
          <ConstellationStarEditor
            star={editingTarget.star}
            characterStar={editingTarget.characterStar}
            defaultConstellationId={editingTarget.defaultConstellationId}
            arcOptions={arcOptions}
            Frame={EditorModalFrame}
          />
        );
      case "power_system_entry":
        return (
          <PowerSystemEntryEditor
            entry={editingTarget.entry}
            defaultCategory={editingTarget.defaultCategory}
            arcOptions={arcOptions}
            Frame={EditorModalFrame}
          />
        );
      case "power_system_category":
        return (
          <PowerSystemCategoryEditor
            category={editingTarget.category}
            arcOptions={arcOptions}
            Frame={EditorModalFrame}
          />
        );
    }
  }

  const isCreate = !editingTarget.entry;
  const combinedSourceText = `${titleOrQuestion} ${bodyOrAnswer}`;
  const maxRank = editingTarget.type === "timeline" ? 5 : 10;

  const handleQuickPaste = () => {
    if (!quickPaste.trim()) return;
    if (editingTarget.type === "trivia") {
      const parsed = parseTriviaQuickPaste(quickPaste, configs);
      if (parsed.title) setTitleOrQuestion(parsed.title);
      if (parsed.text) setBodyOrAnswer(parsed.text);
      if (parsed.arc) setArc(parsed.arc);
      if (parsed.characters?.length) setCharacterList(parsed.characters);
      if (parsed.topics?.length) setTopicList(parsed.topics);
      if (parsed.dateTime) {
        const parts = splitDateParts(parsed.dateTime);
        setDatePart(parts.date);
        setTimePart(parts.time);
      }
      if (parsed.source) setSources([parsed.source]);
    } else if (editingTarget.type === "qna") {
      const parsed = parseQuickPaste(quickPaste, configs);
      if (parsed.question) setTitleOrQuestion(parsed.question);
      if (parsed.answer) setBodyOrAnswer(parsed.answer);
      if (parsed.arc) setArc(parsed.arc);
      if (parsed.characters?.length) setCharacterList(parsed.characters);
      if (parsed.topics?.length) setTopicList(parsed.topics);
      if (parsed.dateTime) {
        const parts = splitDateParts(parsed.dateTime);
        setDatePart(parts.date);
        setTimePart(parts.time);
      }
      if (parsed.source) setSources([parsed.source]);
    }
    setShowQuickPaste(false);
    setStatusMsg("Quick-paste applied.");
  };

  const handleCloneAsNew = () => {
    if (editingTarget.type === "timeline") return;
    const dateStr = combineDateParts(datePart, timePart);
    const cleanSources = sources.filter((s) => (s.value || "").trim().length > 0);
    if (editingTarget.type === "qna") {
      openEditor({
        type: "qna",
        entry: {
          id: "",
          question: "",
          answer: "",
          arc,
          characters: [],
          topics: [],
          verified,
          ...(dateStr ? { dateTime: dateStr } : {}),
          sources: cleanSources.length ? cleanSources : [{ type: "url", value: "" }],
        } as QnaEntry,
      });
    } else {
      openEditor({
        type: "trivia",
        entry: {
          id: "",
          title: "",
          text: "",
          arc,
          characters: [],
          topics: [],
          verified,
          ...(dateStr ? { dateTime: dateStr } : {}),
          sources: cleanSources.length ? cleanSources : [{ type: "url", value: "" }],
        } as TriviaEntry,
      });
    }
  };

  const submitSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      let path = "";
      let payload: Record<string, unknown> = {};
      const dateStr = combineDateParts(datePart, timePart);
      const cleanSources = sources
        .map((s) => ({ type: s.type, value: (s.value || "").trim() }))
        .filter((s) => s.value.length > 0);

      if (editingTarget.type === "qna") {
        path = isCreate ? "/api/admin/qna" : `/api/admin/qna/${encodeURIComponent(id)}`;
        payload = {
          ...(id ? { id } : {}),
          question: titleOrQuestion,
          answer: bodyOrAnswer,
          arc,
          characters: characterList,
          topics: topicList,
          verified,
          ...(dateStr ? { dateTime: dateStr } : {}),
          sources: cleanSources,
          ...(importance !== null ? { importance } : {}),
        };
      } else if (editingTarget.type === "trivia") {
        path = isCreate ? "/api/admin/trivia" : `/api/admin/trivia/${encodeURIComponent(id)}`;
        payload = {
          ...(id ? { id } : {}),
          ...(titleOrQuestion ? { title: titleOrQuestion } : {}),
          text: bodyOrAnswer,
          arc,
          characters: characterList,
          topics: topicList,
          verified,
          ...(dateStr ? { dateTime: dateStr } : {}),
          sources: cleanSources,
          ...(importance !== null ? { importance } : {}),
        };
      } else {
        path = isCreate
          ? "/api/admin/timeline"
          : `/api/admin/timeline/${encodeURIComponent(id)}`;
        payload = {
          ...(editingTarget.entry || {}),
          id,
          eraId,
          name: titleOrQuestion,
          approxStartDate,
          location,
          topic: timelineTopic,
          characters: characterList,
          importance: Math.min(5, Math.max(1, importance ?? 3)),
          description: bodyOrAnswer,
          images: normalizeMediaImagesForSave(timelineImages),
        };
      }

      const res = await apiFetch(path, {
        method: isCreate ? "POST" : "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        entry?: QnaEntry | TriviaEntry | TimelineEvent;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setStatusMsg(data.error || "Save failed");
        return;
      }
      applyLocalOverlay(editingTarget.type, { deleted: false, entry: data.entry });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isCreate || !id) return;
    if (
      !window.confirm(
        `Soft-delete ${editingTarget.type.toUpperCase()} "${id}"? (Recoverable anytime from /admin Audit Log.)`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const basePath =
        editingTarget.type === "qna"
          ? `/api/admin/qna/${encodeURIComponent(id)}`
          : editingTarget.type === "trivia"
          ? `/api/admin/trivia/${encodeURIComponent(id)}`
          : `/api/admin/timeline/${encodeURIComponent(id)}`;
      const res = await apiFetch(basePath, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMsg(data.error || "Delete failed");
        return;
      }
      if (editingTarget.entry) {
        applyLocalOverlay(editingTarget.type, {
          deleted: true,
          entry: editingTarget.entry,
        });
      }
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const showDupBadge = checkText.trim().length >= 12 && dupState.kind !== "none";
  const headerBadgeExtra = (
    <>
      {showDupBadge && dupState.kind === "exact" && <Badge variant="accent" size="xs">{dupState.text}</Badge>}
      {showDupBadge && dupState.kind === "similar" && <Badge variant="unverified" size="xs">{dupState.text}</Badge>}
      {showDupBadge && dupState.kind === "ok" && <Badge variant="verified" size="xs">{dupState.text}</Badge>}
      {editingTarget.type !== "timeline" && (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => setShowQuickPaste((s) => !s)}
        >
          {showQuickPaste ? "Hide Paste" : "Paste Raw Text"}
        </Button>
      )}
    </>
  );

  return (
    <EditorModalFrame
      title={isCreate ? `Create ${editingTarget.type.toUpperCase()}` : `Edit ${editingTarget.type.toUpperCase()}`}
      badge={`${editingTarget.type.toUpperCase()} ${id ? `#${id}` : "AUTO-ID"}`}
      headerBadgeExtra={headerBadgeExtra}
      saving={saving}
      disableSave={showDupBadge && dupState.kind === "exact"}
      onSave={submitSave}
      onDelete={isCreate ? undefined : handleDelete}
      leftFooterExtra={
        !isCreate && editingTarget.type !== "timeline" ? (
          <Button type="button" variant="outline" size="sm" onClick={handleCloneAsNew}>
            Clone as New
          </Button>
        ) : undefined
      }
      statusMsg={statusMsg}
    >
      {/* Quick Paste Drawer (only shown when toggled) */}
      {showQuickPaste && editingTarget.type !== "timeline" && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
            Quick Paste Auto-Fill
          </span>
          <textarea
            rows={3}
            value={quickPaste}
            onChange={(e) => setQuickPaste(e.target.value)}
            placeholder="Paste raw text (e.g. Q: ... A: ... Date: ... Arc: ... Source: ...)"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="flex justify-end">
            <Button type="button" variant="primary" size="xs" onClick={handleQuickPaste}>
              Parse &amp; Fill Form
            </Button>
          </div>
        </div>
      )}

      {/* Spacious 2-Column Laptop Grid, Single Column Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Primary Writing Column */}
        <div className="lg:col-span-7 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {editingTarget.type === "qna"
                  ? "Question"
                  : editingTarget.type === "trivia"
                  ? "Title (optional)"
                  : "Event Name"}
              </label>
              <span className="text-[11px] font-mono text-[var(--text-faint)]">
                {titleOrQuestion.length} chars
              </span>
            </div>
            {editingTarget.type === "qna" ? (
              <textarea
                rows={3}
                value={titleOrQuestion}
                onChange={(e) => setTitleOrQuestion(e.target.value)}
                placeholder="The fan, interviewer, or Twitter question..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
                required
              />
            ) : (
              <input
                className={inputVariants({ size: "md" })}
                value={titleOrQuestion}
                onChange={(e) => setTitleOrQuestion(e.target.value)}
                required={editingTarget.type === "timeline"}
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {editingTarget.type === "qna"
                  ? "Author Answer"
                  : editingTarget.type === "trivia"
                  ? "Trivia / Statement Text"
                  : "Event Description"}
              </label>
              <span className="text-[11px] font-mono text-[var(--text-faint)]">
                {bodyOrAnswer.length} chars
              </span>
            </div>
            <textarea
              rows={7}
              value={bodyOrAnswer}
              onChange={(e) => setBodyOrAnswer(e.target.value)}
              placeholder="Write the complete answer or lore note..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm leading-relaxed focus:border-[var(--accent)] focus:outline-none"
              required
            />
          </div>

          {editingTarget.type === "timeline" ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-[var(--text-muted)]">Approx Start Date</label>
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={approxStartDate}
                    onChange={(e) => setApproxStartDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-[var(--text-muted)]">Location</label>
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-[var(--text-muted)]">Topic</label>
                  <input
                    className={inputVariants({ size: "sm" })}
                    value={timelineTopic}
                    onChange={(e) => setTimelineTopic(e.target.value)}
                    required
                  />
                </div>
              </div>
              <MediaImageField
                label="Event Images & Credits"
                images={timelineImages}
                onChange={setTimelineImages}
                arcOptions={arcOptions}
                defaultRole="banner"
                defaultArc="general"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Sources ({sources.length})
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setSources((prev) => [...prev, { type: "url", value: "" }])}
                >
                  + Add Source
                </Button>
              </div>
              <div className="space-y-2.5">
                {sources.map((src, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSources((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, type: item.type === "url" ? "text" : "url" }
                              : item
                          )
                        )
                      }
                      className="px-2.5 h-8 rounded-lg text-xs font-mono font-semibold border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)] cursor-pointer shrink-0"
                      title="Toggle between URL and Text citation"
                    >
                      {src.type.toUpperCase()}
                    </button>
                    <input
                      className={inputVariants({ size: "sm", className: "font-mono" })}
                      value={src.value || ""}
                      onChange={(e) =>
                        setSources((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, value: e.target.value } : item
                          )
                        )
                      }
                      placeholder={
                        src.type === "url"
                          ? "https://twitter.com/nezumiironyanko/status/..."
                          : "e.g. Arc 4 Web Novel Volume Comment"
                      }
                    />
                    {sources.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          setSources((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove source"
                      >
                        ×
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Metadata, Ranking & Tags Column */}
        <div className="lg:col-span-5 space-y-5">
          {/* Arc / Era + ID */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4">
            <div className="sm:col-span-2 lg:col-span-1 space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {editingTarget.type === "timeline" ? "Timeline Era" : "Story Arc / IF Route"}
              </label>
              {editingTarget.type === "timeline" ? (
                <CustomSelect
                  value={eraId}
                  onChange={(v) => setEraId(v as TimelineEvent["eraId"])}
                  options={ERA_OPTIONS}
                  compact
                />
              ) : (
                <CustomSelect
                  value={arc}
                  onChange={setArc}
                  options={arcOptions}
                  compact
                  showSearch
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {editingTarget.type === "timeline"
                  ? "Event ID (auto if blank)"
                  : "Entry ID (auto if blank)"}
              </label>
              <input
                className={inputVariants({ size: "sm" })}
                value={id}
                onChange={(e) => setId(e.target.value)}
                disabled={!isCreate}
                placeholder="Auto-assigned"
              />
            </div>
          </div>

          {/* Narrative Importance Rating */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {editingTarget.type === "timeline"
                  ? "Timeline Zoom Tier (1–5)"
                  : "Narrative Star Ranking (1–10)"}
              </span>
              {importance !== null && editingTarget.type !== "timeline" && (
                <button
                  type="button"
                  onClick={() => setImportance(null)}
                  className="text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: maxRank }, (_, idx) => idx + 1).map((n) => {
                const active = importance === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setImportance(n)}
                    className={`py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent-solid)] text-white border-[var(--accent)] shadow-2xs"
                        : "bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {n}★
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tags */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
            <TagPicker
              label="Characters"
              values={characterList}
              onChange={setCharacterList}
              knownTags={configs.characters}
              sourceText={combinedSourceText}
              placeholder="Type to search or add character..."
            />
            {editingTarget.type !== "timeline" && (
              <TagPicker
                label="Topics"
                values={topicList}
                onChange={setTopicList}
                knownTags={configs.topics}
                sourceText={combinedSourceText}
                placeholder="Type to search or add topic..."
              />
            )}
          </div>

          {/* Date/Time & Verification */}
          {editingTarget.type !== "timeline" && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Statement Date &amp; Verification
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setDatePart(new Date().toISOString().slice(0, 10))}
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setDatePart("");
                      setTimePart("");
                    }}
                  >
                    Clear
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={datePart}
                  onChange={(e) => setDatePart(e.target.value)}
                  className={inputVariants({ size: "sm" })}
                />
                <input
                  type="time"
                  value={timePart}
                  onChange={(e) => setTimePart(e.target.value)}
                  className={inputVariants({ size: "sm" })}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(e) => setVerified(e.target.checked)}
                />
                <span>Verified Primary Source</span>
              </label>
            </div>
          )}
        </div>
      </div>
    </EditorModalFrame>
  );
}
