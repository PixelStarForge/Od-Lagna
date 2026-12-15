import type { PowerSystemCategorySlug } from "./power-system-schema";

export interface SearchIndexRecord {
  id: string;
  entryType?: "qna" | "trivia" | "twitter-story";
  title?: string;
  question: string;
  answerSnippet: string;
  answerSearchText: string;
  characters: string[];
  topics: string[];
  arc: string;
  arcName: string;
  verified: boolean;
  dateTime?: string;
}

export interface SearchIndexAliasItem {
  name: string;
  arc?: string;
}

export interface SearchIndexCharacterProfile {
  id: string;
  name: string;
  arc: string;
  japaneseName?: string;
  aliases: (string | SearchIndexAliasItem)[];
}

export interface SearchIndexPowerSystemItem {
  id: string;
  category: PowerSystemCategorySlug;
  categoryName: string;
  name: string;
  japaneseName?: string;
  aliases: SearchIndexAliasItem[];
  summary: string;
  detailsText: string;
  holders: Array<{
    characterName: string;
    abilityName?: string;
    description?: string;
    arc: string;
  }>;
  sections: Array<{
    text: string;
    arc: string;
  }>;
  topics: string[];
  arc: string;
  arcName: string;
  verified: boolean;
}

export interface SearchIndexPayload {
  records: SearchIndexRecord[];
  characters: string[];
  topics: string[];
  characterProfiles?: SearchIndexCharacterProfile[];
  powerSystem?: SearchIndexPowerSystemItem[];
}

let cachedSearchPayload: SearchIndexPayload | null = null;
let inflightPromise: Promise<SearchIndexPayload> | null = null;

export function getCachedSearchPayload(): SearchIndexPayload | null {
  return cachedSearchPayload;
}

export async function fetchSearchIndex(): Promise<SearchIndexPayload> {
  if (cachedSearchPayload) {
    return cachedSearchPayload;
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = fetch("/search-index.json")
    .then((res) => {
      if (!res.ok) throw new Error("Failed to load search index");
      return res.json();
    })
    .then((data: SearchIndexPayload | SearchIndexRecord[]) => {
      let payload: SearchIndexPayload;
      if (Array.isArray(data)) {
        const chars = new Set<string>();
        const topics = new Set<string>();
        data.forEach((d) => {
          d.characters.forEach((c) => chars.add(c));
          d.topics.forEach((t) => topics.add(t));
        });
        payload = {
          records: data,
          characters: Array.from(chars).sort(),
          topics: Array.from(topics).sort(),
          characterProfiles: [],
          powerSystem: [],
        };
      } else {
        payload = {
          records: data.records || [],
          characters: data.characters || [],
          topics: data.topics || [],
          characterProfiles: data.characterProfiles || [],
          powerSystem: data.powerSystem || [],
        };
      }
      cachedSearchPayload = payload;
      inflightPromise = null;
      return payload;
    })
    .catch((err) => {
      inflightPromise = null;
      throw err;
    });

  return inflightPromise;
}

export function preloadSearchIndex(): void {
  if (typeof window !== "undefined" && !cachedSearchPayload && !inflightPromise) {
    fetchSearchIndex().catch(() => {});
  }
}

