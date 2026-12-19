import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import { fillUrlTemplate, transportFetch } from "../lib/transport";
import type { BuiltinConnector, SearchOpts } from "./types";

function textContent(el: Element | null): string {
  return (el?.textContent ?? "").trim();
}

function mapEntry(entry: Element): NoticePartial {
  const title = textContent(entry.querySelector("title")).replace(/\s+/g, " ");
  const summary = textContent(entry.querySelector("summary")).replace(/\s+/g, " ");
  const published = textContent(entry.querySelector("published"));
  const year = published ? Number(published.slice(0, 4)) : undefined;
  const idUrl = textContent(entry.querySelector("id"));
  const arxivId = idUrl.replace(/^https?:\/\/arxiv\.org\/abs\//i, "");
  const authors = Array.from(entry.querySelectorAll("author > name")).map((n) =>
    textContent(n),
  );
  const links = Array.from(entry.querySelectorAll("link"))
    .map((link) => ({
      label: link.getAttribute("title") || link.getAttribute("rel") || "link",
      href: link.getAttribute("href") ?? "",
      kind: (link.getAttribute("type") ?? "").includes("pdf") ? "pdf" : "landing",
    }))
    .filter((l) => l.href);

  const doiEl = entry.getElementsByTagName("arxiv:doi")[0]
    ?? entry.querySelector("doi");

  return {
    title,
    authors,
    year: Number.isFinite(year) ? year : undefined,
    doi: doiEl ? textContent(doiEl) : undefined,
    arxivId,
    abstractText: summary || undefined,
    language: "en",
    docType: "preprint",
    formats: links.some((l) => l.kind === "pdf") ? ["pdf"] : [],
    urls: links,
    sources: ["arxiv"],
  };
}

export const arxivConnector: BuiltinConnector = {
  id: "arxiv",
  async search(opts: SearchOpts, profile: SourceProfile) {
    const started = performance.now();
    const template =
      profile.request?.urlTemplate ??
      "https://export.arxiv.org/api/query?search_query=all:{query}&start=0&max_results={limit}";
    const url = fillUrlTemplate(template, {
      query: opts.query,
      limit: opts.limit,
      page: 0,
    });

    const res = await transportFetch(url, {
      mode: profile.transport ?? "relay",
      timeoutMs: profile.request?.timeoutMs ?? 10000,
      accept: "application/atom+xml, application/xml, text/xml, */*",
    });

    if (!res.ok) {
      return {
        sourceId: "arxiv",
        notices: [],
        error: res.error ?? `HTTP ${res.status}`,
        transportUsed: res.transportUsed,
        durationMs: performance.now() - started,
      };
    }

    const doc = new DOMParser().parseFromString(res.bodyText, "application/xml");
    const entries = Array.from(doc.querySelectorAll("entry"));
    const notices = entries.map(mapEntry);
    return {
      sourceId: "arxiv",
      notices,
      transportUsed: res.transportUsed,
      durationMs: performance.now() - started,
    };
  },
};
