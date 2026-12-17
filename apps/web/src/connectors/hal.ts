import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import { fillUrlTemplate, transportFetch } from "../lib/transport";
import type { BuiltinConnector, SearchOpts } from "./types";

function asArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string") return [v];
  return [];
}

function mapDoc(doc: Record<string, unknown>): NoticePartial {
  const title = asArray(doc.title_s)[0] ?? "Sans titre";
  const authors = asArray(doc.authFullName_s);
  const year = typeof doc.producedDateY_i === "number" ? doc.producedDateY_i : undefined;
  const doi = asArray(doc.doiId_s)[0];
  const halId = asArray(doc.halId_s)[0];
  const abstractText = asArray(doc.abstract_s)[0];
  const uri = asArray(doc.uri_s)[0];
  const fileMain = asArray(doc.fileMain_s)[0];
  const urls = [];
  if (uri) urls.push({ label: "HAL", href: uri, kind: "landing" });
  if (fileMain) urls.push({ label: "PDF", href: fileMain, kind: "pdf" });

  return {
    title,
    authors,
    year,
    doi,
    halId,
    abstractText,
    language: asArray(doc.language_s)[0],
    docType: asArray(doc.docType_s)[0],
    formats: fileMain ? ["pdf"] : [],
    urls,
    sources: ["hal"],
  };
}

export const halConnector: BuiltinConnector = {
  id: "hal",
  async search(opts: SearchOpts, profile: SourceProfile) {
    const started = performance.now();
    const template =
      profile.request?.urlTemplate ??
      "https://api.archives-ouvertes.fr/search/?q={query}&wt=json&rows={limit}&fl=title_s,authFullName_s,producedDateY_i,doiId_s,halId_s,abstract_s,uri_s,language_s,docType_s,fileMain_s";
    const url = fillUrlTemplate(template, {
      query: opts.query,
      limit: opts.limit,
      page: 1,
    });

    const res = await transportFetch(url, {
      mode: profile.transport ?? "relay",
      timeoutMs: profile.request?.timeoutMs ?? 10000,
      accept: "application/json",
    });

    if (!res.ok) {
      return {
        sourceId: "hal",
        notices: [],
        error: res.error ?? `HTTP ${res.status}`,
        transportUsed: res.transportUsed,
        durationMs: performance.now() - started,
      };
    }

    const data = JSON.parse(res.bodyText) as {
      response?: { docs?: Record<string, unknown>[] };
    };
    const notices = (data.response?.docs ?? []).map(mapDoc);
    return {
      sourceId: "hal",
      notices,
      transportUsed: res.transportUsed,
      durationMs: performance.now() - started,
    };
  },
};
