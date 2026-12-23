"use client";

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useAdmin } from "../lib/admin-auth";
import { getContributorLinks, type Contributor, type ContributorLink } from "../lib/schema";
import { ContributionTemplates } from "./ContributionTemplates";
import { Badge, Button, Modal } from "./ui";

const ContributorsManager = dynamic(
  () => import("./admin/ContributorsManager").then((m) => m.ContributorsManager),
  { ssr: false }
);

function getInitials(name: string): string {
  const cleaned = name.replace(/^(u\/|@|r\/)/i, "").trim();
  const parts = cleaned.split(/[\s_\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || "??";
}

function PlatformIcon({ platform }: { platform: string }) {
  const key = platform.toLowerCase();
  if (key.includes("twitter") || key === "x") {
    return (
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (key.includes("github")) {
    return (
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>
    );
  }
  if (key.includes("discord")) {
    return (
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028z" />
      </svg>
    );
  }
  if (key.includes("reddit")) {
    return (
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5.8 11.33c.02.16.03.33.03.5 0 2.55-2.97 4.62-6.63 4.62-3.66 0-6.63-2.07-6.63-4.62 0-.18.01-.35.04-.52-.43-.26-.72-.73-.72-1.27 0-.82.66-1.48 1.48-1.48.39 0 .75.15 1.02.41 1.03-.74 2.43-1.21 3.98-1.27l.83-3.91a.36.36 0 01.43-.28l2.74.58c.19-.36.57-.61 1.01-.61.63 0 1.14.51 1.14 1.14 0 .63-.51 1.14-1.14 1.14-.61 0-1.1-.48-1.14-1.08l-2.43-.52-.74 3.49c1.52.07 2.89.54 3.91 1.27.27-.25.63-.4 1.01-.4.82 0 1.48.66 1.48 1.48 0 .56-.31 1.04-.75 1.29zM9.25 13.5c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm5.5 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-.42 2.41c-.61.61-1.77.66-2.33.66-.56 0-1.72-.05-2.33-.66-.13-.13-.13-.34 0-.47.13-.13.34-.13.47 0 .38.38 1.21.52 1.86.52.65 0 1.48-.14 1.86-.52.13-.13.34-.13.47 0 .13.13.13.34 0 .47z" />
      </svg>
    );
  }
  return (
    <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
    </svg>
  );
}

function ContributorLinkPill({ link }: { link: ContributorLink }) {
  const label = link.handle ? `${link.platform}: ${link.handle}` : link.platform;
  const baseClass =
    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] transition-colors";

  if (link.url) {
    return (
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseClass} hover:border-[var(--accent-border)] hover:text-[var(--accent)]`}
      >
        <PlatformIcon platform={link.platform} />
        <span className="truncate max-w-[190px]">{label}</span>
        <span className="text-[10px] opacity-75">↗</span>
      </a>
    );
  }

  return (
    <span className={baseClass}>
      <PlatformIcon platform={link.platform} />
      <span className="truncate max-w-[190px]">{label}</span>
    </span>
  );
}

export function ContributeClient({
  initialContributors,
}: {
  initialContributors: Contributor[];
}) {
  const { admin, overlay } = useAdmin();
  const [isManagerOpen, setIsManagerOpen] = useState(false);

  const contributors = overlay.contributors ?? initialContributors;
  const isOwner = admin?.role === "owner";

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-10 sm:py-14 space-y-12 sm:space-y-14">
      {/* Hero + GitHub Issues Banner Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-stretch border-b border-[var(--border-subtle)] pb-8 sm:pb-10">
        <div className="xl:col-span-7 space-y-4 flex flex-col justify-center">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] w-fit">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            <span>Submissions &amp; Corrections</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[var(--text-main)] font-sans">
            Contribute to the Archive
          </h1>
          <p className="text-base sm:text-lg text-[var(--text-muted)] font-serif leading-relaxed max-w-3xl">
            Od-Lagna was built to bring scattered Re:Zero author Q&amp;A entries together in one place. If you have a newly discovered author statement, spotted a mistranslation or typo, have a primary Japanese source link to verify an entry, or have a question, please open an issue on our GitHub repository.
          </p>
        </div>

        <div className="xl:col-span-5 p-6 sm:p-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col justify-between gap-5 shadow-2xs">
          <div className="space-y-2">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-semibold block">
              GitHub Issues
            </span>
            <h2 className="text-xl font-bold text-[var(--text-main)]">
              All Submissions &amp; Queries Go Through GitHub Issues
            </h2>
            <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
              Using GitHub Issues makes it easy to track suggestions, discuss fixes, and update the entries so nothing gets lost or forgotten.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <a
              href="https://github.com/PixelStarForge/Od-Lagna/issues/new"
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[var(--accent-solid)] text-white hover:bg-[var(--accent-solid-hover)] transition-colors shadow-xs text-center inline-flex items-center justify-center gap-1.5"
            >
              <span>Open GitHub Issue</span>
              <span>↗</span>
            </a>
            <a
              href="https://github.com/PixelStarForge/Od-Lagna/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-[var(--text-main)] transition-colors text-center"
            >
              View Active Issues
            </a>
          </div>
        </div>
      </div>

      {/* Contribution Categories */}
      <section className="space-y-5" aria-labelledby="ways-to-contribute">
        <div className="space-y-1">
          <h2 id="ways-to-contribute" className="text-2xl font-bold tracking-tight text-[var(--text-main)]">
            How You Can Help
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] font-mono uppercase tracking-wider">
            Four ways to help keep the archive accurate and up to date
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
            <div className="font-mono text-xs font-semibold text-[var(--accent)]">
              [NEW STATEMENTS]
            </div>
            <h3 className="text-base font-bold text-[var(--text-main)]">
              Submit Unindexed Q&amp;As
            </h3>
            <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
              Found a birthday tweet from 2014, a convention live Q&amp;A, or an interview excerpt not yet present in our archive? Send the entries and source if possible.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
            <div className="font-mono text-xs font-semibold text-[var(--verified-text)]">
              [PRIMARY CITATIONS]
            </div>
            <h3 className="text-base font-bold text-[var(--text-main)]">
              Verify Unverified Entries
            </h3>
            <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
              Many fan-translated Q&amp;As lack their original Japanese source URL. If you locate Tappei Nagatsuki&apos;s original tweet or an official permalink, let us know so we can mark it Verified.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
            <div className="font-mono text-xs font-semibold text-[var(--text-main)]">
              [CORRECTIONS]
            </div>
            <h3 className="text-base font-bold text-[var(--text-main)]">
              Correct Typos &amp; Mistranslations
            </h3>
            <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
              Spotted a misspelled character name, an inaccurate translation nuance, an erroneous story arc classification, or a misplaced topic tag? Submit a quick fix.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
            <div className="font-mono text-xs font-semibold text-[var(--text-muted)]">
              [QUESTIONS &amp; SUGGESTIONS]
            </div>
            <h3 className="text-base font-bold text-[var(--text-main)]">
              Queries &amp; Tag Suggestions
            </h3>
            <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
              Have a question about how an ambiguous Q&amp;A is categorized, or want to propose a new character tag or topic category? Feel free to open an issue.
            </p>
          </div>
        </div>
      </section>

      {/* Contributors Section */}
      <section className="space-y-5" aria-labelledby="contributors-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 id="contributors-heading" className="text-2xl font-bold tracking-tight text-[var(--text-main)]">
                Contributors
              </h2>
              <Badge variant="neutral" size="xs" className="font-mono">
                {contributors.length}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] font-mono tracking-wider">
              People who contributed data, translations, and sources to Od-Lagna
            </p>
          </div>

          {isOwner && (
            <Button variant="primary" size="sm" onClick={() => setIsManagerOpen(true)}>
              Edit Contributors
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {contributors.map((c, index) => {
            const initials = getInitials(c.username);
            const links = getContributorLinks(c);
            const primaryUrl = links.find((l) => l.url)?.url;
            return (
              <div
                key={`${c.username}-${index}`}
                className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between gap-4 shadow-2xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {c.avatar ? (
                        <img
                          src={c.avatar}
                          alt={c.username}
                          className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[var(--accent-bg)] border border-[var(--accent-border)] text-[var(--accent-text)] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        {primaryUrl ? (
                          <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-base font-bold text-[var(--text-main)] font-mono hover:text-[var(--accent)] hover:underline inline-flex items-center gap-1 truncate max-w-full"
                          >
                            <span className="truncate">{c.username}</span>
                            <span className="text-xs text-[var(--text-muted)] font-sans shrink-0">↗</span>
                          </a>
                        ) : (
                          <h3 className="text-base font-bold text-[var(--text-main)] font-mono truncate">
                            {c.username}
                          </h3>
                        )}
                        {c.contribution && (
                          <div className="text-[11px] font-mono font-semibold text-[var(--accent-text)] truncate">
                            {c.contribution}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--text-muted)] font-serif leading-relaxed">
                    {c.description}
                  </p>
                </div>

                {links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                    {links.map((link, lIdx) => (
                      <ContributorLinkPill
                        key={`${link.platform}-${link.url || link.handle || lIdx}`}
                        link={link}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Templates + Developers Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 space-y-5" aria-labelledby="templates-heading">
          <div className="space-y-1">
            <h2 id="templates-heading" className="text-2xl font-bold tracking-tight text-[var(--text-main)]">
              Issue Templates
            </h2>
            <p className="text-sm text-[var(--text-muted)] font-serif">
              Copy the appropriate template below, fill in your details, and paste it directly into a new GitHub Issue.
            </p>
          </div>
          <ContributionTemplates />
        </section>

        <section className="xl:col-span-4 p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-4">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-semibold block">
            For Developers
          </span>
          <h2 className="text-lg font-bold text-[var(--text-main)]">
            Prefer Submitting a Pull Request?
          </h2>
          <p className="text-sm text-[var(--text-muted)] font-serif leading-relaxed">
            If you prefer working directly with code, you can clone or fork the repository, use the local admin tool with{" "}
            <code className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-xs text-[var(--text-main)]">
              npm run admin
            </code>{" "}
            to add or edit entries in{" "}
            <code className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-xs text-[var(--text-main)]">
              content/qna/
            </code>
            , validate with{" "}
            <code className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-xs text-[var(--text-main)]">
              npm run build
            </code>
            , and open a pull request on GitHub.
          </p>
          <div className="pt-2">
            <a
              href="https://github.com/PixelStarForge/Od-Lagna"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-mono font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1"
            >
              <span>View GitHub Repository</span>
              <span>↗</span>
            </a>
          </div>
        </section>
      </div>

      {/* Bottom Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[var(--border-subtle)]">
        <Link
          href="/about"
          className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors"
        >
          ← About Od-Lagna
        </Link>
        <Link
          href="/browse"
          className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[var(--accent-solid)] text-white hover:bg-[var(--accent-solid-hover)] transition-colors shadow-xs"
        >
          Browse the Archive →
        </Link>
      </div>

      {/* Owner-Only Inline Contributor Manager Modal */}
      {isOwner && (
        <Modal
          open={isManagerOpen}
          onOpenChange={setIsManagerOpen}
          title="Manage Contributors"
          description="Add, reorder, or attach multiple social IDs per contributor."
          maxWidth="4xl"
          contentClassName="lg:max-w-5xl"
          bodyClassName="p-5 sm:p-6"
        >
          <ContributorsManager
            initialList={contributors}
            onSaved={() => setIsManagerOpen(false)}
            onClose={() => setIsManagerOpen(false)}
          />
        </Modal>
      )}
    </div>
  );
}
