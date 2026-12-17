declare module "researchcraft-core" {
  const init: (input?: unknown) => Promise<unknown>;
  export default init;
  export function normalize_notices(raw: unknown): unknown;
  export function merge_dedupe(raw: unknown): unknown;
  export function filter_and_rank(raw: unknown, opts: unknown): unknown;
}
