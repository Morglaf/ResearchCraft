/** Infer document formats from URLs and MIME types already present on a notice. */

export function formatFromHint(value: string | undefined | null): string | undefined {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return undefined;
  if (raw.includes("pdf") || raw.endsWith(".pdf")) return "pdf";
  if (raw.includes("epub") || raw.endsWith(".epub")) return "epub";
  if (raw.includes("mobi") || raw.endsWith(".mobi")) return "mobi";
  if (raw.includes("djvu") || raw.endsWith(".djvu")) return "djvu";
  if (raw.includes("html") || raw.endsWith(".html") || raw.endsWith(".htm")) return "html";
  if (raw.includes("xml") && !raw.includes("atom")) return "xml";
  return undefined;
}

export function collectFormats(
  hints: Array<string | undefined | null>,
): string[] {
  const out: string[] = [];
  for (const hint of hints) {
    const format = formatFromHint(hint);
    if (format && !out.includes(format)) out.push(format);
  }
  return out;
}
