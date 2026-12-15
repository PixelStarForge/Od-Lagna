import {
  POWER_SYSTEM_CATEGORIES,
  POWER_SYSTEM_CATEGORY_MAP,
  type PowerSystemCategoryOverview,
  type PowerSystemCategorySlug,
  type PowerSystemEntry,
  type PowerSystemHolder,
  type PowerSystemHolderStatus,
} from "./power-system-schema";
import { mergeOverlayEntries, type OverlayEdit } from "./shard-client";

export function mergePowerSystemCategories(
  base: PowerSystemCategoryOverview[],
  overlayCategories?: PowerSystemCategoryOverview[]
): PowerSystemCategoryOverview[] {
  const map = new Map<PowerSystemCategorySlug, PowerSystemCategoryOverview>();
  for (const c of base) map.set(c.slug, c);
  for (const c of overlayCategories || []) map.set(c.slug, c);

  return POWER_SYSTEM_CATEGORIES.map((meta) => {
    const found = map.get(meta.slug);
    if (found) return found;
    return {
      slug: meta.slug,
      name: meta.name,
      shortDescription: meta.description,
      arc: "general",
      overviewSections: [],
      images: [],
      sources: [{ type: "text", value: "Placeholder overview" }],
      verified: false,
    };
  });
}

export function mergePowerSystemEntries(
  base: PowerSystemEntry[],
  overlayEntries?: Array<OverlayEdit<PowerSystemEntry>>
): PowerSystemEntry[] {
  return mergeOverlayEntries(base, overlayEntries || []);
}

export interface CharacterPowerLink {
  entry: PowerSystemEntry;
  holder: PowerSystemHolder;
}

export function getCharacterPowerLinks(
  characterId: string,
  characterName: string,
  entries: PowerSystemEntry[]
): CharacterPowerLink[] {
  const idLower = characterId.trim().toLowerCase();
  const nameLower = characterName.trim().toLowerCase();
  const results: CharacterPowerLink[] = [];

  for (const entry of entries) {
    for (const holder of entry.holders) {
      const matchId = holder.characterId && holder.characterId.trim().toLowerCase() === idLower;
      const matchName = holder.characterName.trim().toLowerCase() === nameLower;
      if (matchId || matchName) {
        results.push({ entry, holder });
      }
    }
  }

  return results;
}

export function findPowerEntryByAbilityName(
  name: string,
  entries: PowerSystemEntry[],
  preferredCategories?: PowerSystemCategorySlug[]
): PowerSystemEntry | undefined {
  const target = name.trim().toLowerCase();
  if (!target) return undefined;

  const pool = preferredCategories
    ? entries.filter((e) => preferredCategories.includes(e.category))
    : entries;

  return pool.find((entry) => {
    if (entry.name.trim().toLowerCase() === target) return true;
    if (entry.aliases.some((a) => a.name.trim().toLowerCase() === target)) return true;
    if (entry.holders.some((h) => h.abilityName && h.abilityName.trim().toLowerCase() === target)) {
      return true;
    }
    return false;
  });
}

const STATUS_LABELS: Record<PowerSystemHolderStatus, string> = {
  active: "Active",
  former: "Former",
  stolen: "Stolen / Transferred",
  broken: "Broken / Severed",
  temporary: "Temporary",
  unknown: "Unknown",
};

export function formatPowerHolderStatus(status: PowerSystemHolderStatus): string {
  return STATUS_LABELS[status] || status;
}

const TITLE_VALUE = (val?: string) => (val && val.trim().length > 0 ? val.trim() : undefined);

export function getEntryDetailHighlights(
  entry: PowerSystemEntry
): Array<{ label: string; value: string }> {
  const d = entry.details || {};
  const pairs: Array<[string, string | undefined]> = [
    ["Category", POWER_SYSTEM_CATEGORY_MAP[entry.category]?.name],
  ];

  switch (entry.category) {
    case "witch-factors":
      pairs.push(
        ["Sin", TITLE_VALUE(d.sin)],
        ["Factor Origin", TITLE_VALUE(d.factorOrigin)],
        ["Compatibility", TITLE_VALUE(d.compatibilityNotes)]
      );
      break;
    case "divine-protections":
      pairs.push(
        ["Rarity", TITLE_VALUE(d.rarity)],
        ["Grant Conditions", TITLE_VALUE(d.grantConditions)],
        ["Mechanics", TITLE_VALUE(d.mechanics)],
        ["Limitations", TITLE_VALUE(d.limitations)],
        ["Coexistence", TITLE_VALUE(d.canCoexistWith)]
      );
      break;
    case "magic":
      pairs.push(
        ["Classification", TITLE_VALUE(d.entryKind)],
        ["Element", TITLE_VALUE(d.element)],
        ["Tier", TITLE_VALUE(d.tier)],
        ["Mana / Gate", TITLE_VALUE(d.manaCostOrGateNotes)],
        ["Effects", TITLE_VALUE(d.effects)],
        ["Counters", TITLE_VALUE(d.counters)]
      );
      break;
    case "spirits":
      pairs.push(
        ["Classification", TITLE_VALUE(d.entryKind)],
        ["Spirit Rank", TITLE_VALUE(d.spiritRank)],
        ["Element", TITLE_VALUE(d.element)],
        ["Origin / True Form", TITLE_VALUE(d.trueFormOrOrigin)],
        ["Contract Summary", TITLE_VALUE(d.contractTermsSummary)]
      );
      break;
    case "flow-method":
      pairs.push(
        ["Classification", TITLE_VALUE(d.entryKind)],
        ["Mechanism", TITLE_VALUE(d.mechanism)],
        ["Requirements", TITLE_VALUE(d.requirements)],
        ["Limits & Risks", TITLE_VALUE(d.physicalLimitsAndRisks)]
      );
      break;
    case "curses":
      pairs.push(
        ["Curse Type", TITLE_VALUE(d.curseType)],
        ["Activation", TITLE_VALUE(d.activationCondition)],
        ["Effects & Progression", TITLE_VALUE(d.effectsAndProgression)],
        ["Origin / Caster", TITLE_VALUE(d.originOrCaster)],
        ["Dispelling & Counters", TITLE_VALUE(d.dispellingAndCounters)]
      );
      break;
    case "contracts":
      pairs.push(
        ["Agreement Kind", TITLE_VALUE(d.contractKind)],
        ["Binding Mechanism", TITLE_VALUE(d.bindingMechanism)],
        ["Breaking Penalty", TITLE_VALUE(d.breakingConsequences)]
      );
      break;
    case "metias":
      pairs.push(
        ["Metia Type", TITLE_VALUE(d.metiaType)],
        ["Power Source", TITLE_VALUE(d.powerSource)],
        ["Function", TITLE_VALUE(d.function)],
        ["Limitations", TITLE_VALUE(d.limitationsAndSideEffects)],
        ["Origin / Creator", TITLE_VALUE(d.creatorOrOrigin)]
      );
      break;
    case "enchanted-swords":
      pairs.push(
        [
          "Ten Swords of Power",
          d.isTenSwordsOfPower === true ? "Yes" : d.isTenSwordsOfPower === false ? "No" : undefined,
        ],
        ["Rank / Title", TITLE_VALUE(d.rankOrTitle)],
        ["Forger / Origin", TITLE_VALUE(d.forgerOrOrigin)],
        ["Blade Traits", TITLE_VALUE(d.bladeTraits)],
        ["Wielder Requirements", TITLE_VALUE(d.wielderRequirements)],
        ["Drawbacks", TITLE_VALUE(d.drawbacks)]
      );
      break;
    case "techniques":
      pairs.push(
        ["Technique Type", TITLE_VALUE(d.techniqueType)],
        ["Origin / Faction", TITLE_VALUE(d.originOrFaction)],
        ["Mechanics", TITLE_VALUE(d.mechanics)],
        ["Conditions & Costs", TITLE_VALUE(d.conditionsAndCosts)]
      );
      break;
  }

  return pairs
    .filter((pair): pair is [string, string] => Boolean(pair[1]))
    .map(([label, value]) => ({ label, value }));
}

export function getPowerSystemEntrySearchBlob(entry: PowerSystemEntry): string {
  const parts: string[] = [
    entry.id,
    entry.name,
    entry.japaneseName || "",
    entry.summary,
    POWER_SYSTEM_CATEGORY_MAP[entry.category]?.name || entry.category,
    ...entry.aliases.map((a) => a.name),
    ...entry.topics,
    ...entry.loreSections.map((s) => `${s.title} ${s.content}`),
    ...entry.holders.map(
      (h) => `${h.characterName} ${h.abilityName || ""} ${h.role || ""} ${h.description || ""}`
    ),
    ...getEntryDetailHighlights(entry).map((p) => `${p.label} ${p.value}`),
    ...(entry.details.abilities || []).map((a) => `${a.name} ${a.description || ""}`),
    ...(entry.details.terms || []).map((t) => `${t.name} ${t.description || ""}`),
  ];
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
