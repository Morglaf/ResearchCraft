import {
  SourceProfileSchema,
  type SourceProfile,
} from "@researchcraft/source-schema";

export const SOURCE_PACK_START = "==SourcePack==";
export const SOURCE_PACK_END = "==/SourcePack==";

const GREASYFORK_HOSTS = new Set([
  "greasyfork.org",
  "www.greasyfork.org",
  "update.greasyfork.org",
]);

export type GreasyForkRef = {
  id: string;
  userJsUrl: string;
  metaJsUrl: string;
};

export type ParsedUserscript = {
  version: string;
  name?: string;
  profiles: SourceProfile[];
  parseCode?: string;
  parseIds: string[];
};

type SourcePackPayload = {
  profiles?: unknown;
  parseIds?: unknown;
};

function headerValue(code: string, key: string): string | undefined {
  const re = new RegExp(`^//\\s*@${key}\\s+(.+)$`, "im");
  const match = code.match(re);
  return match?.[1]?.trim() || undefined;
}

export function parseUserscriptHeader(code: string): {
  version: string;
  name?: string;
} {
  return {
    version: headerValue(code, "version") ?? "0",
    name: headerValue(code, "name"),
  };
}

export function isNewerVersion(remote: string, local?: string): boolean {
  if (!local) return true;
  if (remote === local) return false;
  const parse = (value: string) =>
    value
      .split(/[^\d]+/)
      .filter(Boolean)
      .map((part) => Number(part));
  const remoteParts = parse(remote);
  const localParts = parse(local);
  if (remoteParts.length === 0 || localParts.length === 0) {
    return remote !== local;
  }
  const len = Math.max(remoteParts.length, localParts.length);
  for (let i = 0; i < len; i++) {
    const a = remoteParts[i] ?? 0;
    const b = localParts[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

export function resolveGreasyForkRef(input: string): GreasyForkRef {
  const raw = input.trim();
  if (!raw) throw new Error("URL vide");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("URL invalide");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Seules les URL https sont acceptées");
  }
  if (!GREASYFORK_HOSTS.has(parsed.hostname)) {
    throw new Error("Hôte non pris en charge");
  }

  const idMatch = parsed.pathname.match(/\/scripts\/(\d+)/);
  if (!idMatch?.[1]) {
    throw new Error("Identifiant de script introuvable");
  }

  const id = idMatch[1];
  return {
    id,
    userJsUrl: `https://update.greasyfork.org/scripts/${id}.user.js`,
    metaJsUrl: `https://update.greasyfork.org/scripts/${id}.meta.js`,
  };
}

async function fetchText(url: string, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "text/javascript, text/plain, */*" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGreasyForkMeta(ref: GreasyForkRef): Promise<string> {
  return fetchText(ref.metaJsUrl);
}

export async function fetchGreasyForkUserJs(ref: GreasyForkRef): Promise<string> {
  return fetchText(ref.userJsUrl);
}

function extractPackJson(code: string): unknown {
  const start = code.indexOf(SOURCE_PACK_START);
  const end = code.indexOf(SOURCE_PACK_END);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error("Bloc de profils introuvable");
  }
  const raw = code.slice(start + SOURCE_PACK_START.length, end).trim();
  if (!raw) throw new Error("Bloc de profils vide");
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error("Bloc de profils JSON invalide");
  }
}

function extractProfiles(payload: unknown): {
  profiles: unknown[];
  parseIds: string[];
} {
  if (Array.isArray(payload)) {
    return { profiles: payload, parseIds: [] };
  }
  if (payload && typeof payload === "object") {
    const pack = payload as SourcePackPayload & Record<string, unknown>;
    if (Array.isArray(pack.profiles)) {
      const parseIds = Array.isArray(pack.parseIds)
        ? pack.parseIds.filter((id): id is string => typeof id === "string")
        : [];
      return { profiles: pack.profiles, parseIds };
    }
    if (typeof pack.id === "string" && typeof pack.name === "string") {
      return { profiles: [payload], parseIds: [] };
    }
  }
  throw new Error("Aucun profil dans le script");
}

function extractNamedFunction(code: string, name: string): string | undefined {
  const startRe = new RegExp(`function\\s+${name}\\s*\\(`);
  const startMatch = startRe.exec(code);
  if (!startMatch || startMatch.index == null) return undefined;

  const from = startMatch.index;
  const braceStart = code.indexOf("{", from);
  if (braceStart < 0) return undefined;

  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = braceStart; i < code.length; i++) {
    const ch = code[i]!;
    const next = code[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle || inDouble || inTemplate) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === "`") inTemplate = false;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "`") {
      inTemplate = true;
      continue;
    }
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (depth === 0) {
        return code.slice(from, i + 1);
      }
    }
  }
  return undefined;
}

export function profilesFromPack(
  payload: unknown,
  parseCode?: string,
): { profiles: SourceProfile[]; parseIds: string[] } {
  const extracted = extractProfiles(payload);
  const profiles: SourceProfile[] = [];
  for (const item of extracted.profiles) {
    if (!item || typeof item !== "object") continue;
    const draft = { ...(item as Record<string, unknown>) };
    if (draft.kind === "builtin") continue;

    const id = typeof draft.id === "string" ? draft.id : "";
    const script = draft.script as { code?: string } | undefined;
    const wantsParse =
      Boolean(parseCode) &&
      (extracted.parseIds.includes(id) || Boolean(script && !script.code));

    if (wantsParse && parseCode) {
      draft.script = { language: "js", code: parseCode, entry: "parse" };
    }

    profiles.push(SourceProfileSchema.parse(draft));
  }

  if (profiles.length === 0) {
    throw new Error("Aucun profil utilisable dans le script");
  }

  return { profiles, parseIds: extracted.parseIds };
}

export function parseUserscript(code: string): ParsedUserscript {
  const header = parseUserscriptHeader(code);
  const payload = extractPackJson(code);
  const parseCode = extractNamedFunction(code, "parse");
  const extracted = profilesFromPack(payload, parseCode);

  return {
    version: header.version,
    name: header.name,
    profiles: extracted.profiles,
    parseCode,
    parseIds: extracted.parseIds,
  };
}

export function stampRemoteProfile(
  profile: SourceProfile,
  ref: GreasyForkRef,
  version: string,
  previous?: SourceProfile,
): SourceProfile {
  return {
    ...profile,
    enabled: previous?.enabled ?? profile.enabled,
    remoteUrl: ref.userJsUrl,
    remoteId: ref.id,
    remoteVersion: version,
    remoteMissing: false,
  };
}

export async function loadGreasyForkPack(input: string): Promise<{
  ref: GreasyForkRef;
  pack: ParsedUserscript;
}> {
  const ref = resolveGreasyForkRef(input);
  const code = await fetchGreasyForkUserJs(ref);
  return { ref, pack: parseUserscript(code) };
}
