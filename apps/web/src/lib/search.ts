import type { Notice, RankOptions, SourceProfile } from "@researchcraft/source-schema";
import { runBuiltinSearch } from "../connectors";
import type { ConnectorResult } from "../connectors/types";
import { runCustomSearch } from "./customSource";
import {
  ensureWasmReady,
  filterAndRank,
  jsMergeDedupe,
  jsNormalize,
  mergeDedupe,
  normalizeNotices,
} from "./wasm";

export type SearchProgress = {
  sourceId: string;
  status: "pending" | "ok" | "error";
  count?: number;
  error?: string;
  transportUsed?: string;
  durationMs?: number;
};

export type SearchOutcome = {
  notices: Notice[];
  progress: SearchProgress[];
};

export async function searchAll(
  query: string,
  sources: SourceProfile[],
  opts: {
    limit: number;
    mailto?: string;
    rank?: Partial<RankOptions>;
    upstreamFilters?: {
      language?: string;
      author?: string;
      format?: string;
      yearMin?: number;
      yearMax?: number;
    };
  },
  onPartial?: (outcome: SearchOutcome) => void,
): Promise<SearchOutcome> {
  const active = sources.filter((s) => s.enabled);
  const progress: SearchProgress[] = active.map((s) => ({
    sourceId: s.id,
    status: "pending",
  }));

  const wasmOk = await ensureWasmReady();
  const collected: Notice[] = [];

  const publish = async () => {
    let merged = wasmOk ? await mergeDedupe(collected) : jsMergeDedupe(collected);
    const rankOpts: RankOptions = {
      query,
      sortBy: opts.rank?.sortBy ?? "relevance",
      yearMin: opts.rank?.yearMin,
      yearMax: opts.rank?.yearMax,
      docTypes: opts.rank?.docTypes ?? [],
      formats: opts.rank?.formats ?? [],
      languages: opts.rank?.languages ?? [],
      sources: opts.rank?.sources ?? [],
    };
    merged = wasmOk
      ? await filterAndRank(merged, rankOpts)
      : merged.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    onPartial?.({ notices: merged, progress: [...progress] });
    return merged;
  };

  await Promise.all(
    active.map(async (profile, index) => {
      let result: ConnectorResult;
      try {
        result =
          profile.kind === "builtin"
            ? await runBuiltinSearch(profile, {
                query,
                limit: opts.limit,
                mailto: opts.mailto,
              })
            : await runCustomSearch(profile, {
                query,
                limit: opts.limit,
                upstreamFilters: opts.upstreamFilters,
              });
      } catch (err) {
        result = {
          sourceId: profile.id,
          notices: [],
          error: err instanceof Error ? err.message : "erreur",
          durationMs: 0,
        };
      }

      progress[index] = {
        sourceId: profile.id,
        status: result.error ? "error" : "ok",
        count: result.notices.length,
        error: result.error,
        transportUsed: result.transportUsed,
        durationMs: result.durationMs,
      };

      const normalized = wasmOk
        ? await normalizeNotices(result.notices as unknown[])
        : jsNormalize(result.notices as Record<string, unknown>[]);
      collected.push(...normalized);
      await publish();
    }),
  );

  const notices = await publish();
  return { notices, progress };
}
