import type { Notice } from "@researchcraft/source-schema";
import { canonicalLanguage, languageMatches } from "./language";

export type ResultFilters = {
  yearMin?: number;
  yearMax?: number;
  language: string;
  author: string;
  docType: string;
  format: string;
  source: string;
  sortBy: string;
};

export const EMPTY_FILTERS: ResultFilters = {
  language: "",
  author: "",
  docType: "",
  format: "",
  source: "",
  sortBy: "relevance",
};

export function applyFilters(notices: Notice[], filters: ResultFilters): Notice[] {
  const authorQ = filters.author.trim().toLowerCase();
  let out = notices.filter((n) => {
    if (filters.yearMin != null && (n.year == null || n.year < filters.yearMin)) {
      return false;
    }
    if (filters.yearMax != null && (n.year == null || n.year > filters.yearMax)) {
      return false;
    }
    if (filters.language && !languageMatches(n.language, filters.language)) {
      return false;
    }
    if (authorQ) {
      if (!n.authors.some((a) => a.toLowerCase().includes(authorQ))) return false;
    }
    if (filters.docType) {
      if (!(n.docType ?? "").toLowerCase().includes(filters.docType.toLowerCase())) {
        return false;
      }
    }
    if (filters.format) {
      if (!n.formats.some((f) => f.toLowerCase() === filters.format.toLowerCase())) {
        return false;
      }
    }
    if (filters.source) {
      if (!n.sources.some((s) => s.toLowerCase() === filters.source.toLowerCase())) {
        return false;
      }
    }
    return true;
  });

  switch (filters.sortBy) {
    case "year-desc":
    case "year":
      out = [...out].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
      break;
    case "year-asc":
      out = [...out].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
      break;
    case "title":
      out = [...out].sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      out = [...out].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }
  return out;
}

export function collectFilterOptions(notices: Notice[]) {
  const languages = new Set<string>();
  const docTypes = new Set<string>();
  const formats = new Set<string>();
  const sources = new Set<string>();
  for (const n of notices) {
    if (n.language) languages.add(canonicalLanguage(n.language) || n.language);
    if (n.docType) docTypes.add(n.docType);
    for (const f of n.formats) formats.add(f);
    for (const s of n.sources) sources.add(s);
  }
  return {
    languages: [...languages].sort(),
    docTypes: [...docTypes].sort(),
    formats: [...formats].sort(),
    sources: [...sources].sort(),
  };
}
