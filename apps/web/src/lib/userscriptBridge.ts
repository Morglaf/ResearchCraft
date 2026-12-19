import type { FetchResult } from "./transport";

export const BRIDGE_DATASET_KEY = "spfBridge";
export const BRIDGE_CHANNEL = "spf";
export const BRIDGE_WINDOW_KEY = "__spfBridge";

export type BridgePack = {
  version?: string;
  pack?: unknown;
  parseCode?: string;
};

type BridgeRequest = {
  channel: typeof BRIDGE_CHANNEL;
  type: "ping" | "fetch";
  id: string;
  url?: string;
  timeoutMs?: number;
  accept?: string;
};

type BridgeResponse = BridgePack & {
  channel?: string;
  type?: string;
  id?: string;
  ok?: boolean;
  status?: number;
  url?: string;
  bodyText?: string;
  contentType?: string;
  error?: string;
};

type WindowBridge = BridgePack & { ready?: boolean };

let pingCache: { at: number; ok: boolean; pack: BridgePack | null } | null =
  null;

function datasetReady(): boolean {
  return document.documentElement?.dataset?.[BRIDGE_DATASET_KEY] === "1";
}

function windowBridge(): WindowBridge | null {
  const value = (window as unknown as Record<string, unknown>)[BRIDGE_WINDOW_KEY];
  if (!value || typeof value !== "object") return null;
  return value as WindowBridge;
}

function nextId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sameOriginMessage(event: MessageEvent): boolean {
  if (event.source === window) return true;
  return event.origin === window.location.origin;
}

function waitForMessage(
  id: string,
  timeoutMs: number,
  expectedType: "pong" | "fetch-result" | "hello",
): Promise<BridgeResponse | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      resolve(null);
    }, timeoutMs);

    function onMessage(event: MessageEvent) {
      if (!sameOriginMessage(event)) return;
      const data = event.data as BridgeResponse | null;
      if (!data || data.channel !== BRIDGE_CHANNEL) return;
      if (data.type !== expectedType) return;
      if (expectedType !== "hello" && data.id !== id) return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(data);
    }

    window.addEventListener("message", onMessage);
  });
}

function postToBridge(message: BridgeRequest) {
  window.postMessage(message, "*");
}

function packFrom(value: BridgePack | WindowBridge | null): BridgePack | null {
  if (!value) return null;
  if (value.pack == null && !value.parseCode && !value.version) return null;
  return {
    version: value.version,
    pack: value.pack,
    parseCode: value.parseCode,
  };
}

export async function readUserscriptBridge(
  timeoutMs = 1200,
): Promise<{ ready: boolean; pack: BridgePack | null }> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ready: false, pack: null };
  }
  if (pingCache?.ok && Date.now() - pingCache.at < 1500) {
    return { ready: true, pack: pingCache.pack };
  }

  const exposed = windowBridge();
  if (exposed?.ready || datasetReady() || exposed?.pack) {
    const id = nextId();
    const pending = waitForMessage(id, timeoutMs, "pong");
    postToBridge({ channel: BRIDGE_CHANNEL, type: "ping", id });
    const reply = await pending;
    const pack = packFrom(reply) ?? packFrom(exposed);
    const ok = Boolean(reply && reply.type === "pong") || Boolean(exposed?.ready);
    pingCache = { at: Date.now(), ok, pack };
    return { ready: ok, pack };
  }

  const helloWait = waitForMessage("", Math.min(timeoutMs, 400), "hello");
  const id = nextId();
  const pongWait = waitForMessage(id, timeoutMs, "pong");
  postToBridge({ channel: BRIDGE_CHANNEL, type: "ping", id });
  const [hello, pong] = await Promise.all([helloWait, pongWait]);
  const reply = pong ?? hello;
  const pack = packFrom(reply) ?? packFrom(windowBridge());
  const ok = Boolean(reply) || Boolean(windowBridge()?.ready) || datasetReady();
  pingCache = { at: Date.now(), ok, pack };
  return { ready: ok, pack };
}

export async function detectUserscriptBridge(
  timeoutMs = 1200,
): Promise<boolean> {
  return (await readUserscriptBridge(timeoutMs)).ready;
}

export async function userscriptFetch(
  targetUrl: string,
  timeoutMs: number,
  accept: string,
): Promise<FetchResult> {
  const available = await detectUserscriptBridge();
  if (!available) {
    return {
      ok: false,
      status: 0,
      url: targetUrl,
      bodyText: "",
      contentType: "",
      transportUsed: "userscript",
      error: "BRIDGE_UNAVAILABLE",
    };
  }

  const id = nextId();
  const pending = waitForMessage(id, timeoutMs + 500, "fetch-result");
  postToBridge({
    channel: BRIDGE_CHANNEL,
    type: "fetch",
    id,
    url: targetUrl,
    timeoutMs,
    accept,
  });
  const reply = await pending;
  if (!reply) {
    return {
      ok: false,
      status: 0,
      url: targetUrl,
      bodyText: "",
      contentType: "",
      transportUsed: "userscript",
      error: "BRIDGE_TIMEOUT",
    };
  }

  const status = reply.status ?? 0;
  const ok = Boolean(reply.ok) && status >= 200 && status < 300;
  return {
    ok,
    status,
    url: targetUrl,
    bodyText: reply.bodyText ?? "",
    contentType: reply.contentType ?? "",
    transportUsed: "userscript",
    error: ok ? undefined : (reply.error ?? (status ? `HTTP ${status}` : "fetch failed")),
  };
}
