import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import { fillUrlTemplate, transportFetch } from "../lib/transport";
import { collectFormats } from "../lib/formats";
import type { BuiltinConnector, SearchOpts } from "./types";

function mapWork(work: Record<string, unknown>): NoticePartial {
  const authorships = Array.isArray(work.authorships) ? work.authorships : [];
  const authors = authorships
    .map((a) => {
      const author = (a as { author?: { display_name?: string } }).author;
      return author?.display_name;
    })
    .filter(Boolean) as string[];

  const ids = (work.ids ?? {}) as Record<string, string>;
  const doi = ids.doi?.replace(/^https?:\/\/doi\.org\//i, "") ?? undefined;
  const year =
    typeof work.publication_year === "number" ? work.publication_year : undefined;

  const openAccess = work.open_access as { oa_url?: string } | undefined;
  const primary = work.primary_location as
    | { pdf_url?: string; landing_page_url?: string }
    | undefined;
  const pdfUrl = primary?.pdf_url || openAccess?.oa_url;
  const urls = [];
  if (typeof work.id === "string") {
    urls.push({ label: "OpenAlex", href: String(work.id), kind: "landing" });
  }
  if (pdfUrl) {
    urls.push({
      label: /pdf/i.test(pdfUrl) ? "PDF" : "OA",
      href: pdfUrl,
      kind: /pdf/i.test(pdfUrl) ? "pdf" : "other",
    });
  }

  return {
    title: String(work.display_name ?? work.title ?? "Sans titre"),
    authors,
    year,
    doi,
    abstractText: undefined,
    language: work.language ? String(work.language) : undefined,
    docType: work.type ? String(work.type) : undefined,
    formats: collectFormats([primary?.pdf_url, openAccess?.oa_url]),
    urls,
    sources: ["openalex"],
  };
}

export const openalexConnector: BuiltinConnector = {
  id: "openalex",
  async search(opts: SearchOpts, profile: SourceProfile) {
    const started = performance.now();
    const template =
      profile.request?.urlTemplate ??
      "https://api.openalex.org/works?search={query}&per_page={limit}";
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
        sourceId: "openalex",
        notices: [],
        error: res.error ?? `HTTP ${res.status}`,
        transportUsed: res.transportUsed,
        durationMs: performance.now() - started,
      };
    }

    const data = JSON.parse(res.bodyText) as { results?: Record<string, unknown>[] };
    const notices = (data.results ?? []).map(mapWork);
    return {
      sourceId: "openalex",
      notices,
      transportUsed: res.transportUsed,
      durationMs: performance.now() - started,
    };
  },
};
