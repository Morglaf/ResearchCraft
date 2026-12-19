const LANGUAGE_GROUPS: Record<string, string[]> = {
  fr: ["fr", "fre", "fra", "french", "français", "francais"],
  en: ["en", "eng", "english"],
  de: ["de", "ger", "deu", "german", "deutsch"],
  es: ["es", "spa", "spanish", "español", "espanol"],
  it: ["it", "ita", "italian", "italiano"],
  pt: ["pt", "por", "portuguese", "português", "portugues"],
  ru: ["ru", "rus", "russian"],
  zh: ["zh", "chi", "zho", "chinese"],
  ja: ["ja", "jpn", "japanese"],
  ar: ["ar", "ara", "arabic"],
};

const ALIAS_TO_CANON = new Map<string, string>();
for (const [canon, aliases] of Object.entries(LANGUAGE_GROUPS)) {
  for (const alias of aliases) ALIAS_TO_CANON.set(alias, canon);
}

export function canonicalLanguage(value: string | undefined | null): string {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
  if (!raw) return "";
  return ALIAS_TO_CANON.get(raw) ?? raw;
}

export function languageMatches(
  noticeLanguage: string | undefined,
  filterLanguage: string,
): boolean {
  const wanted = canonicalLanguage(filterLanguage);
  if (!wanted) return true;
  const actual = canonicalLanguage(noticeLanguage);
  if (!actual) return true;
  return actual === wanted || actual.startsWith(wanted) || wanted.startsWith(actual);
}
