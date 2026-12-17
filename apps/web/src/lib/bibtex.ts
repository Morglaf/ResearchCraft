import type { Notice } from "@researchcraft/source-schema";

function escapeBib(s: string): string {
  return s.replace(/[{}\\]/g, "\\$&");
}

function citeKey(n: Notice): string {
  const author = (n.authors[0] ?? "anon").split(/\s+/).pop() ?? "anon";
  const year = n.year ?? "nd";
  const slug = n.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 12);
  return `${author}${year}${slug}`;
}

export function noticeToBibTeX(n: Notice): string {
  const type = n.docType?.toLowerCase().includes("book") ? "book" : "article";
  const lines = [
    `@${type}{${citeKey(n)},`,
    `  title = {${escapeBib(n.title)}},`,
    n.authors.length
      ? `  author = {${escapeBib(n.authors.join(" and "))}},`
      : null,
    n.year ? `  year = {${n.year}},` : null,
    n.doi ? `  doi = {${escapeBib(n.doi)}},` : null,
    n.urls[0] ? `  url = {${escapeBib(n.urls[0].href)}},` : null,
    `  note = {sources: ${n.sources.join(", ")}},`,
    "}",
  ];
  return lines.filter(Boolean).join("\n");
}

export function exportBibTeX(notices: Notice[]): string {
  return notices.map(noticeToBibTeX).join("\n\n");
}
