import fs from "node:fs";
import path from "node:path";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_SLUGS,
  powerSystemCategorySchema,
  powerSystemEntrySchema,
  type PowerSystemCategoryOverview,
  type PowerSystemCategorySlug,
  type PowerSystemEntry,
} from "./power-system-schema";

const POWER_SYSTEM_DIR = path.join(process.cwd(), "content", "power-system");
const CATEGORIES_FILE = path.join(POWER_SYSTEM_DIR, "categories.json");
const ENTRIES_DIR = path.join(POWER_SYSTEM_DIR, "entries");

export function getAllPowerSystemCategories(): PowerSystemCategoryOverview[] {
  const bySlug = new Map<PowerSystemCategorySlug, PowerSystemCategoryOverview>();

  if (fs.existsSync(CATEGORIES_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(CATEGORIES_FILE, "utf-8"));
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const parsed = powerSystemCategorySchema.safeParse(item);
          if (parsed.success) {
            bySlug.set(parsed.data.slug, parsed.data);
          } else {
            console.warn("Malformed power-system category record:", parsed.error.message);
          }
        }
      }
    } catch (err) {
      console.warn("Failed to read content/power-system/categories.json:", err);
    }
  }

  // Ensure all 10 categories always exist in canonical order even before manual population
  return POWER_SYSTEM_CATEGORIES.map((meta) => {
    const existing = bySlug.get(meta.slug);
    if (existing) return existing;
    return {
      slug: meta.slug,
      name: meta.name,
      shortDescription: meta.description,
      arc: "general",
      overviewSections: [],
      images: [],
      sources: [{ type: "text", value: "Placeholder overview — pending admin edit" }],
      verified: false,
    };
  });
}

export function getPowerSystemCategory(
  slug: PowerSystemCategorySlug
): PowerSystemCategoryOverview | undefined {
  return getAllPowerSystemCategories().find((c) => c.slug === slug);
}

export function getAllPowerSystemEntries(): PowerSystemEntry[] {
  if (!fs.existsSync(ENTRIES_DIR)) return [];

  const entries: PowerSystemEntry[] = [];
  for (const category of POWER_SYSTEM_CATEGORY_SLUGS) {
    const catDir = path.join(ENTRIES_DIR, category);
    if (!fs.existsSync(catDir)) continue;
    const files = fs
      .readdirSync(catDir)
      .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
      .sort();

    for (const file of files) {
      const fullPath = path.join(catDir, file);
      try {
        const raw = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
        const parsed = powerSystemEntrySchema.safeParse(raw);
        if (parsed.success) {
          entries.push(parsed.data);
        } else {
          console.warn(`Malformed power-system entry ${category}/${file}:`, parsed.error.message);
        }
      } catch (err) {
        console.warn(`Failed to parse power-system entry ${category}/${file}:`, err);
      }
    }
  }

  return entries;
}

export function getPowerSystemEntriesByCategory(
  category: PowerSystemCategorySlug
): PowerSystemEntry[] {
  return getAllPowerSystemEntries().filter((entry) => entry.category === category);
}
