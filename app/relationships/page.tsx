import { Suspense } from "react";
import { getAllCharacterProfiles, getAllIfRoutes } from "../../lib/content-loader";
import { RelationshipsClient } from "../../components/relationships/RelationshipsClient";

export const metadata = {
  title: "Relationships — Od-Lagna",
  description:
    "Explore Re:Zero character relationships as an interactive concentric radial ego graph with directional bonds, arc evolution, and spoiler filtering.",
};

export default function RelationshipsPage() {
  const characters = getAllCharacterProfiles();
  const ifRoutes = getAllIfRoutes();

  return (
    <Suspense
      fallback={
        <div className="max-w-[1600px] mx-auto p-12 text-center text-sm text-[var(--text-muted)] font-mono">
          Loading relationship graph...
        </div>
      }
    >
      <RelationshipsClient characters={characters} ifRoutes={ifRoutes} />
    </Suspense>
  );
}
