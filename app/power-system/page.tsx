import { Suspense } from "react";
import {
  getAllPowerSystemCategories,
  getAllPowerSystemEntries,
} from "../../lib/power-system-loader";
import { PowerSystemHubClient } from "../../components/PowerSystemHubClient";

export const metadata = {
  title: "Power System — Od-Lagna",
  description:
    "Spoiler-safe Re:Zero Power System Codex covering Witch Factors & Authorities, Divine Protections, Magic, Spirits, Flow Method, Curses, Contracts, Metias, Enchanted Swords, and Techniques.",
};

export default function PowerSystemPage() {
  const categories = getAllPowerSystemCategories();
  const entries = getAllPowerSystemEntries();

  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto p-12 text-center text-sm text-[var(--text-muted)] font-mono">
          Loading power system codex...
        </div>
      }
    >
      <PowerSystemHubClient categories={categories} entries={entries} />
    </Suspense>
  );
}
