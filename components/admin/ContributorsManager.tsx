"use client";

import React, { useEffect, useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import {
  getContributorLinks,
  type Contributor,
  type ContributorLink,
} from "../../lib/schema";
import { Badge, Button, Card, inputVariants } from "../ui";

const PLATFORM_PRESETS = [
  "Reddit",
  "Twitter / X",
  "GitHub",
  "Discord",
  "Bluesky",
  "YouTube",
  "Website",
];

function emptyContributor(): Contributor {
  return {
    username: "",
    platform: "Reddit",
    description: "",
    contribution: "",
    avatar: "",
    links: [{ platform: "Reddit", handle: "", url: "" }],
  };
}

function normalizeDraft(item: Contributor): Contributor {
  const links = getContributorLinks(item);
  return {
    username: item.username || "",
    platform: links[0]?.platform || item.platform || "Reddit",
    url: links[0]?.url || item.url || "",
    links: links.length > 0 ? links : [{ platform: "Reddit", handle: "", url: "" }],
    description: item.description || "",
    contribution: item.contribution || "",
    avatar: item.avatar || "",
  };
}

interface ContributorsManagerProps {
  initialList?: Contributor[];
  onSaved?: (updated: Contributor[]) => void;
  onClose?: () => void;
}

export function ContributorsManager({
  initialList,
  onSaved,
  onClose,
}: ContributorsManagerProps) {
  const { admin, apiFetch, applyLocalOverlay } = useAdmin();
  const [list, setList] = useState<Contributor[]>(() =>
    (initialList || []).map(normalizeDraft)
  );
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [loading, setLoading] = useState(!initialList);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch("/api/admin/config/contributors")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { value?: Contributor[] | null } | null) => {
        if (!active || !Array.isArray(data?.value)) return;
        setList(data.value.map(normalizeDraft));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch]);

  if (admin?.role !== "owner") {
    return (
      <Card padding="md" className="text-xs text-[var(--text-muted)]">
        Contributors are locked to the archive owner (<strong>Yorna</strong>). Switch to the owner account to modify contributors.
      </Card>
    );
  }

  const activeItem = list[selectedIndex] ?? null;

  const updateActive = (patch: Partial<Contributor>) => {
    setList((prev) =>
      prev.map((item, idx) => (idx === selectedIndex ? { ...item, ...patch } : item))
    );
  };

  const updateLink = (linkIdx: number, patch: Partial<ContributorLink>) => {
    if (!activeItem) return;
    const nextLinks = (activeItem.links || []).map((l, i) =>
      i === linkIdx ? { ...l, ...patch } : l
    );
    updateActive({
      links: nextLinks,
      platform: nextLinks[0]?.platform || activeItem.platform,
      url: nextLinks[0]?.url || activeItem.url,
    });
  };

  const addLink = () => {
    if (!activeItem) return;
    updateActive({
      links: [...(activeItem.links || []), { platform: "Twitter / X", handle: "", url: "" }],
    });
  };

  const removeLink = (linkIdx: number) => {
    if (!activeItem) return;
    const nextLinks = (activeItem.links || []).filter((_, i) => i !== linkIdx);
    updateActive({
      links: nextLinks.length > 0 ? nextLinks : [{ platform: "Reddit", handle: "", url: "" }],
    });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    setList(next);
    if (selectedIndex === idx) setSelectedIndex(target);
    else if (selectedIndex === target) setSelectedIndex(idx);
  };

  const addNewContributor = () => {
    setList((prev) => {
      const next = [...prev, emptyContributor()];
      setSelectedIndex(next.length - 1);
      return next;
    });
  };

  const removeContributor = (idx: number) => {
    setList((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setSelectedIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const handleSave = async () => {
    setMsg(null);
    for (let i = 0; i < list.length; i++) {
      if (!list[i].username.trim() || !list[i].description.trim()) {
        setSelectedIndex(i);
        setMsg({
          kind: "err",
          text: `Contributor #${i + 1} needs both a Username and Description.`,
        });
        return;
      }
    }

    setSaving(true);
    try {
      const payload = list.map((item) => {
        const cleanedLinks = (item.links || [])
          .map((l) => ({
            platform: l.platform.trim(),
            ...(l.handle?.trim() ? { handle: l.handle.trim() } : {}),
            ...(l.url?.trim() ? { url: l.url.trim() } : {}),
          }))
          .filter((l) => l.platform.length > 0);
        const primary = cleanedLinks[0];
        return {
          username: item.username.trim(),
          platform: primary?.platform || item.platform || "Reddit",
          ...(primary?.url ? { url: primary.url } : {}),
          ...(cleanedLinks.length > 0 ? { links: cleanedLinks } : {}),
          description: item.description.trim(),
          ...(item.contribution?.trim() ? { contribution: item.contribution.trim() } : {}),
          ...(item.avatar?.trim() ? { avatar: item.avatar.trim() } : {}),
        };
      });

      const res = await apiFetch("/api/admin/config/contributors", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        value?: Contributor[];
        error?: string;
      };
      if (!res.ok || !data.value) {
        setMsg({ kind: "err", text: data.error || "Failed to save contributors" });
        return;
      }
      setList(data.value.map(normalizeDraft));
      applyLocalOverlay({ type: "contributors", entries: data.value });
      setMsg({ kind: "ok", text: `Saved ${data.value.length} contributors to D1.` });
      onSaved?.(data.value);
    } catch {
      setMsg({ kind: "err", text: "Network error — unable to save contributors." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="text-xs font-mono text-[var(--text-muted)] py-6 text-center">
        Loading contributors from D1...
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="accent" size="xs">Owner Only</Badge>
          <span className="text-xs text-[var(--text-muted)]">
            Reorder, add multiple platform IDs per person, and save directly to D1.
          </span>
        </div>
        <Button type="button" variant="outline" size="xs" onClick={addNewContributor}>
          + Add Contributor
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-2 max-h-[420px] overflow-y-auto ui-scrollbar pr-1">
          {list.map((c, idx) => {
            const links = getContributorLinks(c);
            const active = idx === selectedIndex;
            return (
              <div
                key={`${idx}-${c.username}`}
                onClick={() => setSelectedIndex(idx)}
                className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  active
                    ? "border-[var(--accent-border)] bg-[var(--accent-bg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-main)] truncate">
                    {c.username || "(Untitled Contributor)"}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-faint)] truncate">
                    {links.map((l) => l.platform).join(" · ") || "No links"}
                    {c.contribution ? ` — ${c.contribution}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={idx === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveItem(idx, -1);
                    }}
                    aria-label="Move up"
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={idx === list.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveItem(idx, 1);
                    }}
                    aria-label="Move down"
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeContributor(idx);
                    }}
                    aria-label="Remove contributor"
                    className="text-[var(--accent)]"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                  </Button>
                </div>
              </div>
            );
          })}
          {list.length === 0 && (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center border border-dashed border-[var(--border-subtle)] rounded-xl">
              No contributors yet. Click + Add Contributor.
            </p>
          )}
        </div>

        {/* Right Form */}
        <div className="lg:col-span-7">
          {activeItem ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Display Name / Handle
                  </label>
                  <input
                    type="text"
                    value={activeItem.username}
                    onChange={(e) => updateActive({ username: e.target.value })}
                    placeholder="Mildly_Confused_NPC"
                    className={inputVariants({ size: "sm" })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Role / Contribution Badge
                  </label>
                  <input
                    type="text"
                    value={activeItem.contribution || ""}
                    onChange={(e) => updateActive({ contribution: e.target.value })}
                    placeholder="Q&A Sourcing & Verification"
                    className={inputVariants({ size: "sm" })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Avatar Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={activeItem.avatar || ""}
                  onChange={(e) => updateActive({ avatar: e.target.value })}
                  placeholder="https://... (leave blank for initials badge)"
                  className={inputVariants({ size: "sm" })}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={activeItem.description}
                  onChange={(e) => updateActive({ description: e.target.value })}
                  placeholder="What did they contribute to Od-Lagna?"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* Multi-Platform Social IDs */}
              <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Profile IDs &amp; Social Links ({(activeItem.links || []).length})
                  </span>
                  <Button type="button" variant="outline" size="xs" onClick={addLink}>
                    + Add Social ID
                  </Button>
                </div>

                <div className="space-y-2">
                  {(activeItem.links || []).map((link, lIdx) => (
                    <div
                      key={lIdx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]"
                    >
                      <select
                        value={
                          PLATFORM_PRESETS.includes(link.platform) ? link.platform : "__custom__"
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          updateLink(lIdx, {
                            platform: val === "__custom__" ? "" : val,
                          });
                        }}
                        className="sm:col-span-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                      >
                        {PLATFORM_PRESETS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                        <option value="__custom__">Other...</option>
                      </select>

                      {!PLATFORM_PRESETS.includes(link.platform) ? (
                        <input
                          type="text"
                          value={link.platform}
                          onChange={(e) => updateLink(lIdx, { platform: e.target.value })}
                          placeholder="Platform"
                          className="sm:col-span-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                        />
                      ) : (
                        <input
                          type="text"
                          value={link.handle || ""}
                          onChange={(e) => updateLink(lIdx, { handle: e.target.value })}
                          placeholder="ID / Handle (optional)"
                          className="sm:col-span-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs font-mono focus:border-[var(--accent)] focus:outline-none"
                        />
                      )}

                      <input
                        type="url"
                        value={link.url || ""}
                        onChange={(e) => updateLink(lIdx, { url: e.target.value })}
                        placeholder="Profile URL (https://...)"
                        className={`${
                          !PLATFORM_PRESETS.includes(link.platform) ? "sm:col-span-5" : "sm:col-span-4"
                        } rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs font-mono focus:border-[var(--accent)] focus:outline-none`}
                      />

                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => removeLink(lIdx)}
                        aria-label="Remove social link"
                        className="sm:col-span-1 text-[var(--accent)]"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {msg && (
        <p
          className={`text-xs font-mono rounded-lg px-3 py-2 border ${
            msg.kind === "ok"
              ? "text-[var(--verified-text)] bg-[var(--verified-bg)] border-[var(--verified-border)]"
              : "text-[var(--accent)] bg-[var(--accent-bg)] border-[var(--accent-border)]"
          }`}
        >
          {msg.text}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
        {onClose && (
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        )}
        <Button type="button" variant="primary" size="sm" onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Contributors to D1"}
        </Button>
      </div>
    </div>
  );
}
