import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { applyFilters, collectFilterOptions, type ResultFilters } from "../lib/filters";
import type { Notice } from "@researchcraft/source-schema";

type Props = {
  notices: Notice[];
  filters: ResultFilters;
  onChange: (next: ResultFilters) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  /** Show upstream-oriented quick fields (lang/format/author) even with 0 results */
  showUpstream?: boolean;
  defaultOpen?: boolean;
};

const ACTIVE_HINT = (f: ResultFilters) =>
  [f.language, f.format, f.author, f.docType, f.source, f.yearMin, f.yearMax].filter(
    (x) => x !== undefined && x !== "",
  ).length;

export function FiltersBar({
  notices,
  filters,
  onChange,
  t,
  showUpstream = false,
  defaultOpen = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const options = collectFilterOptions(notices);
  const filteredCount = applyFilters(notices, filters).length;
  const active = ACTIVE_HINT(filters);

  const set = <K extends keyof ResultFilters>(key: K, value: ResultFilters[K]) => {
    onChange({ ...filters, [key]: value });
  };

  return (
    <aside className={`filters ${open ? "open" : "collapsed"}`}>
      <button
        type="button"
        className="filters-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>
          {t("filters.heading")}
          {active > 0 ? ` · ${active}` : ""}
          {notices.length > 0 ? ` · ${filteredCount}/${notices.length}` : ""}
        </span>
        <span className="chevron" aria-hidden>
          {open ? <ChevronUp size={16} strokeWidth={1.75} /> : <ChevronDown size={16} strokeWidth={1.75} />}
        </span>
      </button>

      {open && (
        <div className="filters-body">
          <div className="filters-head">
            <button
              type="button"
              className="linkish"
              onClick={() =>
                onChange({
                  language: "",
                  author: "",
                  docType: "",
                  format: "",
                  source: "",
                  sortBy: "relevance",
                  yearMin: undefined,
                  yearMax: undefined,
                })
              }
            >
              {t("filters.clear")}
            </button>
          </div>

          <div className="filters-grid">
            <label>
              {t("filters.language")}
              <select
                value={filters.language}
                onChange={(e) => set("language", e.target.value)}
              >
                <option value="">{t("filters.any")}</option>
                {[
                  ...new Set([
                    ...(showUpstream ? ["fre", "eng", "ger", "spa"] : []),
                    ...options.languages,
                  ]),
                ].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.format")}
              <select
                value={filters.format}
                onChange={(e) => set("format", e.target.value)}
              >
                <option value="">{t("filters.any")}</option>
                {(options.formats.length
                  ? options.formats
                  : ["pdf", "epub", "mobi"]
                ).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.author")}
              <input
                type="text"
                value={filters.author}
                placeholder="…"
                onChange={(e) => set("author", e.target.value)}
              />
            </label>
            <label>
              {t("filters.yearMin")}
              <input
                type="number"
                inputMode="numeric"
                placeholder="1990"
                value={filters.yearMin ?? ""}
                onChange={(e) =>
                  set("yearMin", e.target.value ? Number(e.target.value) : undefined)
                }
              />
            </label>
            <label>
              {t("filters.yearMax")}
              <input
                type="number"
                inputMode="numeric"
                placeholder="2026"
                value={filters.yearMax ?? ""}
                onChange={(e) =>
                  set("yearMax", e.target.value ? Number(e.target.value) : undefined)
                }
              />
            </label>
            {notices.length > 0 && (
              <>
                <label>
                  {t("filters.docType")}
                  <select
                    value={filters.docType}
                    onChange={(e) => set("docType", e.target.value)}
                  >
                    <option value="">{t("filters.any")}</option>
                    {options.docTypes.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("filters.source")}
                  <select
                    value={filters.source}
                    onChange={(e) => set("source", e.target.value)}
                  >
                    <option value="">{t("filters.any")}</option>
                    {options.sources.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("filters.sortBy")}
                  <select
                    value={filters.sortBy}
                    onChange={(e) => set("sortBy", e.target.value)}
                  >
                    <option value="relevance">{t("filters.relevance")}</option>
                    <option value="year-desc">{t("filters.yearDesc")}</option>
                    <option value="year-asc">{t("filters.yearAsc")}</option>
                    <option value="title">{t("filters.sortTitle")}</option>
                  </select>
                </label>
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
