import de from "./locales/de";
import en from "./locales/en";
import es from "./locales/es";
import fr from "./locales/fr";
import type { LocaleCode, Messages } from "./types";

/** Built-in locales. Register more via `registerLocale`. */
const registry: Record<string, Messages> = {
  fr,
  en,
  de,
  es,
};

export const BUILTIN_LOCALES = ["fr", "en", "de", "es"] as const;

export function registerLocale(code: string, messages: Messages): void {
  registry[code.toLowerCase()] = messages;
}

export function detectBrowserLocale(): LocaleCode {
  const candidates = [
    ...(navigator.languages ?? []),
    navigator.language,
  ].filter(Boolean);

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    const base = lower.split("-")[0] ?? lower;
    if (registry[lower]) return lower;
    if (registry[base]) return base;
  }
  return "en";
}

export function resolveLocale(pref: string | "auto"): LocaleCode {
  if (pref === "auto") return detectBrowserLocale();
  const lower = pref.toLowerCase();
  const base = lower.split("-")[0] ?? lower;
  if (registry[lower]) return lower;
  if (registry[base]) return base;
  // Unknown locale → English, but keep code so UI can show it was requested
  return registry[lower] ? lower : "en";
}

export function getMessages(locale: LocaleCode): Messages {
  return registry[locale] ?? registry.en ?? en;
}

type Path = string;

function lookup(tree: Messages, path: Path): string | undefined {
  const parts = path.split(".");
  let cur: unknown = tree;
  for (const part of parts) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

export function createTranslator(locale: LocaleCode) {
  const messages = getMessages(locale);
  const fallback = en;

  return function t(path: Path, vars?: Record<string, string | number>): string {
    let text = lookup(messages, path) ?? lookup(fallback, path) ?? path;

    // Plural: "one|other" with {n}
    if (text.includes("|") && vars && "n" in vars) {
      const [one, other] = text.split("|");
      text = Number(vars.n) === 1 ? (one ?? text) : (other ?? one ?? text);
    }

    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  };
}

export type { Messages, LocaleCode };
