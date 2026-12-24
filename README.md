# Od-Lagna

A comprehensive, searchable, spoiler-safe *Re:Zero kara Hajimeru Isekai Seikatsu* lore archive — bringing together author **Tappei Nagatsuki**'s Q&As, interviews, anime live-tweets, character dossiers, an interactive relationship graph, power systems, world chronology, 3D constellations, IF routes, and side stories.

[![Release](https://img.shields.io/github/v/release/PixelStarForge/Od-Lagna?style=flat-square&color=b91c1c)](https://github.com/PixelStarForge/Od-Lagna/releases/latest)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-informational?style=flat-square)](https://github.com/PixelStarForge/Od-Lagna/releases/latest)
[![Next.js](https://img.shields.io/badge/Next.js-16%20Turbopack-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

[Web App](https://od-lagna.pages.dev) | [Download Apps](https://od-lagna.pages.dev/download) | [Browse Archive](https://od-lagna.pages.dev/browse) | [Characters](https://od-lagna.pages.dev/characters) | [Relationships](https://od-lagna.pages.dev/relationships) | [Anime Commentary](https://od-lagna.pages.dev/anime) | [Timeline](https://od-lagna.pages.dev/timeline) | [Constellations](https://od-lagna.pages.dev/constellation) | [Power System](https://od-lagna.pages.dev/power-system) | [IF Routes](https://od-lagna.pages.dev/ifs) | [Reading Guide](https://od-lagna.pages.dev/guide)

![Od-Lagna Interface (Light and Dark Theme)](public/screenshots/hero-split.png)

---

## Overview

Over the past decade, *Re:Zero* author Tappei Nagatsuki has answered thousands of fan questions across Twitter sessions, convention panels, art books, and magazine interviews, alongside live-tweeting scene-by-scene commentary for television broadcasts. These responses provide indispensable context on cut light novel content, worldbuilding, and alternate timelines, but have historically remained scattered across forums, pastebins, and archived web pages.

Od-Lagna unifies these statements alongside structured character profiles, an interactive relationship graph, power system codex, 400-year world timeline, 3D starfield, and post-anime reading guide — all behind a single global spoiler cutoff. Available both as a fast web app and as self-contained offline desktop and mobile applications.

---

## Core Features

- **Granular Spoiler Protection:** Filter content across **Arc 1 through Arc 10** with independent toggles for each IF route and side story. Material beyond your cutoff stays masked until you explicitly reveal it.
- **Instant Client-Side Search:** Fast Fuse.js search with advanced filters (include/exclude words, exact phrase, category, arc, verified-only) across **4,181** Q&As, **35** trivia entries, **132** character profiles, power system entries, and Twitter short stories — with zero server queries.
- **Character Profiles:** **132** character dossiers with debut arcs, Japanese names, arc-gated aliases, affiliations, Divine Protections/Authorities, and linked Q&As and trivia.
- **Interactive Relationship Graph (`/relationships`):** Concentric radial ego graph with typed, directional two-way bonds (including `husband`/`wife`, romantic, family, friendship, loyalty, rival, enemy, and more), arc-by-arc evolution scrubber, IF-route divergence diff mode, shortest-path finder, search-to-highlight, navigation history breadcrumbs, PNG export, keyboard shortcuts, and touch pinch-to-zoom. *(Currently seeded with temporary placeholder data for preview.)*
- **Anime Broadcast Commentary:** **4,085** author live-tweets, production trivia notes, and scene explanations organized across **98** episodes and **5** releases (Season 1 through Season 4), with direct links to original tweet sources.
- **Interactive World Timeline:** Continuous 2D canvas covering **6** canonical eras and IF route divergence points spanning over 400 years, with semantic zoom, minimap scrubbing, and spoiler-aware filtering.
- **3D Constellations (`/constellation`):** Interactive Three.js celestial sphere mapping **14** constellations, **58** stars, and **13** Re:Zero character-star connections with smooth fly-to transitions.
- **Power System (`/power-system`):** Spoiler-protected codex organized across **10** categories (Authorities, Divine Protections, Magic, Spirits, Flow Method, Curses, Contracts, Metias, Enchanted Swords, and Techniques).
- **IF Routes, Side Stories & Twitter Short Stories:** Directories covering **10** what-if routes, **2** canon side stories, and **6** Twitter short stories with linked author commentary.
- **Post-Anime Reading Guide (`/guide`):** Structured guide helping anime viewers pick up the light novels, web novel, and side stories.
- **Bookmarks & Backup:** Save entries locally, filter/sort your collection, and export/import portable backups.
- **Share & Quote Cards:** Generate and export PNG quote cards with verification badges for sharing on Discord, X/Twitter, and forums.
- **Offline Desktop & Mobile Apps:** Tauri v2 builds for Windows, macOS, Linux (with automatic in-place updates via GitHub Releases), plus Android `.apk` and iOS `.ipa` builds (with latest-release update notifications).
- **Verified Citations:** Every Q&A and trivia entry tracks its primary source with verification status badges.

---

## Interface Showcase

| Browse & Filters | Anime Commentary | IF Routes Directory | Spoiler Protection |
| :---: | :---: | :---: | :---: |
| ![Browse Archive](public/screenshots/browsing.png) | ![Anime Broadcast Commentary](public/screenshots/anime.png) | ![IF Routes Directory](public/screenshots/if-routes.png) | ![Spoiler Protection Settings](public/screenshots/spoiler-protection.png) |
| Searchable archive with character, topic, and arc filters. | Season catalog and episode broadcast live-tweets. | Hubs for alternate storylines and author supplements. | Arc-level gating with independent IF route toggles. |

---

## Contributing

Community contributions keep the archive accurate, properly cited, and up to date.

### How to Submit Content
- **New Q&As, Relationships & Commentary:** Open a GitHub Issue with the content, relevant arc/episode/IF route, character/topic tags, and a verifiable primary source link.
- **Google Doc Submission:** Provide entries directly via the [Public Submission Document](https://docs.google.com/document/d/1-yXkWranORjknet7cxOGEhOuafEilxk6Oaj6-fSMOFw/edit?tab=t.isa9vixpx82s#heading=h.3zujftrfbgoi).
- **Reddit Inquiries:** Direct questions, corrections, or raw transcripts to [u/Mildly_Confused_NPC](https://www.reddit.com/user/Mildly_Confused_NPC) on Reddit.
- **Source Verification:** If an entry is marked unverified and you have the original Japanese source, submit an issue referencing the entry ID (e.g., `#0042`).
- **Corrections:** Typo fixes, relationship updates, tag edits, and translation improvements are welcome via pull requests.

---

## Local Development

### Prerequisites
- Node.js 20 or newer
- Rust stable toolchain (required only for building native desktop/mobile apps)

### Web Development
```bash
# Clone the repository
git clone https://github.com/PixelStarForge/Od-Lagna.git
cd Od-Lagna

# Install dependencies
npm install

# Start the web development server (http://localhost:3000)
npm run dev

# Validate all content files against Zod schemas
npm run validate

# Run relationship graph & utility tests
npx tsx lib/relationship-utils.test.ts

# Run character search disambiguation tests
npx tsx lib/character-search.test.ts

# Generate static production export
npm run build
```

### Native App Development (Tauri)
```bash
# Run the native desktop application in dev mode with live reload
npm run tauri dev

# Build the native release bundle for your current platform
npm run tauri build
```

---

## Disclaimer and Copyright

Od-Lagna is an unofficial, non-commercial fan project created for archival, reference, and educational purposes under fair use.

*Re:Zero kara Hajimeru Isekai Seikatsu*, its characters, settings, and original Japanese text are the intellectual property of **Tappei Nagatsuki**, **Kadokawa**, and illustrator **Shinichirou Otsuka**.
