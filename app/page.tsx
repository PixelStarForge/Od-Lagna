import Link from "next/link";
import {
  getContentStats,
  getAllArcs,
  getAllIfRoutes,
  getIfStories,
  getSideStories,
  getAllTwitterShortStories,
} from "../lib/content-loader";
import { getAnimeCatalog } from "../lib/anime-loader";
import { SearchHeroButton } from "../components/SearchHeroButton";
import { HomeDownloadSection } from "../components/HomeDownloadSection";
import { buttonVariants } from "../components/ui";

export default function HomePage() {
  const stats = getContentStats();
  const arcs = getAllArcs();
  const ifRoutes = getAllIfRoutes();
  const ifStories = getIfStories();
  const sideStories = getSideStories();
  const twitterStories = getAllTwitterShortStories();
  const animeReleases = getAnimeCatalog().filter(
    (item) => item.status !== "planned" && item.type !== "break-time"
  );

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-10 sm:py-16 space-y-16">
      {/* Hero Section */}
      <section className="text-center max-w-3xl mx-auto space-y-6">
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[var(--text-main)] text-balance">
          Every Piece of Re:Zero Lore.{" "}
          <span className="text-[var(--accent)] italic">One Searchable Archive.</span>
        </h1>

        <p className="text-base sm:text-lg text-[var(--text-muted)] max-w-2xl mx-auto leading-relaxed">
          Od-Lagna brings together author <strong className="text-[var(--text-main)] font-semibold">Tappei Nagatsuki</strong>&apos;s Q&amp;As, anime live-tweets, character dossiers, relationships, power systems, world timeline, and side stories — all with granular spoiler controls.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/browse"
            className={buttonVariants({ variant: "primary", size: "lg" })}
          >
            Browse Archive
          </Link>
          <SearchHeroButton />
        </div>
      </section>

      {/* Live Stats Overview */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Archive Overview
          </h2>
          <span className="text-xs font-mono text-[var(--text-muted)]">Updated at build time</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <p className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase">Q&amp;As &amp; Trivia</p>
            <p className="text-3xl font-extrabold text-[var(--text-main)] mt-1 font-mono">
              {stats.totalCount}
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1 font-medium">Indexed archive statements</p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <p className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase">Verified Citations</p>
            <p className="text-3xl font-extrabold text-[var(--verified-text)] mt-1 font-mono">
              {stats.verifiedCount}
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1 font-medium">With primary source URLs</p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <p className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase">Canon Arcs</p>
            <p className="text-3xl font-extrabold text-[var(--text-main)] mt-1 font-mono">
              {arcs.length}
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1 font-medium">Arc 1 through Arc 10</p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <p className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase">Alternate Stories</p>
            <p className="text-3xl font-extrabold text-[var(--text-main)] mt-1 font-mono">
              {ifRoutes.length}
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1 font-medium">IF Routes &amp; Side Stories</p>
          </div>

          <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] col-span-2 md:col-span-1">
            <p className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase">Twitter Stories</p>
            <p className="text-3xl font-extrabold text-[var(--accent)] mt-1 font-mono">
              {twitterStories.length}
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1 font-medium">Author Threads</p>
          </div>
        </div>
      </section>

      {/* Intentional Empty State / Population Notice */}
      {stats.totalCount === 0 && (
        <section className="p-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center mx-auto">
            <svg className="w-6 h-6 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-[var(--text-main)]">
              No Entries Available Yet
            </h3>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              The Od-Lagna engine, spoiler filtration system, and search indices are active with 0 placeholder entries.
              Real Q&amp;As will be ingested into <code className="px-1.5 py-0.5 rounded text-xs bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">content/qna/</code> using the local admin tool.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/browse"
              className="text-xs font-semibold px-4 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--text-muted)] transition-colors"
            >
              Explore Browse Interface →
            </Link>
          </div>
        </section>
      )}

      {/* Canon Arcs Progression Spine */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-4">
          <div>
            <div className="flex items-center justify-between sm:block">
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight">
                Canonical Story Progression
              </h2>
              <Link
                href="/browse"
                className="sm:hidden text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 ml-2"
              >
                Browse →
              </Link>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              The linear story spine mapped to the spoiler-cutoff slider.
            </p>
          </div>
          <Link
            href="/browse"
            className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
          >
            View in Browse →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {arcs.map((arc) => {
            const count = stats.arcCounts[arc.slug] || 0;
            return (
              <Link
                key={arc.slug}
                href={`/browse?arc=${arc.slug}`}
                className="group p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] group-hover:text-[var(--accent-text)] group-hover:bg-[var(--accent-bg)] transition-colors">
                      Arc {arc.order}
                    </span>
                    <span className="text-xs font-mono font-medium text-[var(--text-muted)]">
                      {count} Q&amp;A
                    </span>
                  </div>
                  <h3 className="font-semibold text-base text-[var(--text-main)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                    {arc.name}
                  </h3>
                </div>
                <div className="text-xs text-[var(--text-muted)] font-medium flex items-center gap-1 group-hover:text-[var(--accent)]">
                  <span>Filter arc</span>
                  <span>→</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* IF Routes */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-4">
          <div>
            <div className="flex items-center justify-between sm:block">
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight">
                IF Routes
              </h2>
              <Link
                href="/ifs"
                className="sm:hidden text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 ml-2"
              >
                View All →
              </Link>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Alternate divergence routes exploring alternate choices made by Natsuki Subaru.
            </p>
          </div>
          <Link
            href="/ifs"
            className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
          >
            View All IF Routes →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {ifStories.map((route) => {
            const count = stats.arcCounts[route.slug] || 0;
            return (
              <Link
                key={route.slug}
                href={`/ifs/${route.slug}`}
                className="group p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between space-y-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--accent)]">
                      {route.name}
                    </span>
                    <span className="text-xs font-mono font-medium text-[var(--text-muted)]">
                      {count} Q&amp;A
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-muted)]">
                    {route.divergesFrom
                      ? `Diverges from ${route.divergesFrom.replace("-", " ").toUpperCase()}`
                      : "Independent divergence"}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Side Stories */}
      {sideStories.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-4">
            <div>
              <div className="flex items-center justify-between sm:block">
                <h2 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight">
                  Side Stories
                </h2>
                <Link
                  href="/side-stories"
                  className="sm:hidden text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 ml-2"
                >
                  View All →
                </Link>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                Canonical standalone tales expanding the world beyond the main progression spine.
              </p>
            </div>
            <Link
              href="/side-stories"
              className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
            >
              View All Side Stories →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {sideStories.map((route) => {
              const count = stats.arcCounts[route.slug] || 0;
              return (
                <Link
                  key={route.slug}
                  href={`/side-stories/${route.slug}`}
                  className="group p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between space-y-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[var(--accent)]">
                        {route.name}
                      </span>
                      <span className="text-xs font-mono font-medium text-[var(--text-muted)]">
                        {count} Q&amp;A
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text-muted)]">
                      Timeline: {route.timeline || "Canonical standalone"}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Twitter Short Stories */}
      {twitterStories.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-4">
            <div>
              <div className="flex items-center justify-between sm:block">
                <h2 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight">
                  Twitter Short Stories
                </h2>
                <Link
                  href="/twitter-short-stories"
                  className="sm:hidden text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 ml-2"
                >
                  View All →
                </Link>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                Official short stories published directly to Twitter by author Tappei Nagatsuki.
              </p>
            </div>
            <Link
              href="/twitter-short-stories"
              className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
            >
              View All Twitter Stories →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {twitterStories.slice(0, 3).map((story) => (
              <Link
                key={story.id}
                href={`/twitter-short-stories?id=${story.id}`}
                className="group p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--accent)] group-hover:text-[var(--accent-hover)] transition-colors line-clamp-1">
                      {story.title || `Twitter Short Story #${story.id}`}
                    </span>
                    <span className="text-xs font-mono font-medium text-[var(--text-muted)] shrink-0 ml-2">
                      #{story.id}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                    {story.story}
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)]/60 flex items-center justify-between text-xs font-mono text-[var(--text-muted)]">
                  <span className="truncate max-w-[150px]">{story.characters.slice(0, 2).join(", ")}{story.characters.length > 2 ? "..." : ""}</span>
                  <span>{story.date}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Anime Broadcast Commentary */}
      {animeReleases.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-4">
            <div>
              <div className="flex items-center justify-between sm:block">
                <h2 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight">
                  Anime Broadcast Commentary
                </h2>
                <Link
                  href="/anime"
                  className="sm:hidden text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 ml-2"
                >
                  View All →
                </Link>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                Author Tappei Nagatsuki&apos;s real-time broadcast live-tweets and episode context.
              </p>
            </div>
            <Link
              href="/anime"
              className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
            >
              View All Anime Releases →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {animeReleases.slice(0, 6).map((release) => {
              const isAnnounced = release.status === "announced";
              if (isAnnounced) {
                return (
                  <div
                    key={release.id}
                    className="p-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] flex flex-col justify-between space-y-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-main)]">
                          {release.title}
                        </span>
                        <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full border border-[var(--unverified-border)] bg-[var(--unverified-bg)] text-[var(--unverified-text)] shrink-0">
                          {release.year}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--text-muted)] line-clamp-1">
                        {release.synopsis}
                      </p>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-mono italic">
                      In Production
                    </div>
                  </div>
                );
              }

              return (
                <Link
                  key={release.id}
                  href={`/anime/${release.id}`}
                  className="group p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)] transition-[color,background-color,border-color,box-shadow,filter] duration-200 flex flex-col justify-between space-y-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[var(--accent)]">
                        {release.title}
                      </span>
                      <span className="text-xs font-mono font-medium text-[var(--text-muted)]">
                        {release.year}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text-muted)] line-clamp-1">
                      {release.synopsis}
                    </p>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] font-medium flex items-center gap-1 group-hover:text-[var(--accent)]">
                    <span>View Commentary</span>
                    <span className="group-hover:translate-x-0.5 transition-transform">→</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Download Offline App Section */}
      <HomeDownloadSection totalCount={stats.totalCount} />
    </div>
  );
}
