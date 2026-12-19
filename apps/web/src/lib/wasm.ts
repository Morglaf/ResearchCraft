import type { Notice, RankOptions } from "@researchcraft/source-schema";

type WasmModule = {
  default: (input?: unknown) => Promise<unknown>;
  normalize_notices: (raw: unknown) => unknown;
  merge_dedupe: (raw: unknown) => unknown;
  filter_and_rank: (raw: unknown, opts: unknown) => unknown;
};

let wasm: WasmModule | null = null;
let initPromise: Promise<WasmModule> | null = null;

async function loadWasm(): Promise<WasmModule> {
  if (wasm) return wasm;
  if (!initPromise) {
    initPromise = (async () => {
      const mod = (await import("researchcraft-core")) as WasmModule;
      await mod.default();
      wasm = mod;
      return mod;
    })();
  }
  return initPromise;
}

export async function normalizeNotices(partials: unknown[]): Promise<Notice[]> {
  const mod = await loadWasm();
  return mod.normalize_notices(partials) as Notice[];
}

export async function mergeDedupe(notices: Notice[]): Promise<Notice[]> {
  const mod = await loadWasm();
  return mod.merge_dedupe(notices) as Notice[];
}

export async function filterAndRank(
  notices: Notice[],
  opts: RankOptions,
): Promise<Notice[]> {
  const mod = await loadWasm();
  return mod.filter_and_rank(notices, {
    query: opts.query,
    sortBy: opts.sortBy,
    yearMin: opts.yearMin,
    yearMax: opts.yearMax,
    docTypes: opts.docTypes,
    formats: opts.formats,
    languages: opts.languages,
    sources: opts.sources,
  }) as Notice[];
}

export async function ensureWasmReady(): Promise<boolean> {
  try {
    await loadWasm();
    return true;
  } catch (err) {
    console.warn("WASM indisponible, fallback JS léger", err);
    return false;
  }
}

/** Lightweight JS fallback if WASM is not built yet */
export function jsNormalize(partials: Record<string, unknown>[]): Notice[] {
  return partials.map((p, i) => {
    const title = String(p.title ?? p.name ?? p.display_name ?? "Sans titre");
    const doi = p.doi ? String(p.doi).replace(/^https?:\/\/doi\.org\//i, "") : undefined;
    const sources = Array.isArray(p.sources)
      ? (p.sources as string[])
      : p.source
        ? [String(p.source)]
        : [];
    return {
      id: String(p.id ?? doi ?? `tmp-${i}-${title.slice(0, 24)}`),
      title,
      authors: Array.isArray(p.authors)
        ? (p.authors as string[])
        : typeof p.authors === "string"
          ? String(p.authors).split(/[,|]/).map((s) => s.trim())
          : [],
      year: typeof p.year === "number" ? p.year : undefined,
      doi,
      isbn: p.isbn ? String(p.isbn) : undefined,
      md5: p.md5 ? String(p.md5) : undefined,
      arxivId: p.arxivId ? String(p.arxivId) : p.arxiv_id ? String(p.arxiv_id) : undefined,
      halId: p.halId ? String(p.halId) : undefined,
      abstractText: p.abstract
        ? String(p.abstract)
        : p.abstractText
          ? String(p.abstractText)
          : undefined,
      language: p.language ? String(p.language) : undefined,
      docType: p.docType ? String(p.docType) : p.type ? String(p.type) : undefined,
      formats: Array.isArray(p.formats) ? (p.formats as string[]) : [],
      urls: Array.isArray(p.urls)
        ? (p.urls as Notice["urls"])
        : p.url
          ? [{ label: "source", href: String(p.url), kind: "landing" }]
          : [],
      sources,
      score: typeof p.score === "number" ? p.score : undefined,
    };
  });
}

export function jsMergeDedupe(notices: Notice[]): Notice[] {
  const byKey = new Map<string, Notice>();
  for (const n of notices) {
    const key =
      (n.doi && `doi:${n.doi.toLowerCase()}`) ||
      (n.md5 && `md5:${n.md5.toLowerCase()}`) ||
      (n.arxivId && `arxiv:${n.arxivId.toLowerCase()}`) ||
      (n.halId && `hal:${n.halId.toLowerCase()}`) ||
      `t:${n.title.toLowerCase()}|${n.year ?? ""}|${n.authors[0] ?? ""}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...n, sources: [...n.sources] });
      continue;
    }
    for (const s of n.sources) {
      if (!existing.sources.includes(s)) existing.sources.push(s);
    }
    for (const u of n.urls) {
      if (!existing.urls.some((x) => x.href === u.href)) existing.urls.push(u);
    }
    for (const format of n.formats) {
      if (!existing.formats.includes(format)) existing.formats.push(format);
    }
    if (!existing.language && n.language) existing.language = n.language;
    if (!existing.docType && n.docType) existing.docType = n.docType;
    if (!existing.abstractText && n.abstractText) existing.abstractText = n.abstractText;
  }
  return [...byKey.values()];
}
