/**
 * ResearchCraft relay — allowlisted GET forwarder for builtin academic APIs.
 * Not an open proxy: only hosts in ALLOWED_HOSTS are accepted.
 */

const ALLOWED_HOSTS = new Set([
  "api.openalex.org",
  "api.crossref.org",
  "export.arxiv.org",
  "arxiv.org",
  "api.archives-ouvertes.fr",
]);

const MAX_TIMEOUT_MS = 12_000;

function corsHeaders(origin: string | null): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin ?? "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
  };
}

function jsonError(status: number, message: string, origin: string | null): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin),
    },
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== "GET") {
      return jsonError(405, "Only GET is allowed", origin);
    }

    const url = new URL(request.url);
    const target = url.searchParams.get("url");
    if (!target) {
      return jsonError(400, "Missing url query parameter", origin);
    }

    let parsed: URL;
    try {
      parsed = new URL(target);
    } catch {
      return jsonError(400, "Invalid url", origin);
    }

    if (parsed.protocol !== "https:") {
      return jsonError(400, "Only https targets are allowed", origin);
    }

    if (!ALLOWED_HOSTS.has(parsed.hostname)) {
      return jsonError(403, `Host not allowlisted: ${parsed.hostname}`, origin);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MAX_TIMEOUT_MS);

    try {
      const upstream = await fetch(parsed.toString(), {
        method: "GET",
        signal: controller.signal,
        headers: {
          Accept: request.headers.get("Accept") ?? "*/*",
          "User-Agent": "ResearchCraft/0.1 (academic metasearch; mailto:researchcraft@localhost)",
        },
        redirect: "follow",
      });

      const body = await upstream.arrayBuffer();
      const headers = new Headers(corsHeaders(origin));
      const contentType = upstream.headers.get("Content-Type");
      if (contentType) headers.set("Content-Type", contentType);
      headers.set("Cache-Control", "public, max-age=60");
      headers.set("X-ResearchCraft-Relay", "1");

      return new Response(body, { status: upstream.status, headers });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upstream fetch failed";
      return jsonError(502, message, origin);
    } finally {
      clearTimeout(timer);
    }
  },
};
