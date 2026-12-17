import type { NoticePartial, SourceProfile } from "@researchcraft/source-schema";
import type { UpstreamQueryFilters } from "../lib/queryRewrite";

export type ConnectorResult = {
  sourceId: string;
  notices: NoticePartial[];
  error?: string;
  transportUsed?: string;
  durationMs: number;
};

export type SearchOpts = {
  query: string;
  limit: number;
  mailto?: string;
  /** Filters applied upstream when the source supports a query dialect */
  upstreamFilters?: UpstreamQueryFilters;
};

export type BuiltinConnector = {
  id: string;
  search: (opts: SearchOpts, profile: SourceProfile) => Promise<ConnectorResult>;
};
