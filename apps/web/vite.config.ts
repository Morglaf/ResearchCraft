import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { researchcraftRelayPlugin } from "./relay-plugin.ts";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  // GitHub Pages: /ResearchCraft/ — Tauri: ./ — local web: /
  base: process.env.VITE_BASE || "/",
  clearScreen: false,
  plugins: [react(), researchcraftRelayPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@researchcraft/source-schema": path.resolve(
        __dirname,
        "../../packages/source-schema/src/index.ts",
      ),
      "researchcraft-core": path.resolve(
        __dirname,
        "../../packages/wasm-core/researchcraft_core.js",
      ),
    },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    target:
      process.env.TAURI_ENV_PLATFORM === "windows"
        ? "chrome105"
        : process.env.TAURI_ENV_PLATFORM
          ? "safari13"
          : undefined,
    minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
  optimizeDeps: {
    exclude: ["researchcraft-core"],
  },
  assetsInclude: ["**/*.wasm"],
});
