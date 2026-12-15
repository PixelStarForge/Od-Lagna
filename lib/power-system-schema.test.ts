import assert from "node:assert/strict";
import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_SLUGS,
  getPowerSystemCategoryMeta,
  isPowerSystemCategorySlug,
  powerSystemCategorySchema,
  powerSystemEntrySchema,
} from "./power-system-schema";

// 1. All 10 categories are registered cleanly
assert.equal(POWER_SYSTEM_CATEGORIES.length, 10);
assert.equal(POWER_SYSTEM_CATEGORY_SLUGS.length, 10);
assert.equal(isPowerSystemCategorySlug("techniques"), true);
assert.equal(isPowerSystemCategorySlug("nonexistent"), false);
assert.equal(getPowerSystemCategoryMeta("witch-factors")?.name, "Witch Factors & Authorities");

// 2. Valid category overview parses cleanly
const validCategory = powerSystemCategorySchema.safeParse({
  slug: "witch-factors",
  name: "Witch Factors & Authorities",
  shortDescription: "Overview of Witch Factors and Authorities.",
  arc: "arc-3",
  overviewSections: [
    {
      id: "what-is-witch-factor",
      title: "What is a Witch Factor?",
      content: "Dummy placeholder overview.",
      arc: "arc-4",
    },
  ],
  images: [
    {
      url: "https://example.com/wf.png",
      caption: "Dummy caption",
      creditName: "Illustrator",
      creditUrl: "https://example.com/artist",
      sourceLabel: "LN Vol. 1",
      arc: "arc-3",
    },
  ],
  sources: [{ type: "text", value: "Dummy source" }],
  verified: false,
});
assert.equal(validCategory.success, true, "Valid category should pass");

// 3. Valid entry parses with holder status, per-section arc, and future image fields
const validEntry = powerSystemEntrySchema.safeParse({
  id: "authority-of-sloth",
  category: "witch-factors",
  name: "Authority of Sloth",
  japaneseName: "怠惰の権能",
  aliases: [{ name: "Unseen Hand", arc: "arc-3" }],
  arc: "arc-3",
  summary: "Dummy summary for Sloth.",
  loreSections: [
    {
      id: "mechanics",
      title: "Mechanics",
      content: "Dummy mechanics text.",
      arc: "arc-4",
    },
  ],
  holders: [
    {
      characterId: "petelgeuse-romaneeconti",
      characterName: "Petelgeuse Romanée-Conti",
      role: "Host",
      abilityName: "Unseen Hand",
      status: "former",
      description: "Dummy holder description.",
      arc: "arc-3",
    },
  ],
  details: {
    sin: "Sloth",
    compatibilityNotes: "Dummy compatibility note.",
  },
  relatedEntryIds: [],
  topics: ["Authority"],
  images: [],
  sources: [{ type: "text", value: "Dummy placeholder" }],
  verified: false,
});
assert.equal(validEntry.success, true, "Valid entry should pass");

// 4. Rejects invalid slug ID and missing sources
const badId = powerSystemEntrySchema.safeParse({
  id: "Bad Slug With Spaces",
  category: "magic",
  name: "Fire Magic",
  arc: "general",
  summary: "Summary",
  sources: [{ type: "text", value: "Source" }],
});
assert.equal(badId.success, false, "Non-kebab-case ID must fail");

const noSources = powerSystemEntrySchema.safeParse({
  id: "fire-magic",
  category: "magic",
  name: "Fire Magic",
  arc: "general",
  summary: "Summary",
  sources: [],
});
assert.equal(noSources.success, false, "Empty sources array must fail");

console.log("✓ lib/power-system-schema.test.ts passed");
