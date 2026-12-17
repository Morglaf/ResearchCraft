/**
 * Generic upstream query rewriting driven by the imported source profile.
 * No site-specific logic here — templates live in the JSON profile.
 */

export type UpstreamQueryFilters = {
  language?: string;
  author?: string;
  format?: string;
  yearMin?: number;
  yearMax?: number;
};

export type QueryRewriteConfig = {
  /** Map UI language labels/codes → value inserted in templates (e.g. fre) */
  langMap?: Record<string, string>;
  /**
   * Append fragments when filters are set.
   * Placeholders: {value} {lang} {format} {author} {yearMin} {yearMax}
   */
  append?: {
    language?: string;
    format?: string;
    author?: string;
    yearExact?: string;
  };
};

function mapLang(raw: string, langMap?: Record<string, string>): string {
  const key = raw.trim().toLowerCase();
  if (!key) return "";
  if (langMap?.[key]) return langMap[key]!;
  if (/^[a-z]{2,3}$/.test(key) && langMap?.[key]) return langMap[key]!;
  return langMap?.[key] ?? key;
}

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

function stripField(query: string, field: string): string {
  const re = new RegExp(`\\b${field}:\\S+`, "gi");
  return query.replace(re, " ").replace(/\s+/g, " ").trim();
}

/** Apply optional profile-defined rewrite to the free-text query. */
export function applyQueryRewrite(
  rawQuery: string,
  filters: UpstreamQueryFilters = {},
  rewrite?: QueryRewriteConfig,
): string {
  if (!rewrite?.append) return rawQuery.trim();

  let q = rawQuery.trim();
  const extras: string[] = [];
  const append = rewrite.append;

  if (filters.language && append.language) {
    const lang = mapLang(filters.language, rewrite.langMap);
    if (lang) {
      const field = append.language.match(/^(\w+):/)?.[1];
      if (field) q = stripField(q, field);
      extras.push(
        fill(append.language, {
          value: lang,
          lang,
          format: "",
          author: "",
          yearMin: "",
          yearMax: "",
        }),
      );
    }
  }

  if (filters.format && append.format) {
    const format = filters.format.replace(/^\./, "").toLowerCase();
    const field = append.format.match(/^(\w+):/)?.[1];
    if (field) q = stripField(q, field);
    extras.push(
      fill(append.format, {
        value: format,
        lang: "",
        format,
        author: "",
        yearMin: "",
        yearMax: "",
      }),
    );
  }

  if (filters.author?.trim() && append.author) {
    const author = filters.author.trim();
    if (!q.toLowerCase().includes(author.toLowerCase())) {
      const quoted = author.includes(" ") ? `"${author}"` : author;
      extras.push(
        fill(append.author, {
          value: quoted,
          author: quoted,
          lang: "",
          format: "",
          yearMin: "",
          yearMax: "",
        }),
      );
    }
  }

  if (
    filters.yearMin != null &&
    filters.yearMax != null &&
    filters.yearMin === filters.yearMax &&
    append.yearExact
  ) {
    const field = append.yearExact.match(/^(\w+):/)?.[1];
    if (field) q = stripField(q, field);
    extras.push(
      fill(append.yearExact, {
        value: String(filters.yearMin),
        yearMin: String(filters.yearMin),
        yearMax: String(filters.yearMax),
        lang: "",
        format: "",
        author: "",
      }),
    );
  }

  return [q, ...extras].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}
