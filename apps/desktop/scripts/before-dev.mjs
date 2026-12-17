import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(desktopRoot, "../..");

const r = spawnSync(
  "pnpm",
  ["--filter", "@researchcraft/web", "dev"],
  {
    cwd: repoRoot,
    stdio: "inherit",
    shell: true,
    env: process.env,
  },
);
process.exit(r.status ?? 1);
