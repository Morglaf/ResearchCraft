import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import { fillUrlTemplate, transportFetch } from "./transport";
import { runSourceScript } from "./scriptSandbox";
import { applyQueryRewrite } from "./queryRewrite";
import type { ConnectorResult, SearchOpts } from "../connectors/types";

function getByPath(obj: unknown, path?: string): unknown {
  if (!path) return obj;
  const clean = path.replace(/^\$\.?/, "");
  const parts = clean.split(".").filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    const m = part.match(/^(\w+)(?:\[(\d+)\])?$/);
    if (!m) return undefined;
    cur = (cur as Record<string, unknown>)[m[1]!];
    if (m[2] != null) {
      cur = Array.isArray(cur) ? cur[Number(m[2])] : undefined;
    }
  }
  return cur;
}

function extractField(
  item: unknown,
  html: string | undefined,
  rule: { path?: string; css?: string; regex?: string; attr?: string } | undefined,
  rootEl?: Element,
): string | undefined {
  if (!rule) return undefined;
  if (rule.path) {
    const v = getByPath(item, rule.path);
    if (v == null) return undefined;
    if (Array.isArray(v)) return v.map(String).join(", ");
    return String(v).trim() || undefined;
  }
  if (rule.css) {
    const el = rootEl
      ? rootEl.querySelector(rule.css)
      : html
        ? new DOMParser().parseFromString(html, "text/html").querySelector(rule.css)
        : null;
    if (!el) return undefined;
    if (rule.attr) return el.getAttribute(rule.attr) ?? undefined;
    return el.textContent?.replace(/\s+/g, " ").trim() || undefined;
  }
  if (rule.regex) {
    const text = typeof item === "string" ? item : html ?? JSON.stringify(item);
    const m = text.match(new RegExp(rule.regex));
    return m?.[1] ?? m?.[0] ?? undefined;
  }
  return undefined;
}

function mapItem(
  item: unknown,
  profile: SourceProfile,
  htmlChunk?: string,
  rootEl?: Element,
): NoticePartial {
  const extract = profile.extract ?? {};
  const title =
    extractField(item, htmlChunk, extract.title, rootEl) ??
    (typeof item === "object" && item && "title" in item
      ? String((item as { title: unknown }).title)
      : "Sans titre");

  const authorsRaw = extractField(item, htmlChunk, extract.authors, rootEl);
  const authors = authorsRaw
    ? authorsRaw.split(/[,;|]/).map((s) => s.trim()).filter(Boolean)
    : [];

  const yearRaw = extractField(item, htmlChunk, extract.year, rootEl);
  const year = yearRaw ? Number(String(yearRaw).slice(0, 4)) : undefined;

  let url =
    extractField(item, htmlChunk, extract.url, rootEl) ??
    extractField(item, htmlChunk, extract.href, rootEl);
  if (url && profile.baseUrl) {
    try {
      url = new URL(url, profile.baseUrl).toString();
    } catch {
      /* keep raw */
    }
  }

  return {
    title,
    authors,
    year: Number.isFinite(year) ? year : undefined,
    doi: extractField(item, htmlChunk, extract.doi, rootEl),
    isbn: extractField(item, htmlChunk, extract.isbn, rootEl),
    md5: extractField(item, htmlChunk, extract.md5, rootEl),
    abstractText: extractField(item, htmlChunk, extract.abstract, rootEl),
    language: extractField(item, htmlChunk, extract.language, rootEl),
    docType: extractField(item, htmlChunk, extract.docType, rootEl),
    formats: extractField(item, htmlChunk, extract.format, rootEl)
      ? [extractField(item, htmlChunk, extract.format, rootEl)!]
      : [],
    urls: url ? [{ label: profile.name, href: url, kind: "landing" }] : [],
    sources: [profile.id],
  };
}

function parseJsonList(body: string, listPath?: string): unknown[] {
  const data = JSON.parse(body) as unknown;
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    "error" in (data as object)
  ) {
    return [];
  }
  const list = listPath ? getByPath(data, listPath) : data;
  if (Array.isArray(list)) return list;
  if (list && typeof list === "object") {
    const entries = Object.entries(list as Record<string, unknown>);
    const looksLikeIdMap = entries.every(
      ([k, v]) => /^\d+$/.test(k) && v && typeof v === "object" && !Array.isArray(v),
    );
    if (looksLikeIdMap) {
      return entries.map(([id, value]) => ({
        id,
        ...(value as Record<string, unknown>),
      }));
    }
    return [list];
  }
  return [];
}

function parseHtmlList(body: string, itemCss: string): Element[] {
  const doc = new DOMParser().parseFromString(body, "text/html");
  return Array.from(doc.querySelectorAll(itemCss));
}

function resolveQuery(profile: SourceProfile, opts: SearchOpts): string {
  const raw = opts.query.trim();
  if (profile.queryRewrite) {
    return applyQueryRewrite(raw, opts.upstreamFilters ?? {}, profile.queryRewrite);
  }
  return raw;
}

function parsePageBody(
  profile: SourceProfile,
  bodyText: string,
  contentType: string,
  url: string,
  query: string,
  status: number,
): Promise<NoticePartial[]> | NoticePartial[] {
  if (profile.script?.code) {
    return runSourceScript(profile.script.code, {
      query,
      url,
      status,
      bodyText,
      contentType,
    }).then((scripted) =>
      scripted.notices.map((n) => ({
        ...n,
        sources: n.sources?.length ? n.sources : [profile.id],
      })),
    );
  }

  if (profile.kind === "rest-json" || profile.kind === "doi-resolver") {
    return parseJsonList(bodyText, profile.listPath).map((item) =>
      mapItem(item, profile),
    );
  }

  if (profile.kind === "html-scrape") {
    const itemCss = profile.listPath || "article, .result, li";
    return parseHtmlList(bodyText, itemCss).map((el) =>
      mapItem({}, profile, el.outerHTML, el),
    );
  }

  if (profile.kind === "opds-xml") {
    const doc = new DOMParser().parseFromString(bodyText, "application/xml");
    return Array.from(doc.querySelectorAll("entry")).map((entry) => {
      const title = entry.querySelector("title")?.textContent?.trim() ?? "Sans titre";
      const authors = Array.from(entry.querySelectorAll("author name")).map(
        (n) => n.textContent?.trim() ?? "",
      );
      const id = entry.querySelector("id")?.textContent ?? undefined;
      const links = Array.from(entry.querySelectorAll("link"))
        .map((l) => ({
          label: l.getAttribute("title") || "link",
          href: l.getAttribute("href") ?? "",
          kind: (l.getAttribute("type") ?? "").includes("pdf") ? "pdf" : "other",
        }))
        .filter((l) => l.href);
      return {
        title,
        authors: authors.filter(Boolean),
        urls: links,
        sources: [profile.id],
        id,
      } satisfies NoticePartial;
    });
  }

  throw new Error(`Kind non supporté: ${profile.kind}`);
}

export async function runCustomSearch(
  profile: SourceProfile,
  opts: SearchOpts,
): Promise<ConnectorResult> {
  const started = performance.now();
  if (!profile.request?.urlTemplate) {
    return {
      sourceId: profile.id,
      notices: [],
      error: "urlTemplate manquant",
      durationMs: 0,
    };
  }

  const q = resolveQuery(profile, opts);
  const pagination = profile.pagination;
  const startPage = pagination?.start ?? 1;
  const maxPages = pagination?.maxPages ?? 1;
  const pageSizeHint = pagination?.pageSize;
  const targetLimit = opts.limit > 0 ? opts.limit : Number.POSITIVE_INFINITY;

  const all: NoticePartial[] = [];
  let lastTransport: string | undefined;
  let lastError: string | undefined;

  for (let i = 0; i < maxPages; i++) {
    const page = startPage + i;
    if (all.length >= targetLimit) break;

    const url = fillUrlTemplate(profile.request.urlTemplate, {
      query: q,
      limit: opts.limit,
      page,
      doi: q,
      isbn: q.replace(/[-\s]/g, ""),
      id: q,
    });

    const res = await transportFetch(url, {
      mode: profile.transport ?? "direct",
      proxyUrl: profile.proxyUrl,
      timeoutMs: profile.request.timeoutMs ?? 8000,
    });
    lastTransport = res.transportUsed;

    if (!res.ok) {
      lastError =
        res.error === "CORS_OR_NETWORK"
          ? "CORS_OR_NETWORK"
          : (res.error ?? `HTTP ${res.status}`);
      // First page failure = hard error; later page failure = stop with what we have
      if (i === 0) {
        return {
          sourceId: profile.id,
          notices: [],
          error: lastError,
          transportUsed: lastTransport,
          durationMs: performance.now() - started,
        };
      }
      break;
    }

    try {
      const batch = await parsePageBody(
        profile,
        res.bodyText,
        res.contentType,
        url,
        q,
        res.status,
      );
      if (batch.length === 0) break;
      all.push(...batch);

      if (pageSizeHint && batch.length < pageSizeHint) break;
      // No pagination configured → single request
      if (!pagination) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "parse failed";
      if (i === 0) {
        return {
          sourceId: profile.id,
          notices: [],
          error: lastError,
          transportUsed: lastTransport,
          durationMs: performance.now() - started,
        };
      }
      break;
    }
  }

  return {
    sourceId: profile.id,
    notices: all.slice(0, Number.isFinite(targetLimit) ? targetLimit : undefined),
    error: all.length === 0 ? lastError : undefined,
    transportUsed: lastTransport,
    durationMs: performance.now() - started,
  };
}
