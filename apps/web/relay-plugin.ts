import type { Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";

const ALLOWED_HOSTS = new Set([
  "api.openalex.org",
  "api.crossref.org",
  "export.arxiv.org",
  "arxiv.org",
  "api.archives-ouvertes.fr",
]);

async function readTarget(
  req: IncomingMessage,
): Promise<{ ok: true; url: URL } | { ok: false; status: number; error: string }> {
  const full = new URL(req.url ?? "/", "http://localhost");
  const target = full.searchParams.get("url");
  if (!target) return { ok: false, status: 400, error: "Missing url" };
  try {
    const parsed = new URL(target);
    if (parsed.protocol !== "https:") {
      return { ok: false, status: 400, error: "Only https targets are allowed" };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, status: 400, error: "Invalid url" };
  }
}

async function forward(
  target: URL,
  req: IncomingMessage,
  res: ServerResponse,
  tag: string,
) {
  const upstream = await fetch(target.toString(), {
    headers: {
      Accept: req.headers.accept ?? "*/*",
      "User-Agent":
        "ResearchCraft/0.1 (academic metasearch; mailto:researchcraft@localhost)",
    },
    redirect: "follow",
  });
  const buf = Buffer.from(await upstream.arrayBuffer());
  res.statusCode = upstream.status;
  const ct = upstream.headers.get("content-type");
  if (ct) res.setHeader("Content-Type", ct);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("X-ResearchCraft-Relay", tag);
  res.end(buf);
}

/**
 * Dev middleware:
 * - /api/relay        → builtins allowlist only
 * - /api/user-proxy   → any https host (local testing of custom sources / CORS)
 */
function attachProxyMiddleware(middlewares: {
  use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
}) {
  middlewares.use(async (req, res, next) => {
    const path = req.url ?? "";
    const isRelay = path.startsWith("/api/relay");
    const isUserProxy = path.startsWith("/api/user-proxy");
    if (!isRelay && !isUserProxy) return next();

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
      res.end();
      return;
    }

    try {
      const target = await readTarget(req);
      if (target.ok === false) {
        res.statusCode = target.status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: target.error }));
        return;
      }

      if (isRelay && !ALLOWED_HOSTS.has(target.url.hostname)) {
        res.statusCode = 403;
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({ error: `Host not allowlisted: ${target.url.hostname}` }),
        );
        return;
      }

      await forward(target.url, req, res, isRelay ? "dev-relay" : "dev-user-proxy");
    } catch (err) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "proxy failed",
        }),
      );
    }
  });
}

/**
 * Dev middleware:
 * - /api/relay        → builtins allowlist only
 * - /api/user-proxy   → any https host (local testing of custom sources / CORS)
 *
 * Not available on GitHub Pages (static host). Use `pnpm dev` or an absolute proxyUrl.
 */
export function researchcraftRelayPlugin(): Plugin {
  return {
    name: "researchcraft-relay",
    configureServer(server) {
      attachProxyMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachProxyMiddleware(server.middlewares);
    },
  };
}
