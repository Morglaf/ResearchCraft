import type { SourceProfile } from "@researchcraft/source-schema";
import { arxivConnector } from "./arxiv";
import { crossrefConnector } from "./crossref";
import { halConnector } from "./hal";
import { openalexConnector } from "./openalex";
import type { BuiltinConnector, ConnectorResult, SearchOpts } from "./types";

const builtins: Record<string, BuiltinConnector> = {
  openalex: openalexConnector,
  crossref: crossrefConnector,
  arxiv: arxivConnector,
  hal: halConnector,
};

export async function runBuiltinSearch(
  profile: SourceProfile,
  opts: SearchOpts,
): Promise<ConnectorResult> {
  const id = profile.builtinId ?? profile.id;
  const connector = builtins[id];
  if (!connector) {
    return {
      sourceId: profile.id,
      notices: [],
      error: `Connecteur inconnu: ${id}`,
      durationMs: 0,
    };
  }
  return connector.search(opts, profile);
}

export { builtins };
