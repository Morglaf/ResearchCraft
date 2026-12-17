import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Notice, SourceProfile } from "@researchcraft/source-schema";
import { BUILTIN_SOURCES } from "@researchcraft/source-schema";

export type ThemeMode = "light" | "dark" | "system";

export type Preferences = {
  activeSourceIds: string[];
  sortBy: string;
  limit: number;
  mailto: string;
  theme: ThemeMode;
  /** "auto" = detect browser language */
  locale: string;
};

export type HistoryEntry = {
  id: string;
  query: string;
  sourceIds: string[];
  timestamp: number;
  resultCount: number;
};

export type FavoriteEntry = {
  id: string;
  notice: Notice;
  tags: string[];
  notes: string;
  savedAt: number;
};

interface ResearchCraftDB extends DBSchema {
  preferences: { key: string; value: Preferences };
  sources: { key: string; value: SourceProfile };
  history: { key: string; value: HistoryEntry; indexes: { "by-date": number } };
  favorites: { key: string; value: FavoriteEntry; indexes: { "by-date": number } };
}

const DB_NAME = "researchcraft";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ResearchCraftDB>> | null = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<ResearchCraftDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore("preferences");
        db.createObjectStore("sources", { keyPath: "id" });
        const history = db.createObjectStore("history", { keyPath: "id" });
        history.createIndex("by-date", "timestamp");
        const favorites = db.createObjectStore("favorites", { keyPath: "id" });
        favorites.createIndex("by-date", "savedAt");
      },
    });
  }
  return dbPromise;
}

const DEFAULT_PREFS: Preferences = {
  activeSourceIds: BUILTIN_SOURCES.map((s) => s.id),
  sortBy: "relevance",
  limit: 20,
  mailto: "researchcraft@localhost",
  theme: "system",
  locale: "auto",
};

export async function getPreferences(): Promise<Preferences> {
  const db = await getDb();
  const stored = await db.get("preferences", "default");
  return { ...DEFAULT_PREFS, ...stored };
}

export async function setPreferences(prefs: Preferences): Promise<void> {
  const db = await getDb();
  await db.put("preferences", prefs, "default");
}

function migrateProxyUrl(source: SourceProfile): SourceProfile {
  if (source.proxyUrl && /127\.0\.0\.1:8788|localhost:8788/i.test(source.proxyUrl)) {
    return { ...source, proxyUrl: "/api/user-proxy?url={url}" };
  }
  return source;
}

export async function ensureBuiltinSources(): Promise<SourceProfile[]> {
  const db = await getDb();
  const existing = await db.getAll("sources");
  if (existing.length === 0) {
    for (const src of BUILTIN_SOURCES) {
      await db.put("sources", src);
    }
    return [...BUILTIN_SOURCES];
  }
  // Merge any missing builtins (upgrade path)
  const ids = new Set(existing.map((s) => s.id));
  for (const src of BUILTIN_SOURCES) {
    if (!ids.has(src.id)) await db.put("sources", src);
  }
  // Fix legacy local proxy URLs stored in IndexedDB
  for (const src of existing) {
    const migrated = migrateProxyUrl(src);
    if (JSON.stringify(migrated) !== JSON.stringify(src)) {
      await db.put("sources", migrated);
    }
  }
  return db.getAll("sources");
}

export async function saveSource(source: SourceProfile): Promise<void> {
  const db = await getDb();
  await db.put("sources", source);
}

export async function deleteSource(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("sources", id);
}

export async function addHistory(entry: Omit<HistoryEntry, "id">): Promise<void> {
  const db = await getDb();
  const id = `${entry.timestamp}-${Math.random().toString(36).slice(2, 8)}`;
  await db.put("history", { ...entry, id });
  const all = await db.getAllFromIndex("history", "by-date");
  if (all.length > 100) {
    const oldest = all.slice(0, all.length - 100);
    for (const item of oldest) await db.delete("history", item.id);
  }
}

export async function listHistory(): Promise<HistoryEntry[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("history", "by-date");
  return all.reverse();
}

export async function toggleFavorite(notice: Notice): Promise<boolean> {
  const db = await getDb();
  const existing = await db.get("favorites", notice.id);
  if (existing) {
    await db.delete("favorites", notice.id);
    return false;
  }
  await db.put("favorites", {
    id: notice.id,
    notice,
    tags: [],
    notes: "",
    savedAt: Date.now(),
  });
  return true;
}

export async function listFavorites(): Promise<FavoriteEntry[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("favorites", "by-date");
  return all.reverse();
}

export async function isFavorite(id: string): Promise<boolean> {
  const db = await getDb();
  return Boolean(await db.get("favorites", id));
}
