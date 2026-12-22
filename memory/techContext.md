# Tech Context — Voxel New Years Celebration

## Primary technologies

- **Framework**: React 19 (`19.3.1`) + TypeScript 6 (`6.0.3`)
- **3D & Postprocessing**: Three.js (`0.187.0`), `@react-three/fiber` (`9.8.2`), `@react-three/drei` (`10.7.9`), `@react-three/postprocessing` (`3.2.2` / `postprocessing` `6.39.6`)
- **Styling**: Tailwind CSS v4 (`4.3.5`) via `@tailwindcss/vite`
- **Bundler / Dev Server**: Vite 8 (`8.4.5`, dev server unified on port `5173`)
- **Testing**: Vitest 5 (`5.1.2`) + `@react-three/test-renderer` + Testing Library + jsdom (`31.3.0`); Playwright (`1.66.1`) for browser performance benchmarks
- **Linting / Formatting**: ESLint 9 (`9.39.5`) + `@typescript-eslint/*` (`8.77.0`), Prettier (`3.10.3`)

## Dev environment

- **Runtime baseline**: Node.js **24 LTS** (minimum `24.15.0`, enforced by `engines.node`; CI and Pages deploy workflows pin Node 24; `@types/node` `24.19.5`).
- **Intentionally held majors**:
  - `eslint` on `9.39.5` (until `eslint-plugin-react` / `eslint-plugin-jsx-a11y` peer ESLint 10)
  - `typescript` on `6.0.3` (until `@typescript-eslint` peers TypeScript `>=6.1` / 7)
  - `three` on `0.187.0` (`postprocessing` `6.39.6` caps at `<0.188.0`)
- **Standard dev commands**:
  - `npm install` — install dependencies
  - `npm run dev` — start local dev server (`http://localhost:5173`)
  - `npm run build` — build production bundle (base `/voxel-celebration/`)
  - `npm run preview` — preview production build locally
  - `npm test` / `npm run test:watch` / `npm run test:coverage` — run Vitest suites
  - `npm run lint` / `npm run lint:fix` — lint with ESLint
  - `npm run typecheck` — type-check with `tsc --noEmit`
  - `npm run format` / `npm run format:check` — format with Prettier

## Testing strategy

- **Vitest (`tests/vitest/`)**: 30 unit & R3F component test files (128 tests) covering pure procedural builders, layout collision invariants across 200+ seeds, firework ring-buffer simulation, DPR hysteresis math, GPU buffer disposal, WebGL context-loss handling, and `index.html`/manifest asset resolution.
- **Playwright (`tests/performance.spec.ts`)**: Samples `window.__FPS__` on the live dev server and asserts against a configurable baseline (`PERF_MIN_FPS ?? 10`).

## Performance & GPU hygiene

- Keep per-frame `useFrame` loops zero-allocation and short-circuit idle work (`FireworksManager`).
- Keep static light count low (3 curated warm village key lights + max 4 dynamic firework lights + single VSM shadow-casting `directionalLight`).
- Keep `EffectComposer` at `multisampling={0}` and `IceLake` `MeshReflectorMaterial` at a fixed `resolution={256}` to prevent offscreen FBO VRAM leaks.
- Always pair `<instancedMesh dispose={null}>` with explicit `mesh.dispose()` in `useEffect` cleanup.

## CI & Deployment

- **CI (`.github/workflows/ci.yml`)**: Runs `lint`, `format:check`, `typecheck`, and `test` on PRs and pushes to `main`.
- **Pages Deploy (`.github/workflows/deploy-pages.yml`)**: Runs on `v*` tags using Node 24, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5`.

---

_Update this file if dependencies, tooling, or commands change._
