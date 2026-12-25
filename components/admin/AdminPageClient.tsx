"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAdmin } from "../../lib/admin-auth";
import { Badge, Button, Card, inputVariants } from "../ui";
import { AdminContentStudio } from "./AdminContentStudio";
import { PasswordField } from "./PasswordField";
import { TurnstileWidget, useTurnstileSiteKey } from "./TurnstileWidget";

interface AuditRow {
  id: number;
  admin_id: string;
  target_type: string;
  target_id: string;
  action: string;
  created_at: string;
  can_undo?: boolean;
}

interface AuditSnapshot {
  before: unknown;
  after: unknown;
}

export function AdminPageClient() {
  const { admin, mounted, apiBase, configs, login, logout, openEditor, apiFetch } = useAdmin();
  const turnstileSiteKey = useTurnstileSiteKey();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [auditAdminFilter, setAuditAdminFilter] = useState("");
  const [auditTypeFilter, setAuditTypeFilter] = useState("");
  const [inspectedAudit, setInspectedAudit] = useState<Record<number, AuditSnapshot>>({});
  const [expandedAuditId, setExpandedAuditId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);

  const fetchAudit = useCallback(
    async (offset = 0, append = false) => {
      if (!admin) return;
      try {
        const params = new URLSearchParams({ limit: "50", offset: String(offset) });
        if (auditAdminFilter.trim()) params.set("admin", auditAdminFilter.trim());
        if (auditTypeFilter) params.set("targetType", auditTypeFilter);
        const res = await apiFetch(`/api/admin/audit?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { entries?: AuditRow[]; hasMore?: boolean };
          setAuditRows((prev) => (append ? [...prev, ...(data.entries || [])] : data.entries || []));
          setAuditHasMore(Boolean(data.hasMore));
        }
      } catch {
        // ignore offline
      }
    },
    [admin, apiFetch, auditAdminFilter, auditTypeFilter]
  );

  const refreshAudit = useCallback(() => {
    void fetchAudit(0, false);
  }, [fetchAudit]);

  useEffect(() => {
    if (!admin) return;
    let active = true;
    const params = new URLSearchParams({ limit: "50", offset: "0" });
    if (auditAdminFilter.trim()) params.set("admin", auditAdminFilter.trim());
    if (auditTypeFilter) params.set("targetType", auditTypeFilter);
    apiFetch(`/api/admin/audit?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { entries?: AuditRow[]; hasMore?: boolean } | null) => {
        if (!active || !data) return;
        setAuditRows(data.entries || []);
        setAuditHasMore(Boolean(data.hasMore));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [admin, apiFetch, auditAdminFilter, auditTypeFilter]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await login(username.trim(), password, turnstileToken || undefined);
    setSubmitting(false);
    if (res.ok) {
      setPassword("");
      setTurnstileToken("");
    } else {
      setError(res.error || "Sign in failed");
      setTurnstileReset((n) => n + 1);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 10) {
      setPasswordError("New password must be at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await apiFetch("/api/admin/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPasswordError(data.error || "Failed to update password");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswordForm(false);
      setStatusMsg(`Password updated for ${admin?.username}. Other active sessions were signed out.`);
      refreshAudit();
    } catch {
      setPasswordError("Network error — unable to update password.");
    } finally {
      setChangingPassword(false);
    }
  };

  const handlePublish = async () => {
    if (publishing) return;
    setPublishing(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch("/api/admin/publish", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        dirtyShards?: string[];
        pendingMediaCount?: number;
        removedMediaCount?: number;
        dispatched?: boolean;
        nothingToPublish?: boolean;
        alreadyRunning?: boolean;
        retryAfterSeconds?: number;
        dispatchStatus?: number;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg(data.error || "Publish failed.");
        return;
      }
      if (data.nothingToPublish) {
        setStatusMsg("Nothing new to publish — shards and media are already up to date.");
        return;
      }
      if (data.alreadyRunning) {
        setStatusMsg(
          `A publish run was just started — wait ~${data.retryAfterSeconds ?? 60}s before triggering another.`
        );
        return;
      }
      const parts: string[] = [];
      if (data.dirtyShards?.length) parts.push(`${data.dirtyShards.length} shard(s)`);
      if (data.pendingMediaCount) parts.push(`${data.pendingMediaCount} pending media`);
      if (data.removedMediaCount) parts.push(`${data.removedMediaCount} removed media`);
      const summary = parts.join(", ") || "changes";
      if (data.dispatched) {
        setStatusMsg(`Publish started (${summary}).`);
        refreshAudit();
      } else if (data.dispatchStatus) {
        setStatusMsg(`Queued in D1 (${summary}), but GitHub dispatch failed (HTTP ${data.dispatchStatus}).`);
      } else {
        setStatusMsg(`${summary} queued in D1.`);
      }
    } catch {
      setStatusMsg("Unable to reach publish endpoint.");
    } finally {
      setPublishing(false);
    }
  };

  const handleInspectAudit = async (auditId: number) => {
    if (expandedAuditId === auditId) {
      setExpandedAuditId(null);
      return;
    }
    setExpandedAuditId(auditId);
    if (inspectedAudit[auditId]) return;
    try {
      const res = await apiFetch(`/api/admin/audit/${auditId}`);
      if (res.ok) {
        const data = (await res.json()) as { entry?: AuditSnapshot };
        if (data.entry) {
          setInspectedAudit((prev) => ({
            ...prev,
            [auditId]: { before: data.entry!.before, after: data.entry!.after },
          }));
        }
      }
    } catch {}
  };

  const handleRestore = async (auditId: number, action: string) => {
    setStatusMsg(null);
    const res = await apiFetch(`/api/admin/restore/${auditId}`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      restoredId?: string;
      error?: string;
    };
    if (res.ok) {
      setStatusMsg(
        `${action === "create" ? "Undid create for" : "Restored"} ${data.restoredId} from audit #${auditId}.`
      );
      refreshAudit();
    } else {
      setStatusMsg(data.error || "Restore failed");
    }
  };

  if (!admin) {
    return (
      <div className="max-w-md mx-auto py-14 px-4">
        <Card padding="lg" className="space-y-6 shadow-md">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Badge variant="accent" size="xs">Od-Lagna Team</Badge>
              <span className="text-[11px] font-mono text-[var(--text-faint)]">
                9 Editors
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-main)]">
              Admin Sign In
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              Sign in with your assigned character handle to unlock inline Create, Edit, and Soft-Delete controls across the archive.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-username"
                className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Yorna"
                autoComplete="username"
                className={inputVariants({ size: "md" })}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Password
              </label>
              <PasswordField id="admin-password" value={password} onChange={setPassword} />
            </div>

            <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />

            {error && (
              <p className="text-xs text-[var(--accent)] bg-[var(--accent-bg)] border border-[var(--accent-border)] rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              className="w-full"
              disabled={submitting || (Boolean(turnstileSiteKey) && !turnstileToken)}
            >
              {submitting ? "Signing in..." : "Sign In"}
            </Button>
          </form>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--text-faint)]">
            <span>API</span>
            <span suppressHydrationWarning>
              {mounted ? apiBase || "same-origin (/api/*)" : "connecting..."}
            </span>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto py-8 px-3 sm:px-5 lg:px-6 space-y-6">
      <Card padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge variant="accent" size="xs">{admin.role}</Badge>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-main)]">
              {admin.username}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Inline <strong className="text-[var(--text-main)]">Edit</strong> buttons are active across Q&amp;As, Trivia, Characters, Power System, Anime Episodes, Timeline, Stories, Supplements, and Constellations. Tag autocomplete loaded with {configs.characters.length} characters and {configs.topics.length} topics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => openEditor({ type: "qna" })}>
            + Q&amp;A
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditor({ type: "trivia" })}>
            + Trivia
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditor({ type: "character" })}>
            + Character
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditor({ type: "timeline" })}>
            + Timeline
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditor({ type: "power_system_entry" })}>
            + Power System
          </Button>
          {admin.role === "owner" && (
            <Button variant="primary" size="sm" onClick={handlePublish} disabled={publishing}>
              {publishing ? "Publishing..." : "Publish Shards"}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setShowPasswordForm((prev) => !prev);
              setPasswordError(null);
            }}
          >
            {showPasswordForm ? "Close Password" : "Change Password"}
          </Button>
          <Button variant="ghost" size="sm" onClick={logout}>
            Sign Out
          </Button>
        </div>
      </Card>

      {showPasswordForm && (
        <Card padding="md" className="max-w-lg space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[var(--text-main)]">
              Change Password ({admin.username})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Use at least 10 characters. Updating your password invalidates any other open sessions for your handle.
            </p>
          </div>
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="current-password"
                className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Current Password
              </label>
              <PasswordField
                id="current-password"
                value={currentPassword}
                onChange={setCurrentPassword}
                autoComplete="current-password"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="new-password"
                className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                New Password
              </label>
              <PasswordField
                id="new-password"
                value={newPassword}
                onChange={setNewPassword}
                placeholder="At least 10 characters"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="confirm-password"
                className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Confirm New Password
              </label>
              <PasswordField
                id="confirm-password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                placeholder="Repeat new password"
                autoComplete="new-password"
              />
            </div>
            {passwordError && (
              <p className="text-xs text-[var(--accent)] bg-[var(--accent-bg)] border border-[var(--accent-border)] rounded-lg px-3 py-2">
                {passwordError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPasswordForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={changingPassword}>
                {changingPassword ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {statusMsg && (
        <p className="text-xs font-mono text-[var(--text-main)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-3 py-2">
          {statusMsg}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link href="/browse" className="block group">
          <Card padding="md" className="h-full transition-colors group-hover:border-[var(--accent-border)] space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent)]">
                Browse Q&amp;As &amp; Trivia
              </span>
              <span className="text-xs font-mono text-[var(--accent)]">→</span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Click Edit on any card to update text, tags, importance, or soft-delete.
            </p>
          </Card>
        </Link>
        <Link href="/timeline" className="block group">
          <Card padding="md" className="h-full transition-colors group-hover:border-[var(--accent-border)] space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent)]">
                World Timeline
              </span>
              <span className="text-xs font-mono text-[var(--accent)]">→</span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Open any timeline milestone and click Edit Event to adjust lore or tier.
            </p>
          </Card>
        </Link>
      </div>

      <AdminContentStudio onStatus={setStatusMsg} />

      <Card padding="md" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-main)]">Permanent Audit Log</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Full D1 edit history (never expires).{" "}
              {admin.role === "owner"
                ? "As owner, you can inspect snapshots and Restore or Undo any edit anytime."
                : "Edits are permanently logged; ask owner Yorna to roll back history."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditAdminFilter}
              onChange={(e) => setAuditAdminFilter(e.target.value)}
              placeholder="Filter admin..."
              className={inputVariants({ size: "sm", className: "w-32 text-xs" })}
            />
            <select
              value={auditTypeFilter}
              onChange={(e) => setAuditTypeFilter(e.target.value)}
              className={inputVariants({ size: "sm", className: "w-36 text-xs" })}
            >
              <option value="">All types</option>
              <option value="qna">qna</option>
              <option value="trivia">trivia</option>
              <option value="character">character</option>
              <option value="timeline_event">timeline_event</option>
              <option value="timeline_era">timeline_era</option>
              <option value="timeline_if">timeline_if</option>
              <option value="constellation_star">constellation_star</option>
              <option value="anime_episode">anime_episode</option>
              <option value="twitter_story">twitter_story</option>
              <option value="supplement">supplement</option>
              <option value="story">story</option>
              <option value="config">config</option>
            </select>
            <Button variant="ghost" size="xs" onClick={refreshAudit}>
              Refresh
            </Button>
          </div>
        </div>
        {auditRows.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-3">No matching audit edits found.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {auditRows.map((row) => {
              const canRollback =
                admin.role === "owner" &&
                (row.can_undo ?? (row.action === "delete" || row.action === "update" || row.action === "create")) &&
                row.target_type !== "admin";
              const snap = inspectedAudit[row.id];
              return (
                <div key={row.id} className="py-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-2 font-mono">
                      <Badge variant={row.action === "delete" ? "unverified" : "neutral"} size="xs">
                        {row.action}
                      </Badge>
                      <span className="font-semibold text-[var(--text-main)]">{row.admin_id}</span>
                      <span className="text-[var(--accent)]">
                        {row.target_type} #{row.target_id}
                      </span>
                      <span className="text-[var(--text-faint)]">{row.created_at}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button variant="ghost" size="xs" onClick={() => handleInspectAudit(row.id)}>
                        {expandedAuditId === row.id ? "Hide" : "Inspect"}
                      </Button>
                      {canRollback && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleRestore(row.id, row.action)}
                        >
                          {row.action === "create" ? "Undo Create" : "Restore"}
                        </Button>
                      )}
                    </div>
                  </div>
                  {expandedAuditId === row.id && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 text-[11px] font-mono">
                      <div className="min-w-0">
                        <div className="text-[var(--text-faint)] uppercase mb-1">Before</div>
                        <pre className="whitespace-pre-wrap break-words max-h-48 overflow-auto text-[var(--text-muted)]">
                          {snap ? JSON.stringify(snap.before, null, 2) : "Loading..."}
                        </pre>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[var(--text-faint)] uppercase mb-1">After</div>
                        <pre className="whitespace-pre-wrap break-words max-h-48 overflow-auto text-[var(--text-main)]">
                          {snap ? JSON.stringify(snap.after, null, 2) : "Loading..."}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {auditHasMore && (
          <div className="pt-2 flex justify-center">
            <Button
              variant="outline"
              size="xs"
              onClick={() => void fetchAudit(auditRows.length, true)}
            >
              Load Older History
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
