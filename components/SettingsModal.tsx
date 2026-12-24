"use client";

import React, { useEffect, useState } from "react";
import { usePreferences, ThemeMode } from "../lib/preferences";
import { SpoilerControls } from "./SpoilerControls";
import { useIsApp } from "../lib/is-app";
import {
  checkLatestMobileRelease,
  getMobileAppPlatform,
  openExternalReleaseUrl,
  type MobileReleaseCheckResult,
} from "../lib/app-updater-utils";
import type { Update, DownloadEvent } from "@tauri-apps/plugin-updater";
import { Badge, Button, Modal, SlidingTabs } from "./ui";

export function SettingsModal() {
  const { isSettingsOpen, setIsSettingsOpen, theme, setTheme } = usePreferences();
  const inApp = useIsApp();
  const [appVersion, setAppVersion] = useState<string>(
    process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0"
  );
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [mobileRelease, setMobileRelease] = useState<MobileReleaseCheckResult | null>(null);
  const [checkStatus, setCheckStatus] = useState<string | null>(null);

  useEffect(() => {
    if (inApp) {
      import("@tauri-apps/api/app")
        .then((m) => m.getVersion())
        .then((v) => setAppVersion(v))
        .catch(() => {});
    }
  }, [inApp]);

  const mobilePlatform = inApp ? getMobileAppPlatform() : null;

  const handleManualCheck = async () => {
    setIsChecking(true);
    setCheckStatus("Checking for updates...");
    setAvailableUpdate(null);
    setMobileRelease(null);
    try {
      if (mobilePlatform) {
        const release = await checkLatestMobileRelease(appVersion, mobilePlatform);
        if (release) {
          setMobileRelease(release);
          setCheckStatus(
            mobilePlatform === "ios"
              ? `v${release.version} is available! Download the .ipa and reinstall to update.`
              : `v${release.version} is available! Download the .apk to update.`
          );
        } else {
          setCheckStatus("You are on the latest version.");
        }
        return;
      }

      const { check } = await import("@tauri-apps/plugin-updater");
      const update = await check();
      if (update) {
        setAvailableUpdate(update);
        setCheckStatus(`Update v${update.version} is available!`);
      } else {
        setCheckStatus("You are on the latest version.");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setCheckStatus(message || "Could not reach update server (offline).");
    } finally {
      setIsChecking(false);
    }
  };

  const handleInstallFromModal = async () => {
    if (!availableUpdate) return;
    setIsUpdating(true);
    setCheckStatus("Downloading update...");
    setUpdateProgress(0);

    try {
      let total = 0;
      let downloaded = 0;
      await availableUpdate.downloadAndInstall((event: DownloadEvent) => {
        if (event.event === "Started") {
          total = event.data?.contentLength || 0;
        } else if (event.event === "Progress") {
          downloaded += event.data?.chunkLength || 0;
          const pct = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
          setUpdateProgress(pct);
          setCheckStatus(`Downloading: ${pct}%`);
        } else if (event.event === "Finished") {
          setUpdateProgress(100);
          setCheckStatus("Installing and relaunching...");
        }
      });

      setTimeout(async () => {
        const { relaunch } = await import("@tauri-apps/plugin-process");
        await relaunch();
      }, 600);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setCheckStatus(`Update failed: ${message}`);
      setIsUpdating(false);
    }
  };

  return (
    <Modal
      open={isSettingsOpen}
      onOpenChange={setIsSettingsOpen}
      maxWidth="4xl"
      title="Preferences & Settings"
      description="Customize spoiler gating and display appearance."
      closeLabel="Close settings dialog"
      bodyClassName="p-5 sm:p-7 md:p-8 space-y-6"
      footer={
        <div className="w-full flex justify-end">
          <Button
            variant="primary"
            size="md"
            onClick={() => setIsSettingsOpen(false)}
          >
            Done
          </Button>
        </div>
      }
    >
        {/* Section 1: Spoiler Protection */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <svg
              className="w-4 h-4 text-[var(--accent)]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 15v2m0 0v2m0-2h2m-2 0H10m4-11a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </svg>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-main)]">
              Spoiler Protection
            </h3>
          </div>
          <SpoilerControls idPrefix="settings" />
        </section>

        {/* Section 2: Appearance & Theme */}
        <section className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <svg
              className="w-4 h-4 text-[var(--accent)]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
              />
            </svg>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-main)]">
              Appearance
            </h3>
          </div>

          <SlidingTabs
            ariaLabel="Appearance theme"
            fullWidth
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light" as ThemeMode, label: "Light" },
              { value: "dark" as ThemeMode, label: "Dark" },
              { value: "system" as ThemeMode, label: "System Auto" },
            ]}
            className="p-1 rounded-xl border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            pillClassName="border-[var(--accent-border)] bg-[var(--bg-surface)]"
            tabClassName="py-1.5 text-xs"
          />
        </section>

        {/* Section 3: In-App Updates (Desktop / Mobile App only) */}
        {inApp && (
          <section className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-main)]">
                  Application Updates
                </h3>
              </div>
              <Badge variant="neutral" size="xs" className="font-mono">
                v{appVersion} Offline App
              </Badge>
            </div>

            <div className="flex flex-col gap-3 p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[var(--text-main)]">
                    {availableUpdate
                      ? `Update v${availableUpdate.version} Ready`
                      : mobileRelease
                      ? `Update v${mobileRelease.version} Available`
                      : "App Updates"}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {checkStatus ||
                      (mobilePlatform === "ios"
                        ? "Checks GitHub Releases for newer .ipa builds."
                        : mobilePlatform === "android"
                        ? "Checks GitHub Releases for newer .apk builds."
                        : "Checks automatically on launch.")}
                  </p>
                </div>
                {mobileRelease ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openExternalReleaseUrl(mobileRelease.downloadUrl)}
                    className="shrink-0"
                  >
                    {mobilePlatform === "ios" ? "Download .ipa" : "Download .apk"}
                  </Button>
                ) : !availableUpdate ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleManualCheck}
                    disabled={isChecking}
                    className="shrink-0"
                  >
                    {isChecking ? "Checking..." : "Check for Updates"}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleInstallFromModal}
                    disabled={isUpdating}
                    className="shrink-0"
                  >
                    {isUpdating ? "Updating..." : "Update Now"}
                  </Button>
                )}
              </div>
              {updateProgress !== null && isUpdating && (
                <div
                  className="t-progress w-full bg-[var(--bg-surface)] h-1.5 border border-[var(--border-subtle)]"
                  role="progressbar"
                  aria-label="Update download progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(updateProgress)}
                >
                  <div
                    className="t-progress-fill bg-[var(--accent-solid)]"
                    style={{ "--value": Math.max(0, Math.min(1, updateProgress / 100)) } as React.CSSProperties}
                  />
                </div>
              )}
            </div>
          </section>
        )}
    </Modal>
  );
}
