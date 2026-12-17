# ResearchCraft

Métamoteur documentaire / académique hybride : recherche multi-sources côté client (WASM), sources ouvertes intégrées (OpenAlex, Crossref, arXiv, HAL) + sources custom.

## Développement

```bash
pnpm install
pnpm build:wasm
pnpm dev
```

App : http://localhost:5173/

## Build

```bash
pnpm build
```

## GitHub Pages

Le workflow `.github/workflows/pages.yml` publie le site statique sur :

https://morglaf.github.io/ResearchCraft/

> En prod GitHub Pages il n’y a pas de relais `/api/*`. OpenAlex / Crossref marchent en direct ; arXiv / HAL et sources HTML custom peuvent être limités par CORS sans proxy personnel.
