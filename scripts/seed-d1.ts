import fs from "node:fs";
import path from "node:path";
import {
  getAllArcs,
  getAllCharacters,
  getAllCharacterProfiles,
  getAllContributors,
  getAllIfRoutes,
  getAllQnas,
  getAllTopics,
  getAllTrivia,
  getAllTwitterShortStories,
  getReadingGuide,
  getSupplements,
  getTimelineData,
} from "../lib/content-loader";
import { getEntrySources } from "../lib/schema";
import { getAnimeCatalog, getSeasonEpisodes } from "../lib/anime-loader";
import {
  getAllCharacterStars,
  getAllConstellations,
  getAllStars,
} from "../lib/constellation-loader";
import {
  getAllPowerSystemCategories,
  getAllPowerSystemEntries,
} from "../lib/power-system-loader";
import { POWER_SYSTEM_CATEGORY_MAP } from "../lib/power-system-schema";

const ROOT_DIR = path.resolve(__dirname, "..");
const SEED_DIR = path.join(ROOT_DIR, ".cache", "d1-seed");
const STATEMENTS_PER_FILE = 400;

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return `'${val.replace(/'/g, "''")}'`;
}

function sqlJson(val: unknown): string {
  return sqlStr(JSON.stringify(val));
}

export function generateD1SeedFiles(outDir = SEED_DIR): {
  files: string[];
  totalStatements: number;
} {
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });

  const statements: string[] = [];

  // Rebuild FTS cleanly on full seed
  statements.push("DELETE FROM archive_fts;");

  // 1. Config registries
  const arcs = getAllArcs();
  const stories = getAllIfRoutes();
  const configs: Array<[string, unknown]> = [
    ["arcs", arcs],
    ["stories", stories],
    ["characters", getAllCharacters()],
    ["topics", getAllTopics()],
    ["contributors", getAllContributors()],
    ["reading_guide", getReadingGuide()],
  ];
  for (const [key, val] of configs) {
    statements.push(
      `INSERT OR REPLACE INTO config_kv (key, value_json, updated_by) VALUES (${sqlStr(key)}, ${sqlJson(val)}, 'seed');`
    );
  }

  // 2. Q&As + FTS5
  for (const q of getAllQnas()) {
    const sources = getEntrySources(q);
    const dateStr = q.dateTime || q.date || null;
    statements.push(
      `INSERT OR REPLACE INTO qna_entries (id, question, answer, characters_json, topics_json, arc, sources_json, verified, date_str, deleted_at, updated_by) VALUES (${sqlStr(q.id)}, ${sqlStr(q.question)}, ${sqlStr(q.answer)}, ${sqlJson(q.characters)}, ${sqlJson(q.topics)}, ${sqlStr(q.arc)}, ${sqlJson(sources)}, ${q.verified ? 1 : 0}, ${sqlStr(dateStr)}, NULL, 'seed');`
    );
    statements.push(
      `INSERT INTO archive_fts (entry_type, id, arc, title, body, characters, topics) VALUES ('qna', ${sqlStr(q.id)}, ${sqlStr(q.arc)}, ${sqlStr(q.question)}, ${sqlStr(q.answer)}, ${sqlStr(q.characters.join(" "))}, ${sqlStr(q.topics.join(" "))});`
    );
  }

  // 3. Trivia + FTS5
  for (const t of getAllTrivia()) {
    const sources = getEntrySources(t);
    const dateStr = t.dateTime || t.date || null;
    statements.push(
      `INSERT OR REPLACE INTO trivia_entries (id, title, text, characters_json, topics_json, arc, sources_json, verified, date_str, deleted_at, updated_by) VALUES (${sqlStr(t.id)}, ${sqlStr(t.title ?? null)}, ${sqlStr(t.text)}, ${sqlJson(t.characters)}, ${sqlJson(t.topics)}, ${sqlStr(t.arc)}, ${sqlJson(sources)}, ${t.verified ? 1 : 0}, ${sqlStr(dateStr)}, NULL, 'seed');`
    );
    statements.push(
      `INSERT INTO archive_fts (entry_type, id, arc, title, body, characters, topics) VALUES ('trivia', ${sqlStr(t.id)}, ${sqlStr(t.arc)}, ${sqlStr(t.title || "")}, ${sqlStr(t.text)}, ${sqlStr(t.characters.join(" "))}, ${sqlStr(t.topics.join(" "))});`
    );
  }

  // 4. Characters, Stories, Supplements, Twitter Short Stories
  for (const c of getAllCharacterProfiles()) {
    statements.push(
      `INSERT OR REPLACE INTO characters (id, name, arc, data_json, deleted_at, updated_by) VALUES (${sqlStr(c.id)}, ${sqlStr(c.name)}, ${sqlStr(c.arc)}, ${sqlJson(c)}, NULL, 'seed');`
    );
  }

  for (const s of stories) {
    statements.push(
      `INSERT OR REPLACE INTO stories (slug, name, story_type, data_json, deleted_at, updated_by) VALUES (${sqlStr(s.slug)}, ${sqlStr(s.name)}, ${sqlStr(s.type || "if")}, ${sqlJson(s)}, NULL, 'seed');`
    );
    for (const sup of getSupplements(s.slug)) {
      statements.push(
        `INSERT OR REPLACE INTO supplements (id, story_slug, data_json, deleted_at, updated_by) VALUES (${sqlStr(sup.id)}, ${sqlStr(s.slug)}, ${sqlJson(sup)}, NULL, 'seed');`
      );
    }
  }

  for (const tss of getAllTwitterShortStories()) {
    statements.push(
      `INSERT OR REPLACE INTO twitter_short_stories (id, arc, data_json, deleted_at, updated_by) VALUES (${sqlStr(tss.id)}, ${sqlStr(tss.arc || "general")}, ${sqlJson(tss)}, NULL, 'seed');`
    );
  }

  // 5. Anime catalog & episodes
  for (const season of getAnimeCatalog()) {
    statements.push(
      `INSERT OR REPLACE INTO anime_seasons (id, sort_order, data_json, deleted_at, updated_by) VALUES (${sqlStr(season.id)}, ${season.order}, ${sqlJson(season)}, NULL, 'seed');`
    );
    for (const ep of getSeasonEpisodes(season.id)) {
      statements.push(
        `INSERT OR REPLACE INTO anime_episodes (id, season_id, episode_number, data_json, deleted_at, updated_by) VALUES (${sqlStr(ep.id)}, ${sqlStr(season.id)}, ${ep.episodeNumber}, ${sqlJson(ep)}, NULL, 'seed');`
      );
    }
  }

  // 6. Timeline & Constellations
  const timeline = getTimelineData();
  for (const era of timeline.eras) {
    statements.push(
      `INSERT OR REPLACE INTO timeline_eras (id, sort_order, data_json, deleted_at, updated_by) VALUES (${sqlStr(era.id)}, ${era.order}, ${sqlJson(era)}, NULL, 'seed');`
    );
  }
  for (const ev of timeline.events) {
    statements.push(
      `INSERT OR REPLACE INTO timeline_events (id, era_id, sort_order, arc, importance, data_json, deleted_at, updated_by) VALUES (${sqlStr(ev.id)}, ${sqlStr(ev.eraId)}, ${ev.order ?? 0}, NULL, ${ev.importance ?? "NULL"}, ${sqlJson(ev)}, NULL, 'seed');`
    );
  }
  for (const route of timeline.ifRoutes) {
    statements.push(
      `INSERT OR REPLACE INTO timeline_if_routes (slug, data_json, deleted_at, updated_by) VALUES (${sqlStr(route.slug)}, ${sqlJson(route)}, NULL, 'seed');`
    );
  }

  const constellationEntries: Array<[string, unknown]> = [
    ["stars", getAllStars()],
    ["constellations", getAllConstellations()],
    ["character-stars", getAllCharacterStars()],
  ];
  for (const [key, data] of constellationEntries) {
    statements.push(
      `INSERT OR REPLACE INTO constellation_data (key, data_json, updated_by) VALUES (${sqlStr(key)}, ${sqlJson(data)}, 'seed');`
    );
  }

  // 7. Power System Categories & Entries
  for (const cat of getAllPowerSystemCategories()) {
    const order = POWER_SYSTEM_CATEGORY_MAP[cat.slug]?.order ?? 99;
    statements.push(
      `INSERT OR REPLACE INTO power_system_categories (slug, sort_order, arc, data_json, updated_by) VALUES (${sqlStr(cat.slug)}, ${order}, ${sqlStr(cat.arc)}, ${sqlJson(cat)}, 'seed');`
    );
  }
  for (const entry of getAllPowerSystemEntries()) {
    statements.push(
      `INSERT OR REPLACE INTO power_system_entries (id, category, name, arc, verified, data_json, deleted_at, updated_by) VALUES (${sqlStr(entry.id)}, ${sqlStr(entry.category)}, ${sqlStr(entry.name)}, ${sqlStr(entry.arc)}, ${entry.verified ? 1 : 0}, ${sqlJson(entry)}, NULL, 'seed');`
    );
  }

  const files: string[] = [];
  for (let i = 0; i < statements.length; i += STATEMENTS_PER_FILE) {
    const chunkIndex = Math.floor(i / STATEMENTS_PER_FILE) + 1;
    const filename = `seed_${String(chunkIndex).padStart(3, "0")}.sql`;
    const filePath = path.join(outDir, filename);
    const body = statements.slice(i, i + STATEMENTS_PER_FILE).join("\n") + "\n";
    fs.writeFileSync(filePath, body, "utf-8");
    files.push(filename);
  }

  return { files, totalStatements: statements.length };
}

if (require.main === module) {
  const { files, totalStatements } = generateD1SeedFiles();
  console.log(
    `✓ Generated ${files.length} D1 seed SQL files (${totalStatements} statements) in .cache/d1-seed/`
  );
}
