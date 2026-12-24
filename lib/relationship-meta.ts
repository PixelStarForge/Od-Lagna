import type { RelationshipTier, RelationshipType } from "./schema";

export const RELATIONSHIP_FAMILIES = [
  "romantic",
  "family",
  "bond",
  "loyalty",
  "conflict",
  "neutral",
] as const;

export type RelationshipFamily = (typeof RELATIONSHIP_FAMILIES)[number];

export interface RelationshipTypeMeta {
  label: string;
  family: RelationshipFamily;
  dashArray?: string;
  strokeWidth?: number;
}

export const RELATIONSHIP_TYPE_META: Record<RelationshipType, RelationshipTypeMeta> = {
  romantic: { label: "Romantic", family: "romantic" },
  crush: { label: "Crush", family: "romantic", dashArray: "6 4" },
  husband: { label: "Husband", family: "romantic", strokeWidth: 2.5 },
  wife: { label: "Wife", family: "romantic", strokeWidth: 2.5 },

  siblings: { label: "Siblings", family: "family" },
  parent: { label: "Parent", family: "family" },
  child: { label: "Child", family: "family" },
  relative: { label: "Relative", family: "family" },

  friendship: { label: "Friendship", family: "bond" },
  platonic: { label: "Platonic", family: "bond", dashArray: "6 4" },

  mentor: { label: "Mentor", family: "loyalty" },
  student: { label: "Student", family: "loyalty" },
  master: { label: "Master", family: "loyalty" },
  servant: { label: "Servant", family: "loyalty" },
  contract: { label: "Contract", family: "loyalty", strokeWidth: 2.5 },
  ally: { label: "Ally", family: "loyalty", dashArray: "6 4" },

  rival: { label: "Rival", family: "conflict", dashArray: "6 4" },
  enemy: { label: "Enemy", family: "conflict" },

  acquaintance: { label: "Acquaintance", family: "neutral", dashArray: "2 4" },
};

export interface RelationshipFamilyMeta {
  label: string;
  shortLabel: string;
  colorVar: string;
  strokeSampleDash?: string;
}

export const RELATIONSHIP_FAMILY_META: Record<RelationshipFamily, RelationshipFamilyMeta> = {
  romantic: {
    label: "Romantic & Spouse",
    shortLabel: "Romantic",
    colorVar: "var(--rel-romantic)",
  },
  family: {
    label: "Family",
    shortLabel: "Family",
    colorVar: "var(--rel-family)",
  },
  bond: {
    label: "Friendship & Platonic",
    shortLabel: "Bond",
    colorVar: "var(--rel-bond)",
  },
  loyalty: {
    label: "Loyalty & Contract",
    shortLabel: "Loyalty",
    colorVar: "var(--rel-loyalty)",
  },
  conflict: {
    label: "Rival & Enemy",
    shortLabel: "Conflict",
    colorVar: "var(--rel-conflict)",
  },
  neutral: {
    label: "Acquaintance",
    shortLabel: "Neutral",
    colorVar: "var(--rel-neutral)",
    strokeSampleDash: "2 4",
  },
};

export interface RelationshipTierMeta {
  ring: 1 | 2 | 3;
  label: string;
  description: string;
}

export const RELATIONSHIP_TIER_META: Record<RelationshipTier, RelationshipTierMeta> = {
  core: {
    ring: 1,
    label: "Core",
    description: "Family, romantic, or deeply central bonds",
  },
  close: {
    ring: 2,
    label: "Close",
    description: "Close friends, allies, mentors, or direct rivals",
  },
  outer: {
    ring: 3,
    label: "Outer",
    description: "Acquaintances, distant ties, or faction links",
  },
};

export function getRelationshipFamily(type: RelationshipType): RelationshipFamily {
  return RELATIONSHIP_TYPE_META[type].family;
}

export function getRelationshipLabel(type: RelationshipType): string {
  return RELATIONSHIP_TYPE_META[type].label;
}
