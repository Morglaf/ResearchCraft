import { useMemo, useState } from "react";
import { Save, Search, X } from "lucide-react";
import {
  SourceProfileSchema,
  type SourceKind,
  type SourceProfile,
  type TransportMode,
} from "@researchcraft/source-schema";
import { runCustomSearch } from "../lib/customSource";

type Props = {
  initial?: SourceProfile | null;
  onSave: (profile: SourceProfile) => void;
  onCancel: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
};

const EMPTY: SourceProfile = {
  schemaVersion: 1,
  id: "",
  name: "",
  enabled: true,
  kind: "rest-json",
  transport: "direct",
  request: {
    method: "GET",
    urlTemplate: "https://example.org/search?q={query}&limit={limit}",
    timeoutMs: 8000,
    maxConcurrent: 1,
  },
  listPath: "$.results",
  extract: {
    title: { path: "title" },
    authors: { path: "authors" },
    year: { path: "year" },
    doi: { path: "doi" },
    url: { path: "url" },
  },
};

export function SourceEditor({ initial, onSave, onCancel, t }: Props) {
  const [draft, setDraft] = useState<SourceProfile>(initial ?? { ...EMPTY, id: `custom-${Date.now()}` });
  const [extractText, setExtractText] = useState(
    JSON.stringify(initial?.extract ?? EMPTY.extract, null, 2),
  );
  const [scriptCode, setScriptCode] = useState(initial?.script?.code ?? "");
  const [testQuery, setTestQuery] = useState("test");
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const kinds: SourceKind[] = ["rest-json", "html-scrape", "opds-xml", "doi-resolver"];
  const transports: TransportMode[] = ["direct", "user-proxy", "native", "userscript"];

  const preview = useMemo(() => draft, [draft]);

  const persist = () => {
    try {
      const extract = extractText.trim() ? JSON.parse(extractText) : undefined;
      const profile: SourceProfile = {
        ...draft,
        extract,
        script: scriptCode.trim()
          ? { language: "js", code: scriptCode, entry: "parse" }
          : undefined,
      };
      const parsed = SourceProfileSchema.parse(profile);
      setError(null);
      onSave(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid profile");
    }
  };

  const runTest = async () => {
    setTestMsg(null);
    try {
      const extract = extractText.trim() ? JSON.parse(extractText) : undefined;
      const profile: SourceProfile = {
        ...draft,
        extract,
        script: scriptCode.trim()
          ? { language: "js", code: scriptCode, entry: "parse" }
          : undefined,
      };
      const result = await runCustomSearch(profile, { query: testQuery, limit: 5 });
      if (result.error) {
        setTestMsg(
          `${t("sources.testFail")}: ${
            result.error === "CORS_OR_NETWORK"
              ? t(draft.remoteUrl ? "errors.corsHintRemote" : "errors.corsHint")
              : result.error === "USER_PROXY_UNAVAILABLE"
                ? t("errors.userProxyUnavailable")
                : result.error === "NATIVE_UNAVAILABLE"
                  ? t("errors.nativeUnavailable")
                  : result.error
          }`,
        );
      } else {
        setTestMsg(t("sources.testOk", { n: result.notices.length }));
      }
    } catch (err) {
      setTestMsg(
        `${t("sources.testFail")}: ${err instanceof Error ? err.message : "error"}`,
      );
    }
  };

  return (
    <div className="source-editor">
      <label>
        ID
        <input
          value={draft.id}
          disabled={Boolean(initial)}
          onChange={(e) => setDraft({ ...draft, id: e.target.value })}
        />
      </label>
      <label>
        {t("sources.title")} / name
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <label>
        {t("sources.kind")}
        <select
          value={draft.kind}
          onChange={(e) =>
            setDraft({ ...draft, kind: e.target.value as SourceKind })
          }
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("sources.transport")}
        <select
          value={draft.transport}
          onChange={(e) =>
            setDraft({ ...draft, transport: e.target.value as TransportMode })
          }
        >
          {transports.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("sources.urlTemplate")}
        <input
          value={draft.request?.urlTemplate ?? ""}
          onChange={(e) =>
            setDraft({
              ...draft,
              request: {
                method: "GET",
                timeoutMs: 8000,
                maxConcurrent: 1,
                ...draft.request,
                urlTemplate: e.target.value,
              },
            })
          }
        />
      </label>
      <label>
        {t("sources.proxyUrl")}
        <input
          value={draft.proxyUrl ?? ""}
          placeholder="https://my-proxy.example/?url={url}"
          onChange={(e) => setDraft({ ...draft, proxyUrl: e.target.value || undefined })}
        />
      </label>
      <label>
        {t("sources.listPath")}
        <input
          value={draft.listPath ?? ""}
          onChange={(e) => setDraft({ ...draft, listPath: e.target.value || undefined })}
        />
      </label>
      <label>
        {t("sources.extractJson")}
        <textarea
          rows={8}
          value={extractText}
          onChange={(e) => setExtractText(e.target.value)}
          spellCheck={false}
        />
      </label>
      <label>
        {t("sources.script")}
        <textarea
          rows={8}
          value={scriptCode}
          onChange={(e) => setScriptCode(e.target.value)}
          placeholder={'function parse(ctx, helpers) {\n  return { notices: [] };\n}'}
          spellCheck={false}
        />
      </label>
      <p className="hint">{t("sources.scriptWarning")}</p>

      <div className="test-row">
        <input
          value={testQuery}
          onChange={(e) => setTestQuery(e.target.value)}
          placeholder={t("sources.testQuery")}
        />
        <button type="button" onClick={() => void runTest()}>
          <Search size={15} strokeWidth={1.75} />
          {t("sources.test")}
        </button>
      </div>
      {testMsg && <p className="banner">{testMsg}</p>}
      {error && <p className="banner error">{error}</p>}

      <div className="editor-actions">
        <button type="button" className="primary" onClick={persist}>
          <Save size={15} strokeWidth={1.75} />
          {t("sources.save")}
        </button>
        <button type="button" onClick={onCancel}>
          <X size={15} strokeWidth={1.75} />
          {t("sources.cancel")}
        </button>
      </div>

      <details>
        <summary>JSON</summary>
        <pre>{JSON.stringify(preview, null, 2)}</pre>
      </details>
    </div>
  );
}
