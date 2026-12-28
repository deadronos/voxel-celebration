# Progress — Voxel New Years Celebration

**What works (current state):**

- **UI, UX, audio & accessibility (umbrella #60, closes #52, #53, #54, #55, #83):** Click-vs-drag `SceneInteraction` + `LaunchPad` `onPointerUp`/drag guard & ref-counted `pointer` cursor; collapsible glassmorphic `Hud` with mobile-safe hint pill, Escape focus restoration, clipboard copy fallback, and sanitized shareable `?seed=`/`?greeting=` URLs (passive initial load, live `<h1>` preview, `sanitizeGreeting` single-sourced in `urlParams.ts`); `SceneControls` camera reset; procedural Web Audio `SoundEngine` (muted by default, lazy `AudioContext`, stereo panning, ambient wind, `visibilitychange` ducking, ref-counted panner cleanup so boom tails are never clipped); `useKeyboardShortcuts` + `usePrefersReducedMotion` across scene/HUD, `role="img"` scoped strictly to `<Canvas>`, re-keyed `aria-live="polite"` announcements, clamped responsive `<h1>`, and latched smooth canvas reveal. **37 test files / 218 unit tests passing.**
- **TypeScript strictness, modularity & code hygiene (umbrella #88, closes #80, #81, #82):** Enabled `strict`/`noUnusedLocals`/`noUnusedParameters` in `tsconfig.json`, added `npm run build` to CI, cleaned up unused `pickClearPoint` `rng` param; split `voxelModels.ts` into `src/utils/models/*` behind a full-compat barrel (zero cycles), single-sourced `LAKE_*` and firework palettes in `src/constants.ts`, made `House` lit windows and `SkyLantern` motion/color deterministic per position (re-centering drift when `position` updates); deleted dead `VoxelUtils.tsx` and unused `src/types.ts` interfaces, replaced `.substr` in `rocketStore.ts` with `.slice` (added `rocketStore.test.ts`), removed unused `React` test imports, and unified `DynamicResScaler` DPR capping via `getDeviceMaxDpr()`. **32 test files / 178 unit tests passing.**
- **Visual polish & composition pass v2 (umbrella #87, closes #77, #78, #79):** Continuous eaves/ridge/awning snowdrifts with deterministic icicles; circular organic terrain rim (`getTerrainEdgeRadius` `[23.8, 26.0]`) with twilight edge blending and elliptical `IceLake` (`circleGeometry` scaled `[11.2, 6.2, 1]`); fog `['#060716', 26, 58]` and raised `AuroraSky` elevation fade; shared Bloom-tuned `STREET_LAMP_MATERIAL_OPTIONS`, hardened layout-anchored `computeVillageKeyLightPositions(layout)` (3 distinct finite lights even for degenerate/coincident layouts), and readable below-Bloom `ChimneySmoke`; higher/smaller `SkyLantern`s with flame-to-vent paper shading & full-height cardinal bamboo ribs; and de-crowded hero tree placement across 207 seeds. **32 test files / 177 unit tests passing.**
- **Fireworks & atmospheric FX overhaul (umbrella #86, closes #74, #75, #76):** Closed-form aerodynamic drag, thermal ember cooling (clamped against negative/NaN RGB), 4-slot decaying explosion flash lights (oldest-slot eviction + `age < 0` guard), time-accumulator trails with lateral drift & bounded `flightStatesRef` cleanup; weighted festive shells (`peony`, `willow`, `double-ring`, `strobe`) and `tier: 'mega'` 3-rocket staggered fan salvos with synchronous origin cloning and timer lifecycle safety; DPR-aware `Snowfall`, `House` cloned-material hearth flicker (skipped when dark/paused/hidden), and `TwinklingVoxels` village glow lights. **32 test files / 169 unit tests passing.**
- **Rendering & simulation performance (Phase 2, umbrella #85, closes #71, #72, #73):** Static shadow-map baking (`ShadowMapController` with `autoUpdate = false`, one-shot bake on `onWorldReady`/`layout`/context restore) and `Ground` `castShadow={false}`; active-index particle compaction with `Float64Array` `startTime` and shared `getFireworksParticleMaterial()` in `FireworksManager`; packed integer `VoxelGrid` keys (hardened against `NaN`/`Infinity`/out-of-range `fillBox`), `StaticVillageProps` 3-layer batching, unused `color` attribute removed from `getSharedBoxGeometry()`, and `AuroraSky` `[1, 32, 24]` tessellation. **31 test files / 154 unit tests passing.**
- **Correctness & runtime stability fixes (umbrella #84, closes #68, #69, #70):** Canonical `WORLD_OFFSET_Y`/`MAX_FRAME_DELTA` constants and world-space spawn translation for `House`/`LaunchPad`; background-tab and `contextLost` launch suppression plus `rocketStore.clear()` on context loss and `[0, MAX_FRAME_DELTA]` clamping; stable `handleShootRocket`, zero-re-render `FireworksManager`, cached `LaunchPad` hover beacon materials, `InstancedVoxels` prop-based material swap, and true delay-then-idle `scheduleIdle`.
- **v0.0.9 WebGL stability & GPU disposal hardening (PR #66, closes #65 & #58):** Fixed `IceLake` `MeshReflectorMaterial` VRAM leak (pinned `LAKE_REFLECT_RESOLUTION = 256`), hardened `DynamicResScaler` (`visibilitychange` guard, `2000ms` stall filter, `1.5×` DPR cap), set `EffectComposer` `multisampling={0}`, added explicit `InstancedMesh` buffer disposal (`InstancedVoxels`, `FireworksManager`, `ChimneySmoke`), and improved `webglcontextlost` recovery. Verified live 20+ minutes at a flat `22.6 MB` heap with zero crashes.
- **v0.0.8 performance, visual polish & hygiene (PRs #62, #63, #64, closing #58, #59, #61):**
  - 60 Hz DPR recovery hysteresis, curated 3-light village key budget + max 4 firework lights, and idle short-circuiting in `FireworksManager`.
  - Seamless 3D simplex-noise `AuroraSky`, tuned fog `[20, 56]` & `maxDistance={44}`, luminance-aware firework bloom, 8 warm-palette sky lanterns with smooth fade bounds, and instanced `ChimneySmoke`.
  - Reconciled `src/utils/fireworks.ts` with `FireworksManager`, cleaned repo hygiene, and re-enabled Playwright FPS baseline assertion. **30 test files / 128 unit tests passing.**
- Finer-grained voxel visual rework (issue #43, branch `feat/visual-voxel-rework`): `VOXEL_SIZE = 0.25` discrete voxel models with hidden-voxel culling and crevice AO, carved foreground ice lake with wooden pier and snowmen, cobblestone paths, crisp rotated-square snowfall, scaled-down true-color firework bursts, and tuned lighting/bloom/2048 VSM shadows. Visually verified in browser with zero console errors.
- The site ships a voxel rocket favicon (`public/favicon.svg` + PNG fallbacks + `site.webmanifest`); the previously dangling `/vite.svg` reference that 404'd on the deployed Pages site is gone, and `tests/vitest/indexHtmlAssets.test.ts` guards asset references in `index.html` and the manifest.
- Dependencies refreshed to their 2026-10-17 latest (TASK015): Vitest 5.0.5, three 0.186.1, fiber 9.8.2, drei 10.7.9, postprocessing 3.2.0, react 19.3.1, vite 8.3.4, jsdom 30.1.3, prettier 3.9.10, playwright 1.64.1. The runtime baseline is now Node 24 LTS (`engines.node >=24.15.0`, CI + deploy on Node 24, `@types/node` ^24). `npm audit` reports 0 vulnerabilities, `npm ci` reproduces the tree, and the full validation suite plus a real-browser smoke test pass with no source changes required.
- Fireworks explosions (and trails) now render correctly in Safari/WebKit
  through the post-processing pipeline. The particle system was moved from a
  GPU `ShaderMaterial` to a CPU-simulated instanced mesh
  (`MeshBasicMaterial` + `instanceMatrix`/`instanceColor`) that packs only live
  particles into each draw (`mesh.count`), which also cuts the particle draw
  from 8000 instances to the handful that are alive. Verified with Playwright
  WebKit + Chromium; test/lint/typecheck/format all pass.
- Review follow-ups merged: soft shadows via VSM under three 0.185, dead patch-package/stats-gl override removed, `engines` documented, inert CDN import map removed.
- ESLint is held on 9.39.5 and TypeScript on 6.0.3 (latest supported by the current plugin ecosystem); revisit once `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, and `@typescript-eslint` support ESLint 10 / TypeScript 7.
- Project builds and runs locally (`npm install`, `npm run dev`).
- Scene is implemented with core components: `House`, `FireworksManager`, `SkyLantern`, and `Environment` (see `src/`).
- Static voxel scenery uses instanced meshes with shared geometry/material caching to reduce draw calls.
- Fireworks particle simulation uses packed typed buffers (SoA) and updates instanced buffers directly to keep the per-frame loop lean.
- The 3D scene is code-split and lazy-loaded to improve initial page render time.
- Scene hydration is staged (first-paint ground/sky, then world, atmosphere, lanterns, fireworks, postprocessing) with idle prefetching to keep startup smooth.
- WebGL context loss handling and a lower initial DPR help reduce GPU pressure during load.
- Ice lake reflections use a fixed reflector resolution (`256`, decoupled from dynamic DPR) to prevent `MeshReflectorMaterial` offscreen FBO leaks.
- Basic unit tests exist (Vitest) — `tests/vitest/constants.test.ts` verifies shared constants.
- SceneCanvas coverage now exercises idle scheduling, context loss overlay behavior, and rocket add/remove flows.
- Linting and formatting scripts are present (`eslint`, `prettier`).
- Tailwind CSS is configured locally via the Tailwind v4 Vite plugin, using the `@import "tailwindcss";` entrypoint in `src/index.css`.
- Direct dependencies and the `package-lock.json` have been refreshed to the latest compatible versions currently supported by the repo's toolchain, and `npm run test`, `npm run lint`, and `npm run typecheck` pass on that updated stack.
- TDD adoption kickstarted: design doc + task plan added, plus a working Red → Green → Refactor pilot on `DynamicResScaler`.

**What's left to build / next priorities:**

1. **Test coverage**: Added unit tests for explosion particle generator and rocket step logic; extend to integration tests (see `memory/tasks/TASK002-add-fireworks-tests.md`).
2. **Design docs**: Fireworks design doc created at `memory/designs/fireworks.md` (see `memory/tasks/TASK003-fireworks-design.md` if further work is needed).
3. **CI**: A minimal CI workflow was added at `.github/workflows/ci.yml` (runs on PRs and pushes to `main`) to execute `lint`, `format:check`, `typecheck`, and `test`. Follow-up: consider adding visual smoke tests and pipeline caching improvements.
4. **Performance tests / baselines**: Add a light performance checklist and guidance for profiling R3F scenes.
5. **Developer docs**: Expand CONTRIBUTING.md or add short onboarding notes about local debugging and test runs.

**Known issues / constraints:**

- `THREE.Clock` deprecation warning remains, emitted by `@react-three/fiber` internals (still present in 9.8.2); non-fatal and will resolve when fiber migrates to `THREE.Timer`.
- Visual tests are not present—visual regression would be a future improvement.
- Some rendering behavior (particles) may be non-deterministic which makes snapshot testing more difficult; write deterministic helpers where possible.
- `npm audit` is clean after the 2026-10-17 pass (`npm audit fix` cleared `@humanfs/node`, `brace-expansion`, and `fflate` advisories).

**Overall status:** _Active_ — core demo working, documentation being backfilled, tests to expand.

## Retrospective — 2025-12-28 (TDD Pilot)

- What went well: adding failing tests first made the `DynamicResScaler` change straightforward, and extracting DPR math into a pure helper improved testability without changing behavior.
- What to improve: follow-ups should add a PR checklist + optional CI warning to make test-first habits consistent for all contributors.
- Next: keep using the Red → Green → Refactor pattern for the next small feature/bugfix to build team muscle memory.

---

_Update this file as progress is made and tasks are completed._
