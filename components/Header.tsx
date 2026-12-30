"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { usePreferences } from "../lib/preferences";
import { getRandomEntryId } from "../lib/random-entry";
import { preloadSearchIndex } from "../lib/search-index";
import { dispatchUrlChange } from "../lib/navigation-events";
import { useBookmarks } from "../lib/bookmarks";
import { useIsApp } from "../lib/is-app";
import { useAdmin } from "../lib/admin-auth";
import {
  Badge,
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const inApp = useIsApp();
  const {
    theme,
    setTheme,
    setIsSettingsOpen,
    setIsSearchOpen,
    spoilerArc,
    allowedIfRoutes,
  } = usePreferences();
  const { bookmarkCount, mounted: bookmarksMounted } = useBookmarks();
  const { admin: adminUser } = useAdmin();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isRolling, setIsRolling] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  // Close mobile menu on route change during render
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setIsMobileMenuOpen(false);
  }

  // Close mobile menu on Escape and lock body scroll while open
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isMobileMenuOpen]);

  const handleSurpriseMe = async () => {
    if (isRolling) return;
    setIsRolling(true);
    try {
      const randomId = await getRandomEntryId(spoilerArc, allowedIfRoutes);
      if (randomId) {
        const targetUrl = `/qna?id=${randomId}`;
        router.push(targetUrl);
        dispatchUrlChange(targetUrl);
      }
    } finally {
      setIsRolling(false);
    }
  };

  const toggleTheme = () => {
    if (theme === "light") {
      setTheme("dark");
    } else if (theme === "dark") {
      setTheme("system");
    } else {
      setTheme("light");
    }
  };

  const isBrowseActive = pathname === "/browse" || pathname?.startsWith("/browse/");
  const isCharactersActive = pathname?.startsWith("/characters");
  const isRelationshipsActive = pathname === "/relationships" || pathname?.startsWith("/relationships/");
  const isCharactersGroupActive = isCharactersActive || isRelationshipsActive;
  const isAnimeActive = pathname?.startsWith("/anime");
  const isTimelineActive = pathname === "/timeline" || pathname?.startsWith("/timeline");
  const isConstellationActive = pathname === "/constellation" || pathname?.startsWith("/constellation");
  const isPowerSystemActive = pathname === "/power-system" || pathname?.startsWith("/power-system/");
  const isGuideActive =
    pathname === "/guide" ||
    pathname?.startsWith("/guide") ||
    pathname === "/reading-guide" ||
    pathname?.startsWith("/reading-guide");
  const isStoriesActive =
    pathname?.startsWith("/side-stories") ||
    pathname?.startsWith("/ifs") ||
    pathname?.startsWith("/stories") ||
    pathname?.startsWith("/twitter-short-stories");
  const isMoreActive = pathname === "/about" || pathname === "/contribute" || isGuideActive;

  return (
    <header className="fixed top-0 inset-x-0 z-40 w-full pt-[env(safe-area-inset-top,0px)] border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/95 backdrop-blur-none transition-colors">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Logo and Brand */}
        <div className="flex items-center gap-2 sm:gap-3 xl:gap-5 shrink-0">
          <Link href="/" aria-label="Od-Lagna Home" className="group flex items-center gap-2 text-decoration-none shrink-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[var(--accent-solid)] text-white flex items-center justify-center font-bold text-xs sm:text-sm shadow-xs group-hover:bg-[var(--accent-solid-hover)] transition-colors">
              Ω
            </span>
            <div className="hidden sm:flex flex-col">
              <span className="font-bold text-base sm:text-lg tracking-tight text-[var(--text-main)] group-hover:text-[var(--accent)] transition-colors leading-tight">
                Od-Lagna
              </span>
              <span className="text-xs uppercase font-mono tracking-wider text-[var(--text-muted)] font-medium hidden xl:inline">
                Re:Zero Lore Archive
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 shrink-0">
            <Link
              href="/browse"
              aria-current={isBrowseActive ? "page" : undefined}
              className={`px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isBrowseActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              Browse
            </Link>
            {/* Characters Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`px-2.5 xl:px-3 whitespace-nowrap ${
                  isCharactersGroupActive
                    ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)] data-open:bg-[var(--bg-elevated)] data-open:text-[var(--text-main)]"
                }`}
              >
                <span>Characters</span>
                <svg
                  className="t-acc-chevron w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" vectorEffect="non-scaling-stroke" />
                </svg>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  render={<Link href="/characters" />}
                  className={isCharactersActive ? "bg-[var(--bg-elevated)]" : undefined}
                >
                  <div className={`font-medium text-xs sm:text-sm ${isCharactersActive ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Character Database
                  </div>
                  <div className={`text-xs ${isCharactersActive ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Profiles, debut arcs &amp; linked Q&amp;As
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link href="/relationships" />}
                  className={isRelationshipsActive ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                >
                  <div className={`font-medium text-xs sm:text-sm ${isRelationshipsActive ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Relationships
                  </div>
                  <div className={`text-xs ${isRelationshipsActive ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Interactive concentric radial graph
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Link
              href="/anime"
              aria-current={isAnimeActive ? "page" : undefined}
              className={`px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isAnimeActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              Anime
            </Link>
            <Link
              href="/timeline"
              aria-current={isTimelineActive ? "page" : undefined}
              className={`px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isTimelineActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              Timeline
            </Link>
            <Link
              href="/constellation"
              aria-current={isConstellationActive ? "page" : undefined}
              className={`px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isConstellationActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              Constellations
            </Link>
            <Link
              href="/power-system"
              aria-current={isPowerSystemActive ? "page" : undefined}
              className={`px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isPowerSystemActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              Power System
            </Link>

            {/* Stories Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`px-2.5 xl:px-3 whitespace-nowrap ${
                  isStoriesActive
                    ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)] data-open:bg-[var(--bg-elevated)] data-open:text-[var(--text-main)]"
                }`}
              >
                <span>Stories</span>
                <svg
                  className="t-acc-chevron w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" vectorEffect="non-scaling-stroke" />
                </svg>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  render={<Link href="/side-stories" />}
                  className={pathname?.startsWith("/side-stories") ? "bg-[var(--bg-elevated)]" : undefined}
                >
                  <div className={`font-medium text-xs sm:text-sm ${pathname?.startsWith("/side-stories") ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Side Stories
                  </div>
                  <div className={`text-xs ${pathname?.startsWith("/side-stories") ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Canon side stories
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link href="/ifs" />}
                  className={pathname?.startsWith("/ifs") ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                >
                  <div className={`font-medium text-xs sm:text-sm ${pathname?.startsWith("/ifs") ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    IF Routes
                  </div>
                  <div className={`text-xs ${pathname?.startsWith("/ifs") ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Alternative what-if timelines
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link href="/twitter-short-stories" />}
                  className={pathname?.startsWith("/twitter-short-stories") ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                >
                  <div className={`font-medium text-xs sm:text-sm ${pathname?.startsWith("/twitter-short-stories") ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Twitter Short Stories
                  </div>
                  <div className={`text-xs ${pathname?.startsWith("/twitter-short-stories") ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Short Story on Twitter
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* More Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                className={`px-2.5 xl:px-3 whitespace-nowrap ${
                  isMoreActive
                    ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)] data-open:bg-[var(--bg-elevated)] data-open:text-[var(--text-main)]"
                }`}
              >
                <span>More</span>
                <svg
                  className="t-acc-chevron w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" vectorEffect="non-scaling-stroke" />
                </svg>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  render={<Link href="/guide" />}
                  className={isGuideActive ? "bg-[var(--bg-elevated)]" : undefined}
                >
                  <div className={`font-medium text-xs sm:text-sm ${isGuideActive ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Reading Guide
                  </div>
                  <div className={`text-xs ${isGuideActive ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Post-anime novel &amp; manga guide
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link href="/about" />}
                  className={pathname === "/about" ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                >
                  <div className={`font-medium text-xs sm:text-sm ${pathname === "/about" ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    About
                  </div>
                  <div className={`text-xs ${pathname === "/about" ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    About this Website
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link href="/contribute" />}
                  className={pathname === "/contribute" ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                >
                  <div className={`font-medium text-xs sm:text-sm ${pathname === "/contribute" ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                    Contribute
                  </div>
                  <div className={`text-xs ${pathname === "/contribute" ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                    Contribution guidelines &amp; templates
                  </div>
                </DropdownMenuItem>
                {!inApp && (
                  <DropdownMenuItem
                    render={<Link href="/download" />}
                    className={pathname === "/download" ? "bg-[var(--bg-elevated)] mt-0.5" : "mt-0.5"}
                  >
                    <div className={`font-medium text-xs sm:text-sm ${pathname === "/download" ? "text-[var(--accent)] font-semibold" : "text-[var(--text-main)]"}`}>
                      Download App
                    </div>
                    <div className={`text-xs ${pathname === "/download" ? "text-[var(--accent)] opacity-85" : "text-[var(--text-muted)]"}`}>
                      Windows, Mac, Linux, Android &amp; iOS
                    </div>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  render={
                    <a
                      href="https://github.com/PixelStarForge/Od-Lagna"
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                  className="flex-row items-center justify-between text-xs sm:text-sm text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  <span>GitHub Repository</span>
                  <span className="text-xs text-[var(--text-muted)]">↗</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
        </div>

        {/* Search trigger & Control buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Search Trigger Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsSearchOpen(true)}
            onMouseEnter={preloadSearchIndex}
            onFocus={preloadSearchIndex}
            aria-label="Search archive... (press / or Cmd+K)"
            className="px-2 sm:px-3 text-[var(--text-muted)] hover:text-[var(--text-main)] font-normal"
          >
            <svg
              className="w-4 h-4 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <span className="hidden md:inline lg:hidden xl:inline text-xs sm:text-sm">Search archive...</span>
            <Badge variant="kbd" size="xs" className="hidden sm:inline-flex">
              /
            </Badge>
          </Button>

          {/* Surprise Me / Random Entry Button */}
          <Button
            variant="secondary"
            size="icon"
            onClick={handleSurpriseMe}
            disabled={isRolling}
            aria-label="Discover a random lore statement"
            title="Surprise Me — Discover a random spoiler-safe statement"
            className="group text-[var(--text-muted)] hover:text-[var(--accent)]"
          >
            <svg
              className={`w-4 h-4 transition-transform duration-300 ${
                isRolling ? "animate-spin text-[var(--accent)]" : "group-hover:rotate-45"
              }`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="3" strokeWidth="2" />
              <circle cx="8" cy="8" r="1.5" fill="currentColor" />
              <circle cx="16" cy="8" r="1.5" fill="currentColor" />
              <circle cx="12" cy="12" r="1.5" fill="currentColor" />
              <circle cx="8" cy="16" r="1.5" fill="currentColor" />
              <circle cx="16" cy="16" r="1.5" fill="currentColor" />
            </svg>
          </Button>

          {/* Saved Hub Quick Access */}
          <Link
            href="/saved"
            aria-label={`Saved bookmarks (${bookmarksMounted ? bookmarkCount : 0} items)`}
            title={`Saved bookmarks (${bookmarksMounted ? bookmarkCount : 0} items)`}
            className={buttonVariants({
              variant: "secondary",
              size: "icon",
              className: `relative ${
                pathname === "/saved"
                  ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`,
            })}
          >
            <svg
              className="w-4 h-4"
              fill={pathname === "/saved" ? "currentColor" : "none"}
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={pathname === "/saved" ? 2 : 1.75}
                d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
              />
            </svg>
            {bookmarksMounted && (
              <span
                className="t-badge absolute top-1.5 right-1.5"
                data-open={bookmarkCount > 0 ? "true" : "false"}
                aria-hidden="true"
              >
                <span className="t-badge-dot w-2 h-2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-surface)]" />
              </span>
            )}
          </Link>

          {/* Quick Theme Toggle Button */}
          <Button
            variant="secondary"
            size="icon"
            onClick={toggleTheme}
            aria-label={`Current theme: ${theme}. Click to switch theme.`}
            title={`Current theme: ${theme}. Click to switch.`}
            className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <span className="t-icon-swap" data-state={theme === "dark" ? "a" : "b"}>
              <span className="t-icon" data-icon="a">
                <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
                  />
                </svg>
              </span>
              <span className="t-icon" data-icon="b">
                {theme === "light" ? (
                  <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" strokeWidth={2} />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
                    />
                  </svg>
                ) : (
                  <svg className="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                )}
              </span>
            </span>
          </Button>

          {/* Settings Button */}
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setIsSettingsOpen(true)}
            aria-label="Open Preferences and Spoiler Settings"
            title="Spoiler & Preferences Settings"
            className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
          </Button>

          {/* Admin / Profile Button */}
          <Link
            href="/admin"
            aria-label={adminUser ? `Admin Studio (${adminUser.username})` : "Admin / Profile"}
            title={adminUser ? `Signed in as ${adminUser.username} (${adminUser.role})` : "Admin / Profile"}
            className={buttonVariants({
              variant: "secondary",
              size: "icon",
              className: `relative ${
                pathname?.startsWith("/admin")
                  ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`,
            })}
          >
            <svg
              className="w-4 h-4"
              fill={pathname?.startsWith("/admin") ? "currentColor" : "none"}
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={pathname?.startsWith("/admin") ? 2 : 1.75}
                d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
              />
            </svg>
            {adminUser && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-[var(--bg-surface)]" />
            )}
          </Link>

          {/* Mobile Menu Toggle Button */}
          <Button
            variant="secondary"
            size="icon"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? "Close menu" : "Open navigation menu"}
            aria-expanded={isMobileMenuOpen}
            className="lg:hidden text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <span className="t-icon-swap" data-state={isMobileMenuOpen ? "b" : "a"}>
              <span className="t-icon" data-icon="a">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </span>
              <span className="t-icon" data-icon="b">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </span>
            </span>
          </Button>
        </div>
      </div>

      {/* Mobile Navigation Dropdown Menu */}
      {isMobileMenuOpen && (
        <>
          <div
            className="fixed inset-x-0 bottom-0 top-[calc(4rem+env(safe-area-inset-top,0px))] z-30 bg-black/40 lg:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <nav
            role="dialog"
            aria-label="Mobile navigation"
            className="relative z-40 t-panel-in-top ui-mobile-menu-scroll lg:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 space-y-3 shadow-lg overflow-y-auto ui-scrollbar"
          >
          {/* Section: Explore */}
          <div className="space-y-1">
            <div className="px-3 pt-1 pb-1 text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Explore
            </div>
            <Link
              href="/"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Home</span>
              <span className={`text-xs font-mono ${pathname === "/" ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Index
              </span>
            </Link>
            <Link
              href="/browse"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isBrowseActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Browse Q&amp;A</span>
              <span className={`text-xs font-mono ${isBrowseActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Archive
              </span>
            </Link>
            <Link
              href="/characters"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isCharactersActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Characters</span>
              <span className={`text-xs font-mono ${isCharactersActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Database
              </span>
            </Link>
            <Link
              href="/relationships"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isRelationshipsActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Relationships</span>
              <span className={`text-xs font-mono ${isRelationshipsActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Graph
              </span>
            </Link>
            <Link
              href="/anime"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isAnimeActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Anime Comments</span>
              <span className={`text-xs font-mono ${isAnimeActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Episodes
              </span>
            </Link>
            <Link
              href="/timeline"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isTimelineActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>World Timeline</span>
              <span className={`text-xs font-mono ${isTimelineActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                History
              </span>
            </Link>
            <Link
              href="/constellation"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isConstellationActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Constellations</span>
              <span className={`text-xs font-mono ${isConstellationActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                3D Sky
              </span>
            </Link>
            <Link
              href="/power-system"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isPowerSystemActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Power System</span>
              <span className={`text-xs font-mono ${isPowerSystemActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Codex
              </span>
            </Link>
          </div>

          {/* Section: Stories & Lore */}
          <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
            <div className="px-3 pt-1 pb-1 text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Stories &amp; Lore
            </div>
            <Link
              href="/side-stories"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname?.startsWith("/side-stories")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Side Stories</span>
              <span className={`text-xs font-mono ${pathname?.startsWith("/side-stories") ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Canon
              </span>
            </Link>
            <Link
              href="/ifs"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname?.startsWith("/ifs")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>IF Routes</span>
              <span className={`text-xs font-mono ${pathname?.startsWith("/ifs") ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                What-If
              </span>
            </Link>
            <Link
              href="/twitter-short-stories"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname?.startsWith("/twitter-short-stories")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Twitter Short Stories</span>
              <span className={`text-xs font-mono ${pathname?.startsWith("/twitter-short-stories") ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Twitter
              </span>
            </Link>
          </div>

          {/* Section: Project */}
          <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
            <div className="px-3 pt-1 pb-1 text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Project &amp; Guides
            </div>
            <Link
              href="/guide"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isGuideActive
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Reading Guide</span>
              <span className={`text-xs font-mono ${isGuideActive ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Novels
              </span>
            </Link>
            <Link
              href="/about"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/about"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>About</span>
              <span className={`text-xs font-mono ${pathname === "/about" ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Info
              </span>
            </Link>
            <Link
              href="/contribute"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/contribute"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span>Contribute</span>
              <span className={`text-xs font-mono ${pathname === "/contribute" ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Guide
              </span>
            </Link>
            {!inApp && (
              <Link
                href="/download"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  pathname === "/download"
                    ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <span>Download App</span>
              </Link>
            )}
            <a
              href="https://github.com/PixelStarForge/Od-Lagna"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <span>GitHub Repository</span>
              <span className="text-xs font-mono text-[var(--text-muted)]">↗</span>
            </a>
          </div>

          {/* Section: Admin & Profile */}
          <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
            <div className="px-3 pt-1 pb-1 text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Admin &amp; Profile
            </div>
            <Link
              href="/admin"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                pathname?.startsWith("/admin")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{adminUser ? `Admin: ${adminUser.username}` : "Admin / Sign In"}</span>
                {adminUser && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
              </span>
              <span className={`text-xs font-mono ${pathname?.startsWith("/admin") ? "text-[var(--accent)] font-medium" : "text-[var(--text-muted)]"}`}>
                Studio
              </span>
            </Link>
          </div>

          {/* Surprise Me / Action button in Mobile */}
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setIsMobileMenuOpen(false);
                handleSurpriseMe();
              }}
              disabled={isRolling}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-elevated)] transition-colors text-left cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <svg
                  className={`w-4 h-4 shrink-0 transition-transform duration-300 ${
                    isRolling ? "animate-spin text-[var(--accent)]" : "group-hover:rotate-45"
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <rect x="3" y="3" width="18" height="18" rx="3" strokeWidth="2" />
                  <circle cx="8" cy="8" r="1.5" fill="currentColor" />
                  <circle cx="16" cy="8" r="1.5" fill="currentColor" />
                  <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                  <circle cx="8" cy="16" r="1.5" fill="currentColor" />
                  <circle cx="16" cy="16" r="1.5" fill="currentColor" />
                </svg>
                <span>Surprise Me</span>
              </div>
              <span className="text-xs font-mono text-[var(--accent)] font-semibold">Random Lore</span>
            </button>
          </div>
        </nav>
        </>
      )}
    </header>
  );
}
