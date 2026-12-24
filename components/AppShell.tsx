"use client";

import React, { useEffect } from "react";
import { PreferencesProvider } from "../lib/preferences";
import { BookmarksProvider } from "../lib/bookmarks";
import { ShareProvider } from "../lib/share";
import { AdminProvider } from "../lib/admin-auth";
import { AdminOverlayRoot } from "./admin/AdminOverlayRoot";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { SettingsModal } from "./SettingsModal";
import { OnboardingModal } from "./OnboardingModal";
import { SearchModal } from "./SearchModal";
import { ShareModal } from "./ShareModal";
import { AppUpdater } from "./AppUpdater";
import { ExternalLinkHandler } from "./ExternalLinkHandler";
import "../lib/navigation-events";

export function AppShell({ children }: { children: React.ReactNode }) {
  // Enable CSS :active press feedback on iOS Safari / WKWebView
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);

  return (
    <PreferencesProvider>
      <BookmarksProvider>
        <ShareProvider>
          <AdminProvider>
            <div className="flex flex-col min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] transition-colors">
              <Header />
              <main className="flex-1 pt-[calc(4rem+env(safe-area-inset-top,0px))]">{children}</main>
              <Footer />
              <SettingsModal />
              <OnboardingModal />
              <SearchModal />
              <ShareModal />
              <AdminOverlayRoot />
              <AppUpdater />
              <ExternalLinkHandler />
            </div>
          </AdminProvider>
        </ShareProvider>
      </BookmarksProvider>
    </PreferencesProvider>
  );
}
