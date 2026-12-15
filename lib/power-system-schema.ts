import { z } from "zod";
import { characterLoreItemSchema, qnaSourceSchema } from "./schema";

export const POWER_SYSTEM_CATEGORY_SLUGS = [
  "witch-factors",
  "divine-protections",
  "magic",
  "spirits",
  "flow-method",
  "curses",
  "contracts",
  "metias",
  "enchanted-swords",
  "techniques",
] as const;

export type PowerSystemCategorySlug = (typeof POWER_SYSTEM_CATEGORY_SLUGS)[number];

export interface PowerSystemCategoryMeta {
  slug: PowerSystemCategorySlug;
  name: string;
  shortLabel: string;
  order: number;
  holderLabel: string;
  description: string;
}

export const POWER_SYSTEM_CATEGORIES: readonly PowerSystemCategoryMeta[] = [
  {
    slug: "witch-factors",
    name: "Witch Factors & Authorities",
    shortLabel: "Authorities",
    order: 1,
    holderLabel: "Holders & Manifestations",
    description: "Primordial sins, Witch Factors, and the Authorities manifested by their hosts.",
  },
  {
    slug: "divine-protections",
    name: "Divine Protections",
    shortLabel: "Divine Protections",
    order: 2,
    holderLabel: "Recipients & Holders",
    description: "Blessings granted by Od-Laguna at birth or through lineage, and their rules.",
  },
  {
    slug: "magic",
    name: "Magic & Elements",
    shortLabel: "Magic",
    order: 3,
    holderLabel: "Notable Casters",
    description: "Mana, Gates, Od, the six elemental affinities, spell tiers, and named spells.",
  },
  {
    slug: "spirits",
    name: "Spirits & Spirit Magic",
    shortLabel: "Spirits",
    order: 4,
    holderLabel: "Contractors & Partners",
    description: "Spirit classifications, Spirit Arts mechanics, and Major & Artificial Spirits.",
  },
  {
    slug: "flow-method",
    name: "Flow Method",
    shortLabel: "Flow Method",
    order: 5,
    holderLabel: "Practitioners",
    description: "Internal circulation of mana to surpass mortal physical limits.",
  },
  {
    slug: "curses",
    name: "Curses",
    shortLabel: "Curses",
    order: 6,
    holderLabel: "Casters & Victims",
    description: "Hexes, Dragon Blood, triggering conditions, effects, and dispelling methods.",
  },
  {
    slug: "contracts",
    name: "Oaths, Covenants & Contracts",
    shortLabel: "Contracts",
    order: 7,
    holderLabel: "Bound Parties",
    description: "Binding agreements across Spirit Contracts, Oaths, Vows, and Covenants.",
  },
  {
    slug: "metias",
    name: "Metias",
    shortLabel: "Metias",
    order: 8,
    holderLabel: "Owners & Creators",
    description: "Ancient magical artifacts and tools mimicking spells, spirits, or communication.",
  },
  {
    slug: "enchanted-swords",
    name: "Enchanted Swords",
    shortLabel: "Enchanted Swords",
    order: 9,
    holderLabel: "Wielders",
    description: "The Ten Swords of Power and other extraordinary blades forged with unique traits.",
  },
  {
    slug: "techniques",
    name: "Techniques & Extra Abilities",
    shortLabel: "Techniques",
    order: 10,
    holderLabel: "Users",
    description: "Soul Marriage, Shinobi arts, bloodline traits, and specialized martial techniques.",
  },
] as const;

export const POWER_SYSTEM_CATEGORY_MAP: Record<
  PowerSystemCategorySlug,
  PowerSystemCategoryMeta
> = POWER_SYSTEM_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.slug] = item;
    return acc;
  },
  {} as Record<PowerSystemCategorySlug, PowerSystemCategoryMeta>
);

export function isPowerSystemCategorySlug(val: string): val is PowerSystemCategorySlug {
  return (POWER_SYSTEM_CATEGORY_SLUGS as readonly string[]).includes(val);
}

export function getPowerSystemCategoryMeta(
  slug: string
): PowerSystemCategoryMeta | undefined {
  return isPowerSystemCategorySlug(slug) ? POWER_SYSTEM_CATEGORY_MAP[slug] : undefined;
}

export const powerSystemCategorySlugSchema = z.enum(POWER_SYSTEM_CATEGORY_SLUGS);

export const powerSystemImageSchema = z.object({
  id: z.string().min(1).optional(),
  url: z.string().min(1, "Image URL is required"),
  alt: z.string().optional(),
  caption: z.string().optional(),
  creditName: z.string().optional(),
  creditUrl: z.string().url("Credit URL must be valid").or(z.literal("")).optional(),
  sourceLabel: z.string().optional(),
  sourceUrl: z.string().url("Source URL must be valid").or(z.literal("")).optional(),
  arc: z.string().min(1).optional(),
});

export type PowerSystemImage = z.infer<typeof powerSystemImageSchema>;

export const powerSystemSectionSchema = z.object({
  id: z.string().min(1, "Section ID is required"),
  title: z.string().min(1, "Section title is required"),
  content: z.string().min(1, "Section content is required"),
  arc: z.string().min(1, "Section arc is required"),
  sources: z.array(qnaSourceSchema).optional(),
});

export type PowerSystemSection = z.infer<typeof powerSystemSectionSchema>;

export const powerSystemHolderStatusSchema = z.enum([
  "active",
  "former",
  "stolen",
  "broken",
  "temporary",
  "unknown",
]);

export type PowerSystemHolderStatus = z.infer<typeof powerSystemHolderStatusSchema>;

export const powerSystemHolderSchema = z.object({
  characterId: z.string().min(1).optional(),
  characterName: z.string().min(1, "Character name is required"),
  role: z.string().optional(),
  abilityName: z.string().optional(),
  status: powerSystemHolderStatusSchema.default("active"),
  description: z.string().optional(),
  arc: z.string().min(1, "Holder arc is required"),
  sources: z.array(qnaSourceSchema).optional(),
});

export type PowerSystemHolder = z.infer<typeof powerSystemHolderSchema>;

export const powerSystemArcItemSchema = z.object({
  name: z.string().min(1, "Item name is required"),
  description: z.string().optional(),
  arc: z.string().min(1, "Item arc is required"),
});

export type PowerSystemArcItem = z.infer<typeof powerSystemArcItemSchema>;

export const powerSystemDetailsSchema = z.object({
  // Witch Factors & Authorities
  sin: z.string().optional(),
  factorOrigin: z.string().optional(),
  compatibilityNotes: z.string().optional(),

  // Divine Protections
  rarity: z.enum(["unique", "common", "inherited", "unknown"]).optional(),
  grantConditions: z.string().optional(),
  mechanics: z.string().optional(),
  limitations: z.string().optional(),
  canCoexistWith: z.string().optional(),

  // Magic & Elements + Spirits shared entryKind / element
  entryKind: z.string().optional(),
  element: z
    .enum(["fire", "water", "wind", "earth", "yin", "yang", "mixed", "none"])
    .optional(),
  tier: z.enum(["base", "el", "ul", "al", "forbidden", "concept"]).optional(),
  manaCostOrGateNotes: z.string().optional(),
  effects: z.string().optional(),
  counters: z.string().optional(),

  // Spirits & Spirit Magic
  spiritRank: z
    .enum(["lesser", "quasi", "great", "artificial", "concept"])
    .optional(),
  trueFormOrOrigin: z.string().optional(),
  contractTermsSummary: z.string().optional(),
  abilities: z.array(powerSystemArcItemSchema).optional(),

  // Flow Method
  mechanism: z.string().optional(),
  requirements: z.string().optional(),
  physicalLimitsAndRisks: z.string().optional(),

  // Curses
  curseType: z.string().optional(),
  activationCondition: z.string().optional(),
  effectsAndProgression: z.string().optional(),
  originOrCaster: z.string().optional(),
  dispellingAndCounters: z.string().optional(),

  // Oaths, Covenants & Contracts
  contractKind: z
    .enum(["spirit-contract", "oath", "covenant", "vow", "concept"])
    .optional(),
  bindingMechanism: z.string().optional(),
  breakingConsequences: z.string().optional(),
  terms: z.array(powerSystemArcItemSchema).optional(),

  // Metias
  metiaType: z.string().optional(),
  powerSource: z.string().optional(),
  function: z.string().optional(),
  limitationsAndSideEffects: z.string().optional(),
  creatorOrOrigin: z.string().optional(),

  // Enchanted Swords
  isTenSwordsOfPower: z.boolean().optional(),
  rankOrTitle: z.string().optional(),
  forgerOrOrigin: z.string().optional(),
  bladeTraits: z.string().optional(),
  wielderRequirements: z.string().optional(),
  drawbacks: z.string().optional(),

  // Techniques & Extra Abilities
  techniqueType: z
    .enum(["soul-marriage", "shinobi-art", "martial-art", "bloodline-trait", "other"])
    .optional(),
  originOrFaction: z.string().optional(),
  conditionsAndCosts: z.string().optional(),
});

export type PowerSystemDetails = z.infer<typeof powerSystemDetailsSchema>;

export const powerSystemEntrySchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "ID must be lowercase kebab-case slug"),
    category: powerSystemCategorySlugSchema,
    name: z.string().min(1, "Name is required"),
    japaneseName: z.string().optional(),
    aliases: z.array(characterLoreItemSchema).default([]),
    arc: z.string().min(1, "Arc is required"),
    summary: z.string().min(1, "Summary is required"),
    loreSections: z.array(powerSystemSectionSchema).default([]),
    holders: z.array(powerSystemHolderSchema).default([]),
    details: powerSystemDetailsSchema.default({}),
    relatedEntryIds: z.array(z.string().min(1)).default([]),
    topics: z.array(z.string()).default([]),
    images: z.array(powerSystemImageSchema).default([]),
    sources: z.array(qnaSourceSchema).min(1, "At least one source is required"),
    verified: z.boolean().default(false),
  });

export type PowerSystemEntry = z.infer<typeof powerSystemEntrySchema>;

export const powerSystemCategorySchema = z.object({
  slug: powerSystemCategorySlugSchema,
  name: z.string().min(1, "Category name is required"),
  shortDescription: z.string().min(1, "Short description is required"),
  arc: z.string().min(1, "Arc is required"),
  overviewSections: z.array(powerSystemSectionSchema).default([]),
  images: z.array(powerSystemImageSchema).default([]),
  sources: z.array(qnaSourceSchema).min(1, "At least one source is required"),
  verified: z.boolean().default(false),
});

export type PowerSystemCategoryOverview = z.infer<typeof powerSystemCategorySchema>;
