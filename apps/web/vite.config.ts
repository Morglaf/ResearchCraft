import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { researchcraftRelayPlugin } from "./relay-plugin.ts";

export default defineConfig({
  // GitHub Pages: /ResearchCraft/ — local/dev: /
  base: process.env.VITE_BASE || "/",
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
  server: {
    port: 5173,
  },
  optimizeDeps: {
    exclude: ["researchcraft-core"],
  },
  assetsInclude: ["**/*.wasm"],
});
