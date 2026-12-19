import type { NoticePartial } from "@researchcraft/source-schema";

export type ScriptContext = {
  query: string;
  url: string;
  status: number;
  bodyText: string;
  contentType: string;
};

export type ScriptResult = {
  notices: NoticePartial[];
  nextPage?: string;
};

/**
 * Run user script in a Worker sandbox (no fetch / no DOM).
 * Contract: function parse(ctx, helpers) { return { notices: [...] } }
 */
export function runSourceScript(
  code: string,
  ctx: ScriptContext,
  timeoutMs = 2000,
): Promise<ScriptResult> {
  return new Promise((resolve, reject) => {
    const workerCode = `
      self.onmessage = (ev) => {
        const { code, ctx } = ev.data;
        try {
          const helpers = {
            css(html, selector) {
              // Minimal: not a full DOM; prefer regex/json helpers in worker
              return [];
            },
            jsonPath(obj, path) {
              const parts = String(path).replace(/^\\$\\.?/, '').split('.').filter(Boolean);
              let cur = obj;
              for (const p of parts) {
                if (cur == null) return undefined;
                const m = p.match(/^(\\w+)(?:\\[(\\d+)\\])?$/);
                if (!m) return undefined;
                cur = cur[m[1]];
                if (m[2] != null) cur = cur?.[Number(m[2])];
              }
              return cur;
            },
            regex(text, pattern, flags) {
              const re = new RegExp(pattern, flags || 'g');
              const out = [];
              let m;
              while ((m = re.exec(text))) {
                out.push(m[1] ?? m[0]);
                if (!re.global) break;
              }
              return out;
            },
            absUrl(base, rel) {
              try { return new URL(rel, base).toString(); } catch { return rel; }
            },
            text(v) { return v == null ? '' : String(v).trim(); }
          };
          const fn = new Function('ctx', 'helpers', code + '\\n; return (typeof parse === "function" ? parse(ctx, helpers) : (typeof module !== "undefined" && module.exports && module.exports.parse ? module.exports.parse(ctx, helpers) : null));');
          const result = fn(ctx, helpers);
          if (!result || !Array.isArray(result.notices)) {
            throw new Error('Script must return { notices: [] }');
          }
          self.postMessage({ ok: true, result });
        } catch (err) {
          self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
        }
      };
    `;

    const blob = new Blob([workerCode], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(new Error("Script timeout"));
    }, timeoutMs);

    worker.onmessage = (ev) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      if (ev.data.ok) resolve(ev.data.result as ScriptResult);
      else reject(new Error(ev.data.error ?? "Script error"));
    };
    worker.onerror = (err) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(err.error ?? new Error("Worker failed"));
    };

    worker.postMessage({ code, ctx });
  });
}
