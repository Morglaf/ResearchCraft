import type { SourceProfile } from "@researchcraft/source-schema";
import { saveSource } from "./db";
import {
  fetchGreasyForkMeta,
  isNewerVersion,
  loadGreasyForkPack,
  parseUserscriptHeader,
  resolveGreasyForkRef,
  stampRemoteProfile,
  type GreasyForkRef,
} from "./greasyfork";

export type RemoteSyncResult = {
  sources: SourceProfile[];
  updatedIds: string[];
  addedIds: string[];
  missingIds: string[];
};

function indexById(sources: SourceProfile[]): Map<string, SourceProfile> {
  return new Map(sources.map((source) => [source.id, source]));
}

export async function importRemotePack(
  input: string,
  existing: SourceProfile[],
): Promise<RemoteSyncResult> {
  const { ref, pack } = await loadGreasyForkPack(input);
  return mergeRemotePack(ref, pack.version, pack.profiles, existing);
}

export async function mergeInstalledPack(
  version: string,
  remoteProfiles: SourceProfile[],
  existing: SourceProfile[],
): Promise<RemoteSyncResult> {
  const byId = indexById(existing);
  const updatedIds: string[] = [];
  const addedIds: string[] = [];
  const next = [...existing];

  for (const remote of remoteProfiles) {
    const previous = byId.get(remote.id);
    if (previous && !isNewerVersion(version, previous.remoteVersion)) {
      continue;
    }
    const stamped: SourceProfile = {
      ...remote,
      enabled: previous?.enabled ?? remote.enabled,
      remoteUrl: previous?.remoteUrl,
      remoteId: previous?.remoteId,
      remoteVersion: version || previous?.remoteVersion,
      remoteMissing: false,
    };
    await saveSource(stamped);
    const idx = next.findIndex((source) => source.id === stamped.id);
    if (idx >= 0) {
      next[idx] = stamped;
      updatedIds.push(stamped.id);
    } else {
      next.push(stamped);
      addedIds.push(stamped.id);
    }
  }

  return { sources: next, updatedIds, addedIds, missingIds: [] };
}

export async function mergeRemotePack(
  ref: GreasyForkRef,
  version: string,
  remoteProfiles: SourceProfile[],
  existing: SourceProfile[],
): Promise<RemoteSyncResult> {
  const byId = indexById(existing);
  const remoteIds = new Set(remoteProfiles.map((profile) => profile.id));
  const updatedIds: string[] = [];
  const addedIds: string[] = [];
  const missingIds: string[] = [];
  const next = [...existing];

  for (const remote of remoteProfiles) {
    const previous = byId.get(remote.id);
    const stamped = stampRemoteProfile(remote, ref, version, previous);
    await saveSource(stamped);
    const idx = next.findIndex((source) => source.id === stamped.id);
    if (idx >= 0) {
      next[idx] = stamped;
      updatedIds.push(stamped.id);
    } else {
      next.push(stamped);
      addedIds.push(stamped.id);
    }
  }

  for (const source of existing) {
    if (source.remoteId !== ref.id) continue;
    if (remoteIds.has(source.id)) continue;
    const marked = { ...source, remoteMissing: true };
    await saveSource(marked);
    const idx = next.findIndex((item) => item.id === source.id);
    if (idx >= 0) next[idx] = marked;
    missingIds.push(source.id);
  }

  return { sources: next, updatedIds, addedIds, missingIds };
}

export async function refreshRemoteSources(
  existing: SourceProfile[],
  force = false,
): Promise<RemoteSyncResult> {
  const remoteIds = [
    ...new Set(
      existing
        .map((source) => source.remoteId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  let sources = existing;
  const updatedIds: string[] = [];
  const addedIds: string[] = [];
  const missingIds: string[] = [];

  for (const remoteId of remoteIds) {
    const sample = sources.find((source) => source.remoteId === remoteId);
    const ref = resolveGreasyForkRef(
      sample?.remoteUrl ?? `https://update.greasyfork.org/scripts/${remoteId}.user.js`,
    );
    try {
      const meta = await fetchGreasyForkMeta(ref);
      const remoteVersion = parseUserscriptHeader(meta).version;
      const localVersion = sample?.remoteVersion;
      if (!force && !isNewerVersion(remoteVersion, localVersion)) continue;

      const loaded = await loadGreasyForkPack(ref.userJsUrl);
      const merged = await mergeRemotePack(
        loaded.ref,
        loaded.pack.version,
        loaded.pack.profiles,
        sources,
      );
      sources = merged.sources;
      updatedIds.push(...merged.updatedIds);
      addedIds.push(...merged.addedIds);
      missingIds.push(...merged.missingIds);
    } catch {
      /* keep local copy if the remote pack cannot be refreshed */
    }
  }

  return { sources, updatedIds, addedIds, missingIds };
}

export async function updateRemoteSource(
  source: SourceProfile,
  existing: SourceProfile[],
): Promise<RemoteSyncResult> {
  if (!source.remoteId && !source.remoteUrl) {
    throw new Error("Source sans URL distante");
  }
  const ref = resolveGreasyForkRef(
    source.remoteUrl ??
      `https://update.greasyfork.org/scripts/${source.remoteId}.user.js`,
  );
  const loaded = await loadGreasyForkPack(ref.userJsUrl);
  return mergeRemotePack(
    loaded.ref,
    loaded.pack.version,
    loaded.pack.profiles,
    existing,
  );
}
