import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  getAllPowerSystemCategories,
  getAllPowerSystemEntries,
} from "../../../lib/power-system-loader";
import {
  POWER_SYSTEM_CATEGORY_MAP,
  POWER_SYSTEM_CATEGORY_SLUGS,
  isPowerSystemCategorySlug,
} from "../../../lib/power-system-schema";
import { PowerSystemCategoryClient } from "../../../components/PowerSystemCategoryClient";

export async function generateStaticParams() {
  return POWER_SYSTEM_CATEGORY_SLUGS.map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isPowerSystemCategorySlug(category)) {
    return { title: "Category Not Found — Od-Lagna" };
  }
  const meta = POWER_SYSTEM_CATEGORY_MAP[category];
  return {
    title: `${meta.name} — Power System — Od-Lagna`,
    description: meta.description,
  };
}

export default async function PowerSystemCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isPowerSystemCategorySlug(category)) {
    notFound();
  }

  const categories = getAllPowerSystemCategories();
  const entries = getAllPowerSystemEntries();

  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto p-12 text-center text-sm text-[var(--text-muted)] font-mono">
          Loading {POWER_SYSTEM_CATEGORY_MAP[category].name}...
        </div>
      }
    >
      <PowerSystemCategoryClient
        categorySlug={category}
        categories={categories}
        entries={entries}
      />
    </Suspense>
  );
}
