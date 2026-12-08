"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { isApp } from "../../lib/is-app";

const ENV_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();
const DEFAULT_PROD_SITE_KEY = "0x4AAAAAAGmPfe3ppAQIQFjx";
const emptySubscribe = () => () => {};

function getClientTurnstileSiteKey(): string {
  if (ENV_SITE_KEY) return ENV_SITE_KEY;
  if (typeof window === "undefined") return "";
  if (isApp()) return "";
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") return "";
  return DEFAULT_PROD_SITE_KEY;
}

/** Active Turnstile site key: explicit env var everywhere, or public prod key on non-local HTTPS hosts. */
export function useTurnstileSiteKey(): string {
  return useSyncExternalStore(
    emptySubscribe,
    getClientTurnstileSiteKey,
    () => ENV_SITE_KEY
  );
}

interface TurnstileInstance {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: "auto" | "light" | "dark";
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

function ensureTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
      );
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Turnstile script failed")), {
          once: true,
        });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Turnstile script failed"));
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

interface TurnstileWidgetProps {
  onToken: (token: string) => void;
  resetCounter?: number;
}

/** Explicit Cloudflare Turnstile widget bound to admin login when a site key is active. */
export function TurnstileWidget({ onToken, resetCounter = 0 }: TurnstileWidgetProps) {
  const siteKey = useTurnstileSiteKey();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let active = true;

    ensureTurnstileScript()
      .then(() => {
        if (!active || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: "admin_login",
          theme: "auto",
          callback: (tok) => onTokenRef.current(tok),
          "expired-callback": () => onTokenRef.current(""),
          "error-callback": () => onTokenRef.current(""),
        });
      })
      .catch(() => {
        onTokenRef.current("");
      });

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetCounter > 0 && widgetIdRef.current && window.turnstile) {
      onTokenRef.current("");
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetCounter]);

  if (!siteKey) return null;

  return <div ref={containerRef} className="min-h-[65px] flex items-center justify-center" />;
}
