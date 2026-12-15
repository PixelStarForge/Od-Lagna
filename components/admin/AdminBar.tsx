"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAdmin } from "../../lib/admin-auth";
import { Badge, Button } from "../ui";

export function AdminBar() {
  const pathname = usePathname();
  const { admin, openEditor, logout, apiFetch } = useAdmin();
  const [publishing, setPublishing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!admin) return null;
  if (pathname?.startsWith("/admin") || pathname?.startsWith("/constellation")) {
    return null;
  }

  const handlePublish = async () => {
    setPublishing(true);
    setMsg(null);
    try {
      const res = await apiFetch("/api/admin/publish", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        dirtyShards?: string[];
        dispatched?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setMsg(data.error || "Publish failed.");
      } else if (data.dispatched) {
        setMsg(`Published ${data.dirtyShards?.length || 0} shard(s).`);
      } else {
        setMsg(`${data.dirtyShards?.length || 0} dirty shard(s) queued.`);
      }
    } catch {
      setMsg("Publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  if (collapsed) {
    return (
      <div className="fixed bottom-3 left-3 z-30">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-3 py-1.5 shadow-lg text-xs font-mono font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <span>{admin.username}</span>
          <span className="text-[var(--text-faint)]">▾</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:right-auto z-30 flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-3 py-2 shadow-xl text-xs max-w-[calc(100vw-1.5rem)]">
      <Badge variant="accent" size="xs">
        {admin.username}
      </Badge>
      <Button variant="outline" size="xs" onClick={() => openEditor({ type: "qna" })}>
        + Q&amp;A
      </Button>
      <Button variant="outline" size="xs" onClick={() => openEditor({ type: "trivia" })}>
        + Trivia
      </Button>
      <Button variant="outline" size="xs" onClick={() => openEditor({ type: "power_system_entry" })}>
        + Power
      </Button>
      <Link
        href="/admin"
        className="px-2 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] font-mono text-[11px] font-semibold text-[var(--text-main)]"
      >
        Studio
      </Link>
      {admin.role === "owner" && (
        <Button variant="primary" size="xs" onClick={handlePublish} disabled={publishing}>
          {publishing ? "..." : "Publish"}
        </Button>
      )}
      <Button variant="ghost" size="xs" onClick={logout}>
        Sign Out
      </Button>
      <button
        type="button"
        onClick={() => setCollapsed(true)}
        aria-label="Minimize admin bar"
        title="Minimize"
        className="ml-auto sm:ml-0 px-1.5 py-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)] cursor-pointer font-mono"
      >
        —
      </button>
      {msg && <span className="text-[11px] text-[var(--text-muted)] font-mono">{msg}</span>}
    </div>
  );
}
