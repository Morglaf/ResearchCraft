# ResearchCraft

Client-side bibliographic / academic metasearch (WASM). Built-in open sources (OpenAlex, Crossref, arXiv, HAL) plus user-imported custom profiles (JSON, HTML scrape, OPDS, scripts). Data stays in the browser (IndexedDB).

**Live demo:** https://morglaf.github.io/ResearchCraft/

> On GitHub Pages there is no `/api/*` relay or user-proxy. OpenAlex / Crossref work directly; arXiv / HAL and HTML custom sources need `pnpm dev` (local middleware) or an absolute `proxyUrl` in the imported profile.

## Develop

```bash
pnpm install
pnpm build:wasm
pnpm dev
```

App: http://localhost:5173/

## Build

```bash
pnpm build
```

GitHub Pages is published by `.github/workflows/pages.yml` (`VITE_BASE=/ResearchCraft/`).

## Custom sources

Import a JSON profile in the Sources tab. Profiles can define transport, extractors, pagination, and optional `queryRewrite` (upstream filter templates). Third-party mirrors are **not** shipped in this repo — keep personal profiles under a local gitignored folder and import them in the UI.

---

### Français

Métamoteur documentaire / académique côté client (WASM) : OpenAlex, Crossref, arXiv, HAL + profils custom importés. Données locales (IndexedDB). Démo : https://morglaf.github.io/ResearchCraft/ — sans relais `/api/*` en prod Pages (CORS possible sur certaines sources).

### Deutsch

Clientseitige bibliografische / akademische Metasuche (WASM): OpenAlex, Crossref, arXiv, HAL plus importierte Custom-Profile. Daten bleiben im Browser (IndexedDB). Demo: https://morglaf.github.io/ResearchCraft/ — ohne `/api/*`-Relay auf GitHub Pages (CORS möglich).

### Español

Metabuscador bibliográfico / académico en el cliente (WASM): OpenAlex, Crossref, arXiv, HAL y perfiles custom importados. Datos locales (IndexedDB). Demo: https://morglaf.github.io/ResearchCraft/ — sin relé `/api/*` en Pages (puede haber CORS).
