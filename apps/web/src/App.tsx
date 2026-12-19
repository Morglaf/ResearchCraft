import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Notice, SourceProfile } from "@researchcraft/source-schema";
import {
  BookOpen,
  CircleHelp,
  Database,
  Download,
  File,
  FileCode,
  FileImage,
  FileText,
  Globe,
  Library,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Sun,
  Tablet,
  Trash2,
  Upload,
} from "lucide-react";
import { FiltersBar } from "./components/FiltersBar";
import { HelpPage } from "./components/HelpPage";
import { SourceEditor } from "./components/SourceEditor";
import {
  createTranslator,
  resolveLocale,
} from "./i18n";
import { exportBibTeX } from "./lib/bibtex";
import {
  addHistory,
  deleteSource,
  ensureBuiltinSources,
  getDb,
  getPreferences,
  listFavorites,
  listHistory,
  saveSource,
  setPreferences,
  toggleFavorite,
  type FavoriteEntry,
  type HistoryEntry,
  type Preferences,
  type ThemeMode,
} from "./lib/db";
import { applyFilters, EMPTY_FILTERS, type ResultFilters } from "./lib/filters";
import { profilesFromPack } from "./lib/greasyfork";
import {
  importRemotePack,
  mergeInstalledPack,
  refreshRemoteSources,
  updateRemoteSource,
} from "./lib/remoteSources";
import { searchAll, type SearchProgress } from "./lib/search";
import {
  BRIDGE_CHANNEL,
  readUserscriptBridge,
  type BridgePack,
} from "./lib/userscriptBridge";
import "./App.css";

type Tab = "search" | "library" | "sources" | "help";

const GITHUB_URL = "https://github.com/Morglaf/ResearchCraft";
const LOGO_SRC = `${import.meta.env.BASE_URL}logo.webp`;
const ICON = { size: 16, strokeWidth: 1.75 } as const;

const LOCALE_FLAGS: { code: string; flag?: string; label: string }[] = [
  { code: "auto", label: "Auto" },
  { code: "fr", flag: "🇫🇷", label: "Français" },
  { code: "en", flag: "🇬🇧", label: "English" },
  { code: "de", flag: "🇩🇪", label: "Deutsch" },
  { code: "es", flag: "🇪🇸", label: "Español" },
];

function BrandName() {
  return (
    <>
      Research<span className="brand-craft">Craft</span>
    </>
  );
}

function resolveTheme(theme: ThemeMode): "light" | "dark" {
  if (theme === "light" || theme === "dark") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = resolveTheme(theme);
}

function MetaSep() {
  return <span className="meta-sep">·</span>;
}

function FormatMark({ format }: { format: string }) {
  const key = format.toLowerCase();
  const Icon =
    key === "pdf"
      ? FileText
      : key === "epub"
        ? BookOpen
        : key === "mobi"
          ? Tablet
          : key === "djvu"
            ? FileImage
            : key === "html"
              ? Globe
              : key === "xml"
                ? FileCode
                : File;
  return (
    <span className="format-tag">
      <Icon size={14} strokeWidth={1.75} />
      {format}
    </span>
  );
}

function GithubMark() {
  return (
    <svg
      className="icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.56A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

let installedPackQueue = Promise.resolve();

function importInstalledPack(
  pack: BridgePack,
  currentSources: SourceProfile[],
  onPrefs: (prefs: Preferences) => void,
): Promise<SourceProfile[]> {
  const run = installedPackQueue.then(async () => {
    if (pack.pack == null) return currentSources;
    try {
      const latestSources = await (await getDb()).getAll("sources");
      const latestPrefs = await getPreferences();
      const installed = profilesFromPack(pack.pack, pack.parseCode);
      const merged = await mergeInstalledPack(
        pack.version ?? "0",
        installed.profiles,
        latestSources.length > 0 ? latestSources : currentSources,
      );
      if (merged.addedIds.length > 0) {
        const active = [...latestPrefs.activeSourceIds];
        for (const id of merged.addedIds) {
          if (!active.includes(id)) active.push(id);
        }
        const nextPrefs = { ...latestPrefs, activeSourceIds: active };
        onPrefs(nextPrefs);
        await setPreferences(nextPrefs);
      }
      return merged.sources;
    } catch {
      return currentSources;
    }
  });
  installedPackQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export default function App() {
  const [tab, setTab] = useState<Tab>("search");
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<SourceProfile[]>([]);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [filters, setFilters] = useState<ResultFilters>(EMPTY_FILTERS);
  const [progress, setProgress] = useState<SearchProgress[]>([]);
  const [loading, setLoading] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [favorites, setFavorites] = useState<FavoriteEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SourceProfile | null | "new">(null);
  const [importUrl, setImportUrl] = useState("");
  const [sourceMsg, setSourceMsg] = useState<string | null>(null);
  const [bridgeReady, setBridgeReady] = useState(false);
  const sourcesRef = useRef(sources);
  const prefsRef = useRef(prefs);
  const pendingPackRef = useRef<BridgePack | null>(null);
  sourcesRef.current = sources;
  prefsRef.current = prefs;

  const locale = resolveLocale(prefs?.locale ?? "auto");
  const t = useMemo(() => createTranslator(locale), [locale]);
  const filtered = useMemo(() => applyFilters(notices, filters), [notices, filters]);

  useEffect(() => {
    void (async () => {
      const [src, p, h, f] = await Promise.all([
        ensureBuiltinSources(),
        getPreferences(),
        listHistory(),
        listFavorites(),
      ]);
      setSources(src);
      setPrefs(p);
      setHistory(h);
      setFavorites(f);
      setFavIds(new Set(f.map((x) => x.id)));
      applyTheme(p.theme);
      document.documentElement.lang = resolveLocale(p.locale);
      const refreshed = await refreshRemoteSources(src);
      let nextSources = refreshed.sources;
      let bridge = await readUserscriptBridge();
      if (!bridge.ready) {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
        bridge = await readUserscriptBridge();
      }
      const pack = bridge.pack?.pack ? bridge.pack : pendingPackRef.current;
      if (pack?.pack) {
        nextSources = await importInstalledPack(pack, nextSources, (nextPrefs) => {
          prefsRef.current = nextPrefs;
          setPrefs(nextPrefs);
        });
      }
      setSources(nextSources);
      setBridgeReady(bridge.ready || Boolean(pack?.pack));
    })();
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window && event.origin !== window.location.origin) return;
      const data = event.data as
        | (BridgePack & { channel?: string; type?: string })
        | null;
      if (!data || data.channel !== BRIDGE_CHANNEL) return;
      if (data.type !== "hello" && data.type !== "pong") return;
      setBridgeReady(true);
      if (data.pack == null) return;
      const pack: BridgePack = {
        version: data.version,
        pack: data.pack,
        parseCode: data.parseCode,
      };
      const currentPrefs = prefsRef.current;
      if (!currentPrefs) {
        pendingPackRef.current = pack;
        return;
      }
      void importInstalledPack(
        pack,
        sourcesRef.current,
        (nextPrefs) => {
          prefsRef.current = nextPrefs;
          setPrefs(nextPrefs);
        },
      ).then((nextSources) => {
        sourcesRef.current = nextSources;
        setSources(nextSources);
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!prefs) return;
    applyTheme(prefs.theme);
    document.documentElement.lang = resolveLocale(prefs.locale);
    if (prefs.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [prefs?.theme, prefs?.locale]);

  const activeSources = useMemo(() => {
    if (!prefs) return [];
    return sources.filter((s) => prefs.activeSourceIds.includes(s.id) && s.enabled);
  }, [sources, prefs]);

  const customSources = useMemo(
    () => sources.filter((s) => s.kind !== "builtin"),
    [sources],
  );

  const updatePrefs = async (patch: Partial<Preferences>) => {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    await setPreferences(next);
  };

  const runSearch = useCallback(
    async (q: string) => {
      const trimmed = q.trim();
      if (!trimmed || !prefs) return;
      setLoading(true);
      setError(null);
      setNotices([]);
      setProgress([]);
      try {
        const outcome = await searchAll(
          trimmed,
          activeSources,
          {
            // Allow multi-page custom sources to fetch beyond one HTML page
            limit: Math.max(prefs.limit, 100),
            mailto: prefs.mailto,
            rank: { sortBy: filters.sortBy || prefs.sortBy },
            upstreamFilters: {
              language: filters.language || undefined,
              author: filters.author || undefined,
              format: filters.format || undefined,
              yearMin: filters.yearMin,
              yearMax: filters.yearMax,
            },
          },
          (partial) => {
            setNotices(partial.notices);
            setProgress(partial.progress);
          },
        );
        setNotices(outcome.notices);
        setProgress(outcome.progress);
        await addHistory({
          query: trimmed,
          sourceIds: activeSources.map((s) => s.id),
          timestamp: Date.now(),
          resultCount: outcome.notices.length,
        });
        setHistory(await listHistory());
      } catch (err) {
        setError(err instanceof Error ? err.message : t("errors.searchFailed"));
      } finally {
        setLoading(false);
      }
    },
    [activeSources, prefs, filters, t],
  );

  const onToggleSource = async (id: string) => {
    if (!prefs) return;
    const next = prefs.activeSourceIds.includes(id)
      ? prefs.activeSourceIds.filter((x) => x !== id)
      : [...prefs.activeSourceIds, id];
    await updatePrefs({ activeSourceIds: next });
  };

  const onToggleFav = async (notice: Notice) => {
    const nowFav = await toggleFavorite(notice);
    setFavIds((prev) => {
      const copy = new Set(prev);
      if (nowFav) copy.add(notice.id);
      else copy.delete(notice.id);
      return copy;
    });
    setFavorites(await listFavorites());
  };

  const downloadBib = (items: Notice[]) => {
    const blob = new Blob([exportBibTeX(items)], { type: "application/x-bibtex" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "researchcraft.bib";
    a.click();
    URL.revokeObjectURL(url);
  };

  const refreshSources = async () => {
    const { getDb } = await import("./lib/db");
    setSources(await (await getDb()).getAll("sources"));
  };

  const onSaveSource = async (profile: SourceProfile) => {
    await saveSource(profile);
    await refreshSources();
    if (prefs && !prefs.activeSourceIds.includes(profile.id)) {
      await updatePrefs({ activeSourceIds: [...prefs.activeSourceIds, profile.id] });
    }
    setEditing(null);
  };

  const onDeleteCustom = async (id: string) => {
    await deleteSource(id);
    setSources((prev) => prev.filter((s) => s.id !== id));
    if (prefs) {
      await updatePrefs({
        activeSourceIds: prefs.activeSourceIds.filter((x) => x !== id),
      });
    }
  };

  const exportCustoms = () => {
    const blob = new Blob([JSON.stringify(customSources, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "researchcraft-sources.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importCustoms = async (file: File) => {
    const text = await file.text();
    const data = JSON.parse(text) as SourceProfile[] | SourceProfile;
    const list = Array.isArray(data) ? data : [data];
    for (const item of list) {
      if (item.kind === "builtin") continue;
      await saveSource(item);
    }
    await refreshSources();
  };

  const activateIds = async (ids: string[]) => {
    if (!prefs || ids.length === 0) return;
    const next = [...prefs.activeSourceIds];
    for (const id of ids) {
      if (!next.includes(id)) next.push(id);
    }
    await updatePrefs({ activeSourceIds: next });
  };

  const importFromUrl = async () => {
    setSourceMsg(null);
    try {
      const result = await importRemotePack(importUrl, sources);
      setSources(result.sources);
      await activateIds([...result.addedIds, ...result.updatedIds]);
      setImportUrl("");
      setSourceMsg(
        String(result.addedIds.length + result.updatedIds.length),
      );
    } catch (err) {
      setSourceMsg(
        `${t("errors.remoteImportFailed")}: ${
          err instanceof Error ? err.message : "error"
        }`,
      );
    }
  };

  const updateOneRemote = async (source: SourceProfile) => {
    setSourceMsg(null);
    try {
      const result = await updateRemoteSource(source, sources);
      setSources(result.sources);
      await activateIds(result.addedIds);
    } catch (err) {
      setSourceMsg(
        `${t("errors.remoteImportFailed")}: ${
          err instanceof Error ? err.message : "error"
        }`,
      );
    }
  };

  if (!prefs) return null;

  const themeResolved = resolveTheme(prefs.theme);
  const isHomeLanding =
    tab === "search" &&
    !loading &&
    notices.length === 0 &&
    progress.length === 0 &&
    !error;

  const openTab = (id: Tab) => {
    setTab(id);
    if (id === "sources") {
      void readUserscriptBridge().then((bridge) => {
        setBridgeReady(bridge.ready);
        const currentPrefs = prefsRef.current;
        if (bridge.pack?.pack && currentPrefs) {
          void importInstalledPack(
            bridge.pack,
            sourcesRef.current,
            (nextPrefs) => {
              prefsRef.current = nextPrefs;
              setPrefs(nextPrefs);
            },
          ).then((nextSources) => {
            sourcesRef.current = nextSources;
            setSources(nextSources);
          });
        }
      });
    }
  };

  return (
    <div className={`app ${isHomeLanding ? "home" : ""}`}>
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <img className="logo" src={LOGO_SRC} alt={t("app.logoAlt")} width={32} height={32} />
            <p className="brand-name">
              <BrandName />
            </p>
          </div>
          <nav className="tabs">
            {(
              [
                ["search", t("tabs.results"), Search],
                ["library", t("tabs.library"), Library],
                ["sources", t("tabs.sources"), Database],
                ["help", t("tabs.help"), CircleHelp],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={tab === id ? "active" : ""}
                aria-label={label}
                onClick={() => openTab(id)}
              >
                <Icon {...ICON} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="top-controls">
            <div className="flag-group" role="group" aria-label={t("lang.label")}>
              {LOCALE_FLAGS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className={`flag-btn ${prefs.locale === item.code ? "on" : ""}`}
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={prefs.locale === item.code}
                  onClick={() => void updatePrefs({ locale: item.code })}
                >
                  {item.flag ? <span aria-hidden>{item.flag}</span> : <span>Auto</span>}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="theme-toggle"
              title={t("theme.label")}
              aria-label={t("theme.label")}
              onClick={() =>
                void updatePrefs({
                  theme: themeResolved === "dark" ? "light" : "dark",
                })
              }
            >
              {themeResolved === "dark" ? <Moon {...ICON} /> : <Sun {...ICON} />}
            </button>
          </div>
        </div>
      </header>

      {tab === "search" && (
        <section className={`search-stage ${isHomeLanding ? "home" : "compact"}`}>
          <div className="search-stage-inner">
            {isHomeLanding && <p className="brand-lede">{t("app.tagline")}</p>}
            <form
              className="search-form"
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch(query);
              }}
            >
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("search.placeholder")}
                aria-label={t("search.placeholder")}
              />
              <button type="submit" disabled={loading || !query.trim()}>
                <Search {...ICON} />
                {loading ? t("search.searching") : t("search.button")}
              </button>
            </form>

            <div className="source-chips" role="group">
              {sources.map((s) => {
                const on = prefs.activeSourceIds.includes(s.id) && s.enabled;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`chip ${on ? "on" : ""}`}
                    onClick={() => void onToggleSource(s.id)}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>

            <FiltersBar
              notices={notices}
              filters={filters}
              onChange={setFilters}
              t={t}
              showUpstream
              defaultOpen={false}
            />
          </div>
        </section>
      )}

      {!isHomeLanding && (
      <main className="main">
        {tab === "search" && (
          <section className="results">
            {error && <p className="banner error">{error}</p>}
            {progress.length > 0 && (
              <ul className="progress">
                {progress.map((p) => (
                  <li key={p.sourceId} data-status={p.status}>
                    <strong>{p.sourceId}</strong>
                    {p.status === "pending" && " …"}
                    {p.status === "ok" &&
                      ` · ${p.count ?? 0} · ${Math.round(p.durationMs ?? 0)} ms`}
                    {p.status === "error" &&
                      ` · ${
                        p.error === "CORS_OR_NETWORK"
                          ? t(
                              sources.find((s) => s.id === p.sourceId)?.remoteUrl
                                ? "errors.corsHintRemote"
                                : "errors.corsHint",
                            )
                          : p.error === "USER_PROXY_UNAVAILABLE"
                            ? t("errors.userProxyUnavailable")
                            : p.error === "NATIVE_UNAVAILABLE"
                              ? t("errors.nativeUnavailable")
                              : p.error
                      }`}
                    {p.transportUsed && ` · ${p.transportUsed}`}
                  </li>
                ))}
              </ul>
            )}

            {notices.length === 0 && !loading && (
              <p className="empty">{t("search.empty")}</p>
            )}

            {filtered.length > 0 && (
              <div className="toolbar">
                <span>{t("search.resultCount", { n: filtered.length })}</span>
                <button type="button" onClick={() => downloadBib(filtered)}>
                  <Download {...ICON} />
                  {t("search.exportBibtex")}
                </button>
              </div>
            )}

            <ul className="notice-list">
              {filtered.map((n) => (
                <li key={n.id} className="notice">
                  <div className="notice-top">
                    <div className="notice-heading">
                      <h2>{n.title}</h2>
                      <div className="badges">
                        {n.sources.map((s) => (
                          <span key={s} className="badge">
                            {s}
                          </span>
                        ))}
                        {n.sources.length > 1 && (
                          <span className="badge fused">{t("search.fused")}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`fav ${favIds.has(n.id) ? "on" : ""}`}
                      onClick={() => void onToggleFav(n)}
                      aria-label={t("search.favorite")}
                    >
                      <Star
                        {...ICON}
                        fill={favIds.has(n.id) ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                  <p className="meta">
                    <span>
                      {n.authors.slice(0, 4).join(", ")}
                      {n.authors.length > 4 ? "…" : ""}
                    </span>
                    {n.year ? (
                      <>
                        <MetaSep />
                        <span>{n.year}</span>
                      </>
                    ) : null}
                    {n.language ? (
                      <>
                        <MetaSep />
                        <span>{n.language}</span>
                      </>
                    ) : null}
                    {n.formats.length > 0 && (
                      <>
                        <MetaSep />
                        {n.formats.map((format) => (
                          <FormatMark key={format} format={format} />
                        ))}
                      </>
                    )}
                    {n.doi ? (
                      <>
                        <MetaSep />
                        <span>DOI {n.doi}</span>
                      </>
                    ) : null}
                  </p>
                  {n.abstractText && (
                    <p className="abstract">
                      {n.abstractText.slice(0, 280)}
                      {n.abstractText.length > 280 ? "…" : ""}
                    </p>
                  )}
                  <div className="links">
                    {n.urls.slice(0, 4).map((u) => (
                      <a key={u.href} href={u.href} target="_blank" rel="noreferrer">
                        {u.label}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === "library" && (
          <section className="library">
            <h2>{t("library.favorites")}</h2>
            {favorites.length === 0 && (
              <p className="empty">{t("library.noFavorites")}</p>
            )}
            <ul className="notice-list">
              {favorites.map((f) => (
                <li key={f.id} className="notice">
                  <h3>{f.notice.title}</h3>
                  <p className="meta">{f.notice.authors.join(", ")}</p>
                  <button type="button" onClick={() => downloadBib([f.notice])}>
                    <Download {...ICON} />
                    BibTeX
                  </button>
                </li>
              ))}
            </ul>
            <h2>{t("library.history")}</h2>
            {history.length === 0 && <p className="empty">{t("library.noHistory")}</p>}
            <ul className="history">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(h.query);
                      setTab("search");
                      void runSearch(h.query);
                    }}
                  >
                    {h.query}
                  </button>
                  <span>
                    {new Date(h.timestamp).toLocaleString(locale)} · {h.resultCount}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === "sources" && (
          <section className="sources-panel">
            <p className="lede-sm">{t("sources.lede")}</p>
            <p className="lede-sm">
              {bridgeReady ? t("sources.bridgeOn") : t("sources.bridgeOff")}
            </p>

            <div className="toolbar">
              <h2>{t("sources.custom")}</h2>
              <div className="toolbar-actions">
                <button type="button" onClick={() => setEditing("new")}>
                  <Plus {...ICON} />
                  {t("sources.add")}
                </button>
                <button type="button" onClick={exportCustoms}>
                  <Download {...ICON} />
                  {t("sources.export")}
                </button>
                <label className="file-btn">
                  <Upload {...ICON} />
                  {t("sources.import")}
                  <input
                    type="file"
                    accept="application/json,.json"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void importCustoms(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>

            <form
              className="import-url-row"
              onSubmit={(e) => {
                e.preventDefault();
                void importFromUrl();
              }}
            >
              <input
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder={t("sources.importUrlPlaceholder")}
                aria-label={t("sources.importUrl")}
              />
              <button type="submit" disabled={!importUrl.trim()}>
                {t("sources.importUrlAction")}
              </button>
            </form>
            {sourceMsg && <p className="banner">{sourceMsg}</p>}

            {editing && (
              <SourceEditor
                initial={editing === "new" ? null : editing}
                onSave={(p) => void onSaveSource(p)}
                onCancel={() => setEditing(null)}
                t={t}
              />
            )}

            {customSources.length === 0 && !editing && (
              <p className="empty">{t("sources.noCustom")}</p>
            )}
            <ul className="source-list">
              {customSources.map((s) => (
                <li key={s.id}>
                  <strong>{s.name}</strong>
                  <span>
                    {s.kind} · {s.transport} ·{" "}
                    {s.enabled ? t("sources.enabled") : t("sources.disabled")}
                    {s.remoteVersion
                      ? ` · ${t("sources.remoteVersion", { v: s.remoteVersion })}`
                      : ""}
                    {s.remoteMissing ? ` · ${t("sources.remoteMissing")}` : ""}
                  </span>
                  <code>{s.request?.urlTemplate}</code>
                  {s.remoteUrl && <code>{s.remoteUrl}</code>}
                  <div className="row-actions">
                    <button type="button" onClick={() => setEditing(s)}>
                      <Pencil {...ICON} />
                      {t("sources.edit")}
                    </button>
                    {s.remoteUrl && (
                      <button type="button" onClick={() => void updateOneRemote(s)}>
                        <RefreshCw {...ICON} />
                        {t("sources.update")}
                      </button>
                    )}
                    {s.remoteUrl && (
                      <a
                        className="file-btn"
                        href={s.remoteUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("sources.installScript")}
                      </a>
                    )}
                    <button type="button" onClick={() => void onDeleteCustom(s.id)}>
                      <Trash2 {...ICON} />
                      {t("sources.remove")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <h2>{t("sources.builtins")}</h2>
            <ul className="source-list">
              {sources
                .filter((s) => s.kind === "builtin")
                .map((s) => (
                  <li key={s.id}>
                    <strong>{s.name}</strong>
                    <span>
                      {s.kind} · {s.transport}
                    </span>
                    <code>{s.request?.urlTemplate}</code>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {tab === "help" && <HelpPage t={t} />}
      </main>
      )}

      <footer className="footer">
        <div className="footer-inner">
          <span className="footer-brand">
            <BrandName />
          </span>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            <GithubMark />
            {t("footer.github")}
          </a>
        </div>
      </footer>
    </div>
  );
}
