import fs from "node:fs";
import path from "node:path";
import {
  qnaEntrySchema,
  triviaEntrySchema,
  twitterShortStorySchema,
  ArcConfig,
  IfRouteConfig,
} from "../lib/schema";
import {
  POWER_SYSTEM_CATEGORY_MAP,
  POWER_SYSTEM_CATEGORY_SLUGS,
  powerSystemEntrySchema,
  type PowerSystemCategorySlug,
} from "../lib/power-system-schema";
import { getEntryDetailHighlights } from "../lib/power-system-utils";

const ROOT_DIR = path.resolve(__dirname, "..");
const CONTENT_CONFIG_DIR = path.join(ROOT_DIR, "content", "config");
const CONTENT_QNA_DIR = path.join(ROOT_DIR, "content", "qna");
const CONTENT_TRIVIA_DIR = path.join(ROOT_DIR, "content", "trivia");
const CONTENT_TWITTER_STORIES_DIR = path.join(ROOT_DIR, "content", "twitter-short-stories");
const CONTENT_CHARACTERS_DIR = path.join(ROOT_DIR, "content", "characters");
const CONTENT_POWER_SYSTEM_ENTRIES_DIR = path.join(ROOT_DIR, "content", "power-system", "entries");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");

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

export interface SearchIndexCharacterProfile {
  id: string;
  name: string;
  arc: string;
  japaneseName?: string;
  aliases: Array<string | { name: string; arc?: string }>;
}

export interface SearchIndexPowerSystemItem {
  id: string;
  category: PowerSystemCategorySlug;
  categoryName: string;
  name: string;
  japaneseName?: string;
  aliases: Array<{ name: string; arc?: string }>;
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

function getArcNameMap(): Map<string, string> {
  const map = new Map<string, string>();
  map.set("general", "General / No Story Spoilers");

  const arcsFile = path.join(CONTENT_CONFIG_DIR, "arcs.json");
  if (fs.existsSync(arcsFile)) {
    const arcs: ArcConfig[] = JSON.parse(fs.readFileSync(arcsFile, "utf-8"));
    for (const a of arcs) {
      map.set(a.slug, `Arc ${a.order}: ${a.name}`);
    }
  }

  const ifRoutesFile = path.join(CONTENT_CONFIG_DIR, "stories.json");
  if (fs.existsSync(ifRoutesFile)) {
    const ifRoutes: IfRouteConfig[] = JSON.parse(fs.readFileSync(ifRoutesFile, "utf-8"));
    for (const r of ifRoutes) {
      map.set(r.slug, r.name);
    }
  }

  return map;
}

function getRegisteredTags(): { characters: string[]; topics: string[] } {
  const charsFile = path.join(CONTENT_CONFIG_DIR, "characters.json");
  const topicsFile = path.join(CONTENT_CONFIG_DIR, "topics.json");

  const characters: string[] = fs.existsSync(charsFile) ? JSON.parse(fs.readFileSync(charsFile, "utf-8")) : [];
  const topics: string[] = fs.existsSync(topicsFile) ? JSON.parse(fs.readFileSync(topicsFile, "utf-8")) : [];

  return { characters, topics };
}

export function buildSearchIndex(): SearchIndexPayload {
  const records: SearchIndexRecord[] = [];
  const arcMap = getArcNameMap();
  const { characters: configChars, topics: configTopics } = getRegisteredTags();

  const characterSet = new Set<string>(configChars);
  const topicSet = new Set<string>(configTopics);

  if (fs.existsSync(CONTENT_QNA_DIR)) {
    const files = fs.readdirSync(CONTENT_QNA_DIR);
    const validFiles = files.filter(
      (file) => file.endsWith(".json") && !file.startsWith("_")
    );

    for (const file of validFiles) {
      const fullPath = path.join(CONTENT_QNA_DIR, file);
      try {
        const raw = fs.readFileSync(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        const entry = qnaEntrySchema.parse(parsed);

        const cleanAnswer = entry.answer.replace(/\s+/g, " ").trim();
        const snippet =
          cleanAnswer.length > 200
            ? cleanAnswer.slice(0, 197) + "..."
            : cleanAnswer;

        entry.characters.forEach((c) => characterSet.add(c));
        entry.topics.forEach((t) => topicSet.add(t));

        records.push({
          id: entry.id,
          entryType: "qna",
          question: entry.question,
          answerSnippet: snippet,
          answerSearchText: cleanAnswer,
          characters: entry.characters,
          topics: entry.topics,
          arc: entry.arc,
          arcName: arcMap.get(entry.arc) || entry.arc,
          verified: entry.verified,
          dateTime: entry.dateTime || entry.date || undefined,
        });
      } catch (err) {
        console.error(`Error indexing file ${file}:`, err);
      }
    }
  }

  // Index Trivia & Author Comments
  if (fs.existsSync(CONTENT_TRIVIA_DIR)) {
    const files = fs.readdirSync(CONTENT_TRIVIA_DIR);
    const validFiles = files.filter(
      (file) => file.endsWith(".json") && !file.startsWith("_")
    );

    for (const file of validFiles) {
      const fullPath = path.join(CONTENT_TRIVIA_DIR, file);
      try {
        const raw = fs.readFileSync(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        const entry = triviaEntrySchema.parse(parsed);

        const cleanText = entry.text.replace(/\s+/g, " ").trim();
        const snippet =
          cleanText.length > 200
            ? cleanText.slice(0, 197) + "..."
            : cleanText;

        entry.characters.forEach((c) => characterSet.add(c));
        entry.topics.forEach((t) => topicSet.add(t));

        records.push({
          id: entry.id,
          entryType: "trivia",
          title: entry.title,
          question: entry.title || snippet,
          answerSnippet: snippet,
          answerSearchText: cleanText,
          characters: entry.characters,
          topics: entry.topics,
          arc: entry.arc,
          arcName: arcMap.get(entry.arc) || entry.arc,
          verified: entry.verified,
          dateTime: entry.dateTime || entry.date || undefined,
        });
      } catch (err) {
        console.error(`Error indexing trivia file ${file}:`, err);
      }
    }
  }

  // Index Twitter Short Stories
  if (fs.existsSync(CONTENT_TWITTER_STORIES_DIR)) {
    const files = fs.readdirSync(CONTENT_TWITTER_STORIES_DIR);
    const validFiles = files.filter(
      (file) => file.endsWith(".json") && !file.startsWith("_")
    );

    for (const file of validFiles) {
      const fullPath = path.join(CONTENT_TWITTER_STORIES_DIR, file);
      try {
        const raw = fs.readFileSync(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        const entry = twitterShortStorySchema.parse(parsed);

        const cleanStory = entry.story.replace(/\s+/g, " ").trim();
        const snippet =
          cleanStory.length > 200
            ? cleanStory.slice(0, 197) + "..."
            : cleanStory;

        entry.characters.forEach((c) => characterSet.add(c));
        // Explicitly NO topic tags for twitter short stories!

        records.push({
          id: entry.id,
          entryType: "twitter-story",
          title: entry.title,
          question: entry.title || snippet,
          answerSnippet: snippet,
          answerSearchText: cleanStory,
          characters: entry.characters,
          topics: [],
          arc: entry.arc || "general",
          arcName: arcMap.get(entry.arc || "general") || "General / Lore",
          verified: entry.verified,
          dateTime: entry.date,
        });
      } catch (err) {
        console.error(`Error indexing twitter short story file ${file}:`, err);
      }
    }
  }

  // Index Character Profiles
  const characterProfiles: SearchIndexCharacterProfile[] = [];
  if (fs.existsSync(CONTENT_CHARACTERS_DIR)) {
    const files = fs.readdirSync(CONTENT_CHARACTERS_DIR);
    const validFiles = files
      .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
      .sort();

    for (const file of validFiles) {
      const fullPath = path.join(CONTENT_CHARACTERS_DIR, file);
      try {
        const raw = fs.readFileSync(fullPath, "utf-8");
        const parsed = JSON.parse(raw);
        characterProfiles.push({
          id: parsed.id,
          name: parsed.name,
          arc: parsed.arc,
          japaneseName: parsed.japaneseName,
          aliases: (parsed.aliases || []).map((a: { name: string; arc?: string }) => ({
            name: a.name,
            arc: a.arc || parsed.arc,
          })),
        });
      } catch (err) {
        console.error(`Error indexing character profile ${file}:`, err);
      }
    }
  }

  // Index Power System Entries
  const powerSystem: SearchIndexPowerSystemItem[] = [];
  if (fs.existsSync(CONTENT_POWER_SYSTEM_ENTRIES_DIR)) {
    for (const category of POWER_SYSTEM_CATEGORY_SLUGS) {
      const catDir = path.join(CONTENT_POWER_SYSTEM_ENTRIES_DIR, category);
      if (!fs.existsSync(catDir)) continue;
      const files = fs
        .readdirSync(catDir)
        .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
        .sort();
      for (const file of files) {
        const fullPath = path.join(catDir, file);
        try {
          const raw = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
          const entry = powerSystemEntrySchema.parse(raw);
          entry.topics.forEach((t) => topicSet.add(t));
          const detailsText = getEntryDetailHighlights(entry)
            .map((h) => `${h.label} ${h.value}`)
            .join(" ");

          powerSystem.push({
            id: entry.id,
            category: entry.category,
            categoryName: POWER_SYSTEM_CATEGORY_MAP[entry.category]?.name || entry.category,
            name: entry.name,
            japaneseName: entry.japaneseName,
            aliases: entry.aliases.map((a) => ({ name: a.name, arc: a.arc })),
            summary: entry.summary,
            detailsText,
            holders: entry.holders.map((h) => ({
              characterName: h.characterName,
              abilityName: h.abilityName,
              description: h.description,
              arc: h.arc,
            })),
            sections: [
              ...entry.loreSections.map((s) => ({
                text: `${s.title} ${s.content}`,
                arc: s.arc,
              })),
              ...(entry.details.abilities || []).map((a) => ({
                text: `${a.name} ${a.description || ""}`,
                arc: a.arc,
              })),
              ...(entry.details.terms || []).map((t) => ({
                text: `${t.name} ${t.description || ""}`,
                arc: t.arc,
              })),
            ],
            topics: entry.topics,
            arc: entry.arc,
            arcName: arcMap.get(entry.arc) || entry.arc,
            verified: entry.verified,
          });
        } catch (err) {
          console.error(`Error indexing power system entry ${category}/${file}:`, err);
        }
      }
    }
  }

  return {
    records,
    characters: Array.from(characterSet).sort(),
    topics: Array.from(topicSet).sort(),
    characterProfiles,
    powerSystem,
  };
}

function run() {
  console.log("Generating comprehensive search index for Fuse.js...");
  const payload = buildSearchIndex();

  if (!fs.existsSync(PUBLIC_DIR)) {
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  }

  const outputPath = path.join(PUBLIC_DIR, "search-index.json");
  fs.writeFileSync(outputPath, JSON.stringify(payload), "utf-8");

  const stat = fs.statSync(outputPath);
  console.log(
    `✓ Search index written to public/search-index.json (${payload.records.length} records, ${payload.characters.length} characters, ${payload.topics.length} topics, ${(stat.size / 1024).toFixed(2)} KB)`
  );
}

if (require.main === module) {
  run();
}
