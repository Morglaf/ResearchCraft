import type { TransportMode } from "@researchcraft/source-schema";
import { isTauriRuntime } from "./tauriRuntime";
import { detectUserscriptBridge, userscriptFetch } from "./userscriptBridge";

export type FetchResult = {
  ok: boolean;
  status: number;
  url: string;
  bodyText: string;
  contentType: string;
  transportUsed: TransportMode;
  error?: string;
};

export type TransportOptions = {
  mode: TransportMode;
  proxyUrl?: string;
  timeoutMs?: number;
  accept?: string;
  relayBase?: string;
};

type NativeFetchPayload = {
  ok: boolean;
  status: number;
  url: string;
  bodyText: string;
  contentType: string;
  error?: string | null;
};

function withTimeout(ms: number, signal?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  if (signal) {
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      controller.abort();
    });
  }
  void timer;
  return controller.signal;
}

async function rawFetch(
  url: string,
  timeoutMs: number,
  accept: string,
): Promise<{ status: number; bodyText: string; contentType: string }> {
  const res = await fetch(url, {
    method: "GET",
    signal: withTimeout(timeoutMs),
    headers: { Accept: accept },
  });
  const bodyText = await res.text();
  return {
    status: res.status,
    bodyText,
    contentType: res.headers.get("Content-Type") ?? "",
  };
}

function isCorsFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === "TypeError" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("cors")
  );
}

function isRelativeApiProxy(proxyTemplate: string): boolean {
  return (
    proxyTemplate.startsWith("/api/") ||
    proxyTemplate.startsWith("./api/") ||
    /^api\//.test(proxyTemplate) ||
    /127\.0\.0\.1:8788|localhost:8788/i.test(proxyTemplate)
  );
}

async function tryNativeFetch(
  targetUrl: string,
  timeoutMs: number,
  accept: string,
): Promise<FetchResult> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const r = await invoke<NativeFetchPayload>("proxy_fetch", {
      req: {
        url: targetUrl,
        accept,
        timeoutMs,
      },
    });
    return {
      ok: r.ok,
      status: r.status,
      url: targetUrl,
      bodyText: r.bodyText ?? "",
      contentType: r.contentType ?? "",
      transportUsed: "native",
      error: r.error ?? undefined,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url: targetUrl,
      bodyText: "",
      contentType: "",
      transportUsed: "native",
      error: err instanceof Error ? err.message : "native fetch failed",
    };
  }
}

/**
 * Resolve effective transport: under Tauri, relative user-proxy → native.
 */
export function resolveTransportMode(
  mode: TransportMode,
  proxyUrl?: string,
): TransportMode {
  if (mode === "native") return isTauriRuntime() ? "native" : "user-proxy";
  if (mode === "userscript") return isTauriRuntime() ? "native" : "userscript";
  if (mode === "user-proxy" && isTauriRuntime()) {
    const raw = proxyUrl?.trim() || "/api/user-proxy?url={url}";
    if (isRelativeApiProxy(raw) || !proxyUrl?.trim()) return "native";
  }
  return mode;
}

/**
 * Fetch a URL using direct / relay / user-proxy / native transport.
 * Builtins may auto-fallback direct → relay on CORS failure.
 * Under Tauri, CORS-blocked custom sources use Rust reqwest (native).
 */
export async function transportFetch(
  targetUrl: string,
  opts: TransportOptions,
): Promise<FetchResult> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const accept = opts.accept ?? "*/*";
  const relayBase = opts.relayBase ?? "/api/relay";
  const mode = resolveTransportMode(opts.mode, opts.proxyUrl);

  if (!isTauriRuntime()) {
    const bridgeReady = await detectUserscriptBridge();
    if (bridgeReady) {
      const viaBridge = await userscriptFetch(targetUrl, timeoutMs, accept);
      if (viaBridge.ok || viaBridge.status > 0) return viaBridge;
    }
  }

  const tryDirect = async (): Promise<FetchResult> => {
    try {
      const r = await rawFetch(targetUrl, timeoutMs, accept);
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        url: targetUrl,
        bodyText: r.bodyText,
        contentType: r.contentType,
        transportUsed: "direct",
        error: r.status >= 300 ? `HTTP ${r.status}` : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        url: targetUrl,
        bodyText: "",
        contentType: "",
        transportUsed: "direct",
        error: isCorsFailure(err)
          ? "CORS_OR_NETWORK"
          : err instanceof Error
            ? err.message
            : "fetch failed",
      };
    }
  };

  const tryRelay = async (): Promise<FetchResult> => {
    const relayUrl = `${relayBase}?url=${encodeURIComponent(targetUrl)}`;
    try {
      const r = await rawFetch(relayUrl, timeoutMs, accept);
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        url: targetUrl,
        bodyText: r.bodyText,
        contentType: r.contentType,
        transportUsed: "relay",
        error: r.status >= 300 ? `HTTP ${r.status}` : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        url: targetUrl,
        bodyText: "",
        contentType: "",
        transportUsed: "relay",
        error: err instanceof Error ? err.message : "relay failed",
      };
    }
  };

  const buildProxiedUrl = (proxyTemplate: string) =>
    proxyTemplate.includes("{url}")
      ? proxyTemplate.replaceAll("{url}", encodeURIComponent(targetUrl))
      : `${proxyTemplate}${proxyTemplate.includes("?") ? "&" : "?"}url=${encodeURIComponent(targetUrl)}`;

  const fetchViaProxy = async (proxyTemplate: string): Promise<FetchResult> => {
    const proxied = buildProxiedUrl(proxyTemplate);
    try {
      const r = await rawFetch(proxied, timeoutMs, accept);
      let error: string | undefined;
      if (r.status >= 300) {
        error = `HTTP ${r.status}`;
        try {
          const parsed = JSON.parse(r.bodyText) as { error?: string };
          if (parsed.error) error = `${error}: ${parsed.error}`;
        } catch {
          /* ignore */
        }
      }
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        url: targetUrl,
        bodyText: r.bodyText,
        contentType: r.contentType,
        transportUsed: "user-proxy",
        error,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        url: targetUrl,
        bodyText: "",
        contentType: "",
        transportUsed: "user-proxy",
        error: err instanceof Error ? err.message : "user-proxy failed",
      };
    }
  };

  const tryUserProxy = async (): Promise<FetchResult> => {
    const DEV_FALLBACK = "/api/user-proxy?url={url}";
    const raw = opts.proxyUrl?.trim() || DEV_FALLBACK;
    const proxyTemplate =
      /127\.0\.0\.1:8788|localhost:8788/i.test(raw) ? DEV_FALLBACK : raw;

    const isRelativeApi = isRelativeApiProxy(proxyTemplate);
    if (import.meta.env.PROD && isRelativeApi && !isTauriRuntime()) {
      return {
        ok: false,
        status: 0,
        url: targetUrl,
        bodyText: "",
        contentType: "",
        transportUsed: "user-proxy",
        error: "USER_PROXY_UNAVAILABLE",
      };
    }

    const first = await fetchViaProxy(proxyTemplate);
    if (first.ok) return first;

    if (
      isRelativeApi &&
      first.status === 404 &&
      /<!DOCTYPE html|<html|File not found|404/i.test(first.bodyText.slice(0, 500))
    ) {
      return {
        ...first,
        error: "USER_PROXY_UNAVAILABLE",
      };
    }

    if (proxyTemplate !== DEV_FALLBACK) {
      const fallback = await fetchViaProxy(DEV_FALLBACK);
      if (fallback.ok) return fallback;
    }
    return first;
  };

  if (mode === "native") {
    if (!isTauriRuntime()) {
      return {
        ok: false,
        status: 0,
        url: targetUrl,
        bodyText: "",
        contentType: "",
        transportUsed: "native",
        error: "NATIVE_UNAVAILABLE",
      };
    }
    return tryNativeFetch(targetUrl, timeoutMs, accept);
  }

  if (mode === "userscript") {
    const bridged = await userscriptFetch(targetUrl, timeoutMs, accept);
    if (bridged.ok || bridged.status > 0) return bridged;
    const fallback = await tryDirect();
    if (fallback.ok) return fallback;
    return bridged.error ? bridged : fallback;
  }

  if (mode === "user-proxy") return tryUserProxy();

  if (mode === "relay") {
    const relay = await tryRelay();
    if (relay.ok) return relay;
    const direct = await tryDirect();
    if (direct.ok) return direct;
    return relay.error ? relay : direct;
  }

  const direct = await tryDirect();
  if (direct.ok) return direct;
  if (direct.error === "CORS_OR_NETWORK") {
    if (isTauriRuntime()) {
      const native = await tryNativeFetch(targetUrl, timeoutMs, accept);
      if (native.ok || native.status > 0) return native;
    }
    const relay = await tryRelay();
    if (relay.ok || relay.status > 0) return relay;
  }
  return direct;
}

export function fillUrlTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    encodeURIComponent(String(vars[key] ?? "")),
  );
}
