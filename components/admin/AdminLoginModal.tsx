"use client";

import React, { useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import { Button, inputVariants, Modal } from "../ui";
import { PasswordField } from "./PasswordField";
import { TurnstileWidget, useTurnstileSiteKey } from "./TurnstileWidget";

export function AdminLoginModal() {
  const { isLoginOpen, closeLogin, login } = useAdmin();
  const turnstileSiteKey = useTurnstileSiteKey();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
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
      setErrorSeq((n) => n + 1);
      setTurnstileReset((n) => n + 1);
    }
  };

  return (
    <Modal
      open={isLoginOpen}
      onOpenChange={(open) => {
        if (!open) closeLogin();
      }}
      title="Admin Sign In"
      description="Sign in with one of the 9 team admin accounts to edit archive entries inline."
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Username
          </label>
          <input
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
          <label className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Password
          </label>
          <PasswordField value={password} onChange={setPassword} />
        </div>

        <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />

        {error && (
          <p
            key={errorSeq}
            className="t-input-shake is-shaking text-xs text-[var(--accent)] bg-[var(--accent-bg)] border border-[var(--accent-border)] rounded-lg px-3 py-2"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={closeLogin}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={submitting || (Boolean(turnstileSiteKey) && !turnstileToken)}
          >
            {submitting && (
              <svg className="t-spinner w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
              </svg>
            )}
            <span>{submitting ? "Signing in..." : "Sign In"}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
