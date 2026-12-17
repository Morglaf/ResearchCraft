import type { TransportMode } from "@researchcraft/source-schema";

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

function withTimeout(ms: number, signal?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  if (signal) {
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      controller.abort();
    });
  }
  // Clear timer when aborted via timeout path is fine; GC handles the rest.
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

/**
 * Fetch a URL using direct / relay / user-proxy transport.
 * Builtins may auto-fallback direct → relay on CORS failure.
 */
export async function transportFetch(
  targetUrl: string,
  opts: TransportOptions,
): Promise<FetchResult> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const accept = opts.accept ?? "*/*";
  const relayBase = opts.relayBase ?? "/api/relay";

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
    // Normalize legacy standalone proxy to the Vite same-origin endpoint
    const proxyTemplate =
      /127\.0\.0\.1:8788|localhost:8788/i.test(raw) ? DEV_FALLBACK : raw;

    // Relative /api/* is only served by the Vite (or local) middleware — not GitHub Pages.
    const isRelativeApi =
      proxyTemplate.startsWith("/api/") ||
      proxyTemplate.startsWith("./api/") ||
      /^api\//.test(proxyTemplate);
    if (import.meta.env.PROD && isRelativeApi) {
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

    // Pages / static hosts often answer 404 HTML for /api/user-proxy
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

  if (opts.mode === "user-proxy") return tryUserProxy();

  if (opts.mode === "relay") {
    const relay = await tryRelay();
    if (relay.ok) return relay;
    const direct = await tryDirect();
    if (direct.ok) return direct;
    return relay.error ? relay : direct;
  }

  const direct = await tryDirect();
  if (direct.ok) return direct;
  if (direct.error === "CORS_OR_NETWORK") {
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
