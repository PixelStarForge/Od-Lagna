# Od-Lagna Design System (`DESIGN.md`)

A canonical design specification for **Od-Lagna** (*Re:Zero* Tappei Nagatsuki Q&A & Lore Archive).
Synthesizes dual-mode archive clarity (`mintlify`), crisp hairline Zinc geometry (`v0`), and achromatic dark + single crimson accent discipline (`sanity`).

---

## 1. Visual Theme & Atmosphere

- **Dual-Mode Parity:** First-class light (`#fbfbfb` cool paper) and dark (`#09090b` near-black) themes controlled by `.dark` on `<html>` (`color-scheme: light dark`).
- **Elevation Philosophy:** Flat, 1px hairline-bordered surfaces (`--border-subtle`, `--border-strong`) with minimal shadow (`shadow-xs` on primary actions, `shadow-xl`/`shadow-2xl` reserved strictly for floating popups and dialogs).
- **Single Brand Accent:** Crimson red (`#b91c1c` light / `#ef4444` dark) reserved for primary CTAs, active navigation indicators, spoiler alerts, and key structural highlights.

---

## 2. Color Palette & Roles

| Role | Light (`:root`) | Dark (`.dark`) | Usage |
|---|---|---|---|
| Canvas (`--bg-main`) | `#fbfbfb` | `#09090b` | Page background, header, footer |
| Surface (`--bg-surface`) | `#ffffff` | `#121215` | Cards, dialogs, dropdowns, inputs |
| Elevated (`--bg-elevated`) | `#f4f4f5` | `#18181b` | Hover fills, chips, code blocks, active nav |
| Border Subtle (`--border-subtle`) | `#e4e4e7` | `#27272a` | Default 1px card/container hairlines |
| Border Strong (`--border-strong`) | `#d4d4d8` | `#3f3f46` | Hover borders, inputs, `<kbd>` edges |
| Text Main (`--text-main`) | `#09090b` | `#fafafa` | Headings, primary labels, body |
| Text Muted (`--text-muted`) | `#3f3f46` | `#d4d4d8` | Secondary copy, descriptions, nav items |
| Text Faint (`--text-faint`) | `#52525b` | `#a1a1aa` | Placeholders, subtle metadata, scrollbar thumb |
| Accent (`--accent`) | `#b91c1c` | `#ef4444` | Active links, icons, focus, highlights |
| Accent Solid (`--accent-solid`) | `#b91c1c` | `#dc2626` | Primary filled CTA buttons |
| Accent Tint (`--accent-bg`) | `#fef2f2` | `#2a1215` | Spoiler banners, active toggles, pill fills |
| Accent Border (`--accent-border`) | `#fecaca` | `#451a1d` | Accent badges and interactive card hover borders |
| Verified (`--verified-*`) | `#15803d` / `#f0fdf4` / `#bbf7d0` | `#4ade80` / `#052e16` / `#14532d` | Primary-source verified citations |
| Unverified (`--unverified-*`) | `#b45309` / `#fffbeb` / `#fde68a` | `#fbbf24` / `#451a03` / `#78350f` | Unverified / announced notices |

---

## 3. Typography Rules

- **UI, Display & Reading Prose (`--font-sans`):** `Inter` — headings (`font-bold`/`font-extrabold tracking-tight`), navigation, buttons, form controls, card titles, and `.font-prose` reading copy (`line-height: 1.68`).
- **Technical Metadata (`--font-mono`):** `JetBrains Mono` — uppercase section eyebrows (`text-xs font-mono font-bold uppercase tracking-wider`), `#ID` permalinks, dates, arc tags, stat counters, and `<kbd>` shortcuts.

---

## 4. Radii, Layout & Scrollbars

- **Radii:** `6px` (`rounded-md`) compact chips/nav items · `8px` (`rounded-lg`) buttons, inputs, menu items · `12px` (`rounded-xl`) cards & popovers · `16px` (`rounded-2xl`) modals/dialogs · `9999px` (`rounded-full`) status pills & avatars.
- **Container & Rhythm:** Wide archive shell uses `max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6`; focused reading/prose views (e.g., Download, legal/docs) use `max-w-5xl` or `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8` with a `64px` (`h-16`) sticky header.
- **Scrollbars:** Standard `scrollbar-color` with ≥3:1 thumb contrast (`--scrollbar-thumb` / `--scrollbar-track`) and `@supports not (scrollbar-color: auto)` WebKit fallback. Root viewport keeps `scrollbar-width: auto` for accessibility; internal scrollable lists/dialogs/timeline use `.ui-scrollbar`.

---

## 5. Shared UI Primitives (`components/ui/`)

All interactive controls **must** reuse the shared primitives in `components/ui/`:
- `Button` / `buttonVariants` (`primary`, `secondary`, `outline`, `ghost`, `subtle`, `danger`)
- `Badge` / `badgeVariants` (`neutral`, `accent`, `verified`, `unverified`, `mono`, `kbd`)
- `Card` / `cardVariants`
- `Input`
- `Modal` / `Dialog*` (`@ui-sdk/react/dialog`)
- `DropdownMenu*` (`@ui-sdk/react/menu`)
- `Select` & `MultiSelect` (re-exporting the custom searchable listbox controls `CustomSelect` / `CustomMultiSelect`)
