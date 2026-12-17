# ResearchCraft

Client-side bibliographic / academic metasearch (WASM). Built-in open sources (OpenAlex, Crossref, arXiv, HAL) plus user-imported custom profiles (JSON, HTML scrape, OPDS, scripts). Data stays on-device (IndexedDB).

**Live demo (browser):** https://morglaf.github.io/ResearchCraft/

## Browser vs native app

| Surface | What works |
|---|---|
| **GitHub Pages** | CORS-friendly builtins (OpenAlex, Crossref; others may fail). No `/api/*` proxy. |
| **`pnpm dev`** | Same UI + local `/api/user-proxy` middleware for custom HTML sources. |
| **Tauri app** (desktop / Android) | Same UI; `user-proxy` relative profiles are remapped to **native** Rust HTTPS (`reqwest`) — no browser CORS. |

## Develop (web)

```bash
pnpm install
pnpm build:wasm
pnpm dev
```

App: http://localhost:5173/

## Native shell (Tauri 2)

```bash
pnpm install
pnpm desktop:dev      # desktop window + Vite
pnpm desktop:build    # installers under apps/desktop/src-tauri/target/
```

### Android (sideload APK)

Prerequisites: Android SDK + NDK, JDK 17+, Rust Android targets.

```powershell
# Windows — load SDK/NDK into the shell
. .\apps\desktop\scripts\android-env.ps1

pnpm android:init     # once (generates src-tauri/gen/android, gitignored)
pnpm android:dev      # emulator / device
pnpm android:build    # APK / AAB
```

## Build (web / Pages)

```bash
pnpm build
```

GitHub Pages uses `.github/workflows/pages.yml` with `VITE_BASE=/ResearchCraft/`.

## Custom sources

Import a JSON profile in **Sources**. Profiles may define transport (`direct` | `user-proxy` | `native`), extractors, pagination, and optional `queryRewrite`. Under Tauri, relative `/api/user-proxy` is upgraded to native fetch automatically.

---

### Français

Métamoteur documentaire / académique (WASM) : builtins ouverts + profils JSON importés. **Pages** = navigateur (CORS). **`pnpm dev`** = proxy local. **App Tauri** (desktop/Android) = fetch Rust sans CORS. Miroirs tiers hors dépôt (`local/`).

### Deutsch

Bibliografische / akademische Metasuche (WASM). **Pages** = Browser (CORS). **`pnpm dev`** = lokaler Proxy. **Tauri-App** = natives HTTPS ohne CORS. Drittanbieter-Spiegel nur lokal importieren.

### Español

Metabuscador bibliográfico / académico (WASM). **Pages** = navegador (CORS). **`pnpm dev`** = proxy local. **App Tauri** = HTTPS nativo sin CORS. Espejos de terceros solo vía JSON local importado.
