import type { FetchResult } from "./transport";

export const BRIDGE_DATASET_KEY = "spfBridge";
export const BRIDGE_CHANNEL = "spf";

type BridgeRequest = {
  channel: typeof BRIDGE_CHANNEL;
  type: "ping" | "fetch";
  id: string;
  url?: string;
  timeoutMs?: number;
  accept?: string;
};

type BridgeResponse = {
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

let pingCache: { at: number; ok: boolean } | null = null;

function datasetReady(): boolean {
  return document.documentElement?.dataset?.[BRIDGE_DATASET_KEY] === "1";
}

function nextId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function waitForMessage(
  id: string,
  timeoutMs: number,
  expectedType: "pong" | "fetch-result",
): Promise<BridgeResponse | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      resolve(null);
    }, timeoutMs);

    function onMessage(event: MessageEvent) {
      if (event.source !== window) return;
      const data = event.data as BridgeResponse | null;
      if (!data || data.channel !== BRIDGE_CHANNEL || data.id !== id) return;
      if (data.type !== expectedType) return;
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

export async function detectUserscriptBridge(
  timeoutMs = 350,
): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (pingCache && Date.now() - pingCache.at < 2000) return pingCache.ok;

  if (!datasetReady()) {
    return false;
  }

  const id = nextId();
  const pending = waitForMessage(id, timeoutMs, "pong");
  postToBridge({ channel: BRIDGE_CHANNEL, type: "ping", id });
  const reply = await pending;
  const ok = Boolean(reply && reply.type === "pong");
  pingCache = { at: Date.now(), ok };
  return ok;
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
