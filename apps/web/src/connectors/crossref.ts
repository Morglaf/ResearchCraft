import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import { fillUrlTemplate, transportFetch } from "../lib/transport";
import type { BuiltinConnector, SearchOpts } from "./types";

function mapItem(item: Record<string, unknown>): NoticePartial {
  const titleArr = item.title as string[] | undefined;
  const authors = Array.isArray(item.author)
    ? (item.author as { given?: string; family?: string }[]).map((a) =>
        [a.given, a.family].filter(Boolean).join(" "),
      )
    : [];
  const created = item.created as { dateParts?: number[][] } | undefined;
  const year = created?.dateParts?.[0]?.[0];
  const doi = item.DOI ? String(item.DOI) : undefined;
  const urls = [];
  if (doi) {
    urls.push({
      label: "DOI",
      href: `https://doi.org/${doi}`,
      kind: "landing",
    });
  }
  if (typeof item.URL === "string") {
    urls.push({ label: "Crossref", href: item.URL, kind: "landing" });
  }

  return {
    title: titleArr?.[0] ?? "Sans titre",
    authors,
    year,
    doi,
    abstractText: item.abstract ? String(item.abstract).replace(/<[^>]+>/g, "") : undefined,
    docType: item.type ? String(item.type) : undefined,
    language: item.language ? String(item.language) : undefined,
    urls,
    sources: ["crossref"],
  };
}

export const crossrefConnector: BuiltinConnector = {
  id: "crossref",
  async search(opts: SearchOpts, profile: SourceProfile) {
    const started = performance.now();
    const template =
      profile.request?.urlTemplate ??
      "https://api.crossref.org/works?query={query}&rows={limit}";
    let url = fillUrlTemplate(template, {
      query: opts.query,
      limit: opts.limit,
      page: 1,
    });
    if (opts.mailto && !url.includes("mailto=")) {
      url += `${url.includes("?") ? "&" : "?"}mailto=${encodeURIComponent(opts.mailto)}`;
    }

    const res = await transportFetch(url, {
      mode: profile.transport ?? "direct",
      timeoutMs: profile.request?.timeoutMs ?? 8000,
      accept: "application/json",
    });

    if (!res.ok) {
      return {
        sourceId: "crossref",
        notices: [],
        error: res.error ?? `HTTP ${res.status}`,
        transportUsed: res.transportUsed,
        durationMs: performance.now() - started,
      };
    }

    const data = JSON.parse(res.bodyText) as {
      message?: { items?: Record<string, unknown>[] };
    };
    const notices = (data.message?.items ?? []).map(mapItem);
    return {
      sourceId: "crossref",
      notices,
      transportUsed: res.transportUsed,
      durationMs: performance.now() - started,
    };
  },
};
