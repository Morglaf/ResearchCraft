import { z } from "zod";

export const NoticeUrlSchema = z.object({
  label: z.string(),
  href: z.string(),
  kind: z.enum(["landing", "pdf", "other"]).or(z.string()),
});

export const NoticeSchema = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()).default([]),
  year: z.number().optional(),
  doi: z.string().optional(),
  isbn: z.string().optional(),
  md5: z.string().optional(),
  arxivId: z.string().optional(),
  halId: z.string().optional(),
  abstractText: z.string().optional(),
  language: z.string().optional(),
  docType: z.string().optional(),
  formats: z.array(z.string()).default([]),
  urls: z.array(NoticeUrlSchema).default([]),
  sources: z.array(z.string()).default([]),
  score: z.number().optional(),
});

export type Notice = z.infer<typeof NoticeSchema>;
export type NoticeUrl = z.infer<typeof NoticeUrlSchema>;
export type NoticePartial = Partial<Notice> & { title?: string; sources?: string[] };

export const SourceKindSchema = z.enum([
  "builtin",
  "rest-json",
  "html-scrape",
  "opds-xml",
  "doi-resolver",
]);

export const TransportSchema = z.enum([
  "direct",
  "relay",
  "user-proxy",
  "native",
  "userscript",
]);

export const ExtractFieldSchema = z.object({
  path: z.string().optional(),
  css: z.string().optional(),
  regex: z.string().optional(),
  attr: z.string().optional(),
});

export const SourceScriptSchema = z.object({
  language: z.literal("js"),
  code: z.string().max(50_000),
  entry: z.string().default("parse"),
});

export const PaginationSchema = z.object({
  /** Template variable name, usually "page" */
  param: z.string().default("page"),
  start: z.number().int().default(1),
  /** Max pages to fetch (safety cap) */
  maxPages: z.number().int().positive().default(4),
  /** Stop early if a page returns fewer than this many rows (optional) */
  pageSize: z.number().int().positive().optional(),
});

/** Optional upstream query rewriting — entirely defined by the imported profile JSON. */
export const QueryRewriteSchema = z.object({
  langMap: z.record(z.string()).optional(),
  append: z
    .object({
      language: z.string().optional(),
      format: z.string().optional(),
      author: z.string().optional(),
      yearExact: z.string().optional(),
    })
    .optional(),
});

export const SourceProfileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  id: z.string().min(1),
  name: z.string().min(1),
  enabled: z.boolean().default(true),
  kind: SourceKindSchema,
  baseUrl: z.string().optional(),
  request: z
    .object({
      method: z.enum(["GET", "POST"]).default("GET"),
      urlTemplate: z.string(),
      headers: z.record(z.string()).optional(),
      timeoutMs: z.number().int().positive().default(8000),
      maxConcurrent: z.number().int().positive().default(2),
    })
    .optional(),
  transport: TransportSchema.default("direct"),
  proxyUrl: z.string().optional(),
  extract: z.record(ExtractFieldSchema).optional(),
  listPath: z.string().optional(),
  script: SourceScriptSchema.optional(),
  builtinId: z.string().optional(),
  /** Profile-defined query rewrite (templates in JSON, no site hardcoding in core) */
  queryRewrite: QueryRewriteSchema.optional(),
  pagination: PaginationSchema.optional(),
  /** Canonical GreasyFork .user.js URL this profile was imported from */
  remoteUrl: z.string().optional(),
  remoteId: z.string().optional(),
  remoteVersion: z.string().optional(),
  /** True when the remote pack no longer contains this profile id */
  remoteMissing: z.boolean().optional(),
});

export type SourceProfile = z.infer<typeof SourceProfileSchema>;
export type SourceKind = z.infer<typeof SourceKindSchema>;
export type TransportMode = z.infer<typeof TransportSchema>;

export const RankOptionsSchema = z.object({
  query: z.string().default(""),
  sortBy: z.string().default("relevance"),
  yearMin: z.number().optional(),
  yearMax: z.number().optional(),
  docTypes: z.array(z.string()).default([]),
  formats: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  sources: z.array(z.string()).default([]),
});

export type RankOptions = z.infer<typeof RankOptionsSchema>;

export const BUILTIN_SOURCES: SourceProfile[] = [
  {
    schemaVersion: 1,
    id: "openalex",
    name: "OpenAlex",
    enabled: true,
    kind: "builtin",
    builtinId: "openalex",
    transport: "direct",
    request: {
      method: "GET",
      urlTemplate: "https://api.openalex.org/works?search={query}&per_page={limit}",
      timeoutMs: 8000,
      maxConcurrent: 2,
    },
  },
  {
    schemaVersion: 1,
    id: "crossref",
    name: "Crossref",
    enabled: true,
    kind: "builtin",
    builtinId: "crossref",
    transport: "direct",
    request: {
      method: "GET",
      urlTemplate:
        "https://api.crossref.org/works?query={query}&rows={limit}",
      timeoutMs: 8000,
      maxConcurrent: 2,
    },
  },
  {
    schemaVersion: 1,
    id: "arxiv",
    name: "arXiv",
    enabled: true,
    kind: "builtin",
    builtinId: "arxiv",
    transport: "relay",
    request: {
      method: "GET",
      urlTemplate:
        "https://export.arxiv.org/api/query?search_query=all:{query}&start=0&max_results={limit}",
      timeoutMs: 10000,
      maxConcurrent: 1,
    },
  },
  {
    schemaVersion: 1,
    id: "hal",
    name: "HAL",
    enabled: true,
    kind: "builtin",
    builtinId: "hal",
    transport: "relay",
    request: {
      method: "GET",
      urlTemplate:
        "https://api.archives-ouvertes.fr/search/?q={query}&wt=json&rows={limit}&fl=title_s,authFullName_s,producedDateY_i,doiId_s,halId_s,abstract_s,uri_s,language_s,docType_s,fileMain_s",
      timeoutMs: 10000,
      maxConcurrent: 2,
    },
  },
];
