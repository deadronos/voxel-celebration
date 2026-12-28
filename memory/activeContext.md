# Active Context — Voxel New Years Celebration

## Current focus

- **Umbrella #60 UI, UX, audio & accessibility (issues #52, #53, #54, #55, #83):**
  - #52: Click-vs-drag detection in `SceneInteraction` (`<= 5px`, `<= 500ms`, primary button, matching `pointerId`, non-blocking `onPointerDown`), `LaunchPad` `onPointerUp` propagation stop, and `LaunchPad` `onClick` drag delta guard (`> 5px`).
  - #53: Collapsible glassmorphic `Hud` (Grand Finale, New Village, Share & Greeting, Auto-Rotate, Reset Camera, Audio, Collapse) with auto-fading hint pill (stacked above toolbar on narrow screens), live sanitized `<h1>` greeting preview while preserving raw draft spacing, shared `sanitizeGreeting` / `DEFAULT_GREETING` / `MAX_GREETING_LENGTH` / `getGreetingFromSearch` in `urlParams.ts` (re-exported from `App.tsx`), shareable `?seed=`/`?greeting=` URLs (passive initial load leaves URL untouched), clipboard copy with fallback, Escape focus restoration, and `SceneControls` `resetSignal`.
  - #54: Procedural Web Audio `SoundEngine` (`src/utils/soundEngine.ts`) muted by default with lazy `AudioContext` creation on unmute, stereo-panned launches/bursts, ambient wind, throttling, `visibilitychange` ducking, reference-counted panner cleanup (preventing premature boom-tail cutoffs), and `FireworksManager` `onDetonate` wiring.
  - #55: `useKeyboardShortcuts` (`Space`, `F`, `R`, `N`, `M`, `H`/`?`, `Esc`, modifier/repeat/editable guards, `Space` skipped on buttons/links), `usePrefersReducedMotion` (`Snowfall` `uMotionScale`, `SceneAtmosphere` speeds, `FireworksManager` `0.35x` flashes, `House` `2.5x` launch delay & `0.35x` flicker, default auto-rotate off, UI `transition-none`), `role="img"` scoped to `<Canvas>`, and re-keyed `aria-live="polite"` status announcements so consecutive identical actions re-announce.
  - #83: Ref-counted `pointer` cursor across `LaunchPad`s, responsive clamped `<h1>` typography (`clamp`, `line-clamp-2`, `max-w-3xl`), and latched smooth `isWorldReady` canvas reveal.
- **Umbrella #88 TypeScript strictness, modularity & code hygiene (issues #80, #81, #82):**
  - #80: Enabled `strict`, `noUnusedLocals`, and `noUnusedParameters` in `tsconfig.json`, added `npm run build` to `.github/workflows/ci.yml`, and removed the unused `rng` parameter from `pickClearPoint` in `villageLayout.ts` (preserving identical RNG call order across all seeds).
  - #81: Split the 1,042-line `src/utils/voxelModels.ts` monolith into focused modules under `src/utils/models/` (`shared.ts`, `house.ts`, `foliage.ts`, `props.ts`, `terrainMesh.ts`, `villageDetails.ts`) with a backwards-compatible barrel at `src/utils/voxelModels.ts` (acyclic DAG verified); single-sourced `LAKE_*` geometry and `COLORS.fireworksFestive` / `COLORS.megaFireworks` in `src/constants.ts` (with `terrain.ts` re-exporting `LAKE_*`); made `House` `litWindows` and `SkyLantern` ascent speed, drift phase, and default color deterministically seeded from position (and removed stale `initialPos` state in `SkyLantern` so updated `position` props re-center drift cleanly).
  - #82: Removed unused `VoxelUtils.tsx` (and its test), dead `Position` / `ExplosionEvent` interfaces from `src/types.ts`, unused `React` default imports across test files, replaced deprecated `.substr(2, 9)` in `rocketStore.ts` with `.slice(2, 11)` (covered by new `rocketStore.test.ts`), and consolidated duplicated `MAX_DPR` calculation in `DynamicResScaler.tsx` into `getDeviceMaxDpr()` (with `START_DPR = 1.0` clamped dynamically per render). Kept `src/types/react-dom-client.d.ts` intact.
- **Umbrella #87 visual polish & composition pass (v2 — issues #77, #78, #79):**
  - #77: Continuous roof eaves/ridge/porch-awning snow with coherent `fbm2D` mid-slope snowdrifts and deterministic `hash2D` icicles (`buildHouseVoxels`); organic circular diorama rim via `getTerrainEdgeRadius` (`TERRAIN_OUTER_RADIUS = 24.5`, clamped `[23.8, 26.0]`) with twilight rim blending (`#070a1c`) and rim-safe skirt probes (`buildGroundVoxels`, preserving `getTerrainHeight(26, -24) > 0`); elliptical `IceLake` (`circleGeometry` scaled `[11.2, 6.2, 1]`, verified exact with `MeshReflectorMaterial`'s normalized `extractRotation` and world-space `textureMatrix`); tighter fog `['#060716', 26, 58]` (`SceneCanvas`); and raised `AuroraSky` horizon fade `smoothstep(0.36, 0.62, elevation)`.
  - #78: Shared `STREET_LAMP_MATERIAL_OPTIONS` (`color: '#000000'`, `emissive: '#ffeb99'`, `emissiveIntensity: 1.65`, `toneMapped: false`) across `StreetLight` and `StaticVillageProps` (lamp cores only); deterministic layout-anchored village key lights via `computeVillageKeyLightPositions(layout)` (hardened against coincident-with-`squareCenter` anchors and default-fallback collisions so all 3 lights stay finite and distinct); and more readable `ChimneySmoke` (`opacity: 0.52`, `emissiveIntensity: 0.35 < 0.88` Bloom threshold, larger puffs and higher rise/drift).
  - #79: Raised `SkyLantern` altitude bounds (`MIN_Y = 7`, `FADE_IN_END_Y = 10`, `SKY_LANTERNS` `y >= 9`), refined scale (`0.115`) with vertical flame-to-vent paper shading (`LANTERN_LAYER_SHADE`) and full-height cardinal bamboo ribs (`buildSkyLanternVoxels`), and de-crowded hero tree placement in `villageLayout.ts` preserving house/pad/light RNG ordering while clearing `squareCenter`, pier-to-square vista corridor, and inter-tree spacing across 207 tested seeds.
- **Umbrella #86 fireworks & atmospheric FX overhaul (issues #74, #75, #76):**
  - #74: Added closed-form aerodynamic drag (`integrateDragFactor`, `computeParticleDisplacement`), thermal ember cooling (`applyCoolingColor` with ignition flash, peak hue hold, blue→green→red fade, and clamped twinkle/RGB bounds), a 4-slot decaying explosion flash `pointLight` pool with oldest-slot eviction and `age < 0` silence guard, time-accumulator rocket trails (`TRAIL_INTERVAL = 0.025`, `MAX_TRAIL_SPAWNS_PER_FRAME = 3`), lateral drift with rocket tilt rotation, and bounded `flightStatesRef` cleanup (external removals + unmount).
  - #75: Added weighted festive shell shapes (`peony`, `willow`, `double-ring` with 3D orthonormal basis and dual colors, `strobe`) and `tier: 'mega'` scaling; wired `LaunchPad` to fire 3-rocket staggered fan salvos (`0ms`, `140ms`, `280ms`) via `SceneCanvas` with synchronous `pos.clone()`, `salvoTimersRef` self-deletion, `document.hidden` guards, and cancellation on `contextLost`/unmount.
  - #76: Synced `Snowfall` `uPixelRatio` with safe `getPixelRatio()` fallback (removed unused `range` uniform), added hearth window flicker in `House` via a per-house cloned emissive material (only cloned when lit windows exist, skipped on `paused`/`document.hidden`, disposed on unmount), and added `TwinklingVoxels` for per-instance twinkling village glow lights with `DynamicDrawUsage` `instanceColor` and explicit buffer disposal.
- **Umbrella #85 rendering & simulation performance (Phase 2 — issues #71, #72, #73):**
  - #71: Added `ShadowMapController` in `SceneCanvas` (`autoUpdate = false`, one-shot `needsUpdate = true` on `SceneWorld` `onWorldReady`, `layout`/`seed` changes, and `webglcontextrestored` — including deferred bakes if `onWorldReady` fires while context is lost), and disabled `Ground` self-casting (`castShadow={false}`, `receiveShadow={true}`).
  - #72: Added active-index particle tracking (`activeIndices`, `activePos`, `activeCount`, `deactivateParticleAt`) in `src/utils/fireworks.ts` to compact only live particles in `FireworksManager`, switched `startTime` to `Float64Array` for exact spawn-frame age and drift-free timing, and reused the shared `getFireworksParticleMaterial()` singleton with `dispose={null}` + `mesh.dispose()`.
  - #73: Switched `VoxelGrid` keys to packed integer keys (`[-2048, 2047]`, rejecting non-finite/non-integer values and validating `fillBox` bounds up front), added `buildStaticVillagePropsVoxels` / `StaticVillageProps` to batch details, street lights, trees, and bushes into 3 instanced layers (`solid`, `glowEmissive`, `lampEmissive`), removed the unused `color` attribute from `getSharedBoxGeometry()`, and lowered `AuroraSky` sphere tessellation to `[1, 32, 24]`.
- **Umbrella #84 correctness & runtime stability fixes (issues #68, #69, #70):**
  - #68: Exported canonical `WORLD_OFFSET_Y = -2` and `MAX_FRAME_DELTA = 0.05` in `src/constants.ts`; aligned `SceneWorld`, `SceneLanterns`, `SceneInteraction`, and `FirstPaintGround`; translated local `House` and `LaunchPad` spawn coordinates into world space with a fresh `Vector3` in `SceneWorld`.
  - #69: Paused `House` rocket timers on `paused` or `document.hidden` (no catch-up burst on `visibilitychange`), guarded `handleShootRocket` on `contextLost`/`document.hidden`, cleared queued rockets on WebGL context loss (`rocketStore.clear()`), early-returned `FireworksManager` `useFrame` when hidden, and clamped frame deltas to `[0, MAX_FRAME_DELTA]` in `FireworksManager` and `SkyLantern`.
  - #70: Stabilized `SceneCanvas` `handleShootRocket` via `contextLostRef`, removed `rocketStore.subscribe` React state from `FireworksManager`, cached `LaunchPad` idle/hover beacon materials without rebuilding voxels, passed `InstancedVoxels` `material` as a prop (preserving `InstancedMesh` across material swaps and re-applying updated material on length-triggered recreation), and implemented delay-then-idle staggering in `scheduleIdle`.
- **v0.0.9 shipped (`30563fe`, PR #66, closes #65 & #58):** Fixed WebGL context crash and GPU VRAM leaks:
  - Pinned `IceLake` `MeshReflectorMaterial` to fixed `LAKE_REFLECT_RESOLUTION = 256` (decoupled from dynamic DPR, stopping unbounded HalfFloat FBO + BlurPass VRAM leaks on HiDPI displays and tab switches).
  - Hardened `DynamicResScaler` with `visibilitychange` resets, `elapsed > 2000ms` stall discarding, and `MAX_DPR_CEILING = 1.5`.
  - Set `EffectComposer` `multisampling={0}` to reduce offscreen MSAA VRAM.
  - Added explicit `mesh.dispose()` cleanup in `useEffect` for `InstancedVoxels`, `FireworksManager`, and `ChimneySmoke` (freeing instance buffers while `dispose={null}` protects shared geometry/materials) and decoupled `LaunchPad` solid voxels from `hovered`.
  - Paused heavy subsystems on `webglcontextlost`, restored on `webglcontextrestored`, and added a Reload button to the overlay.
  - Verified live for 20+ minutes with a flat `22.6 MB` JS heap and zero WebGL crashes.
- **v0.0.8 shipped (`ea7ea11`, PRs #62, #63, #64, closing umbrellas #58, #59, #61):**
  - Performance (#58 / PR #62): 60 Hz DPR recovery with 3-check hysteresis (`DynamicResScaler`), light budget reduction (disabled secondary `spotLight` shadows, replaced ~17 per-object `pointLight`s with 3 curated warm village key lights, capped `FireworksManager` `MAX_LIGHTS` to 4), and idle short-circuiting + zero-alloc hot path in `FireworksManager`.
  - Visual polish (#59 / PR #63): Seamless 3D simplex-noise `AuroraSky` (eliminating vertical UV meridian seam), tighter fog (`[20, 56]`) and `OrbitControls` `maxDistance` (`44`), luminance-aware `getExplosionBrightness`, 8 warm-palette `SkyLantern`s with smooth vertical scale fade, and single-`InstancedMesh` `ChimneySmoke`.
  - Code hygiene (#61 / PR #64): Reconciled `src/utils/fireworks.ts` with `FireworksManager.tsx` (removing dead legacy helpers and unused `ParticleData`), removed `.DS_Store` and leftover `README.md` line, and re-enabled configurable `PERF_MIN_FPS` assertion in `tests/performance.spec.ts`.
- **All 5 planned umbrellas (#84–#88, #60) implemented on current branch.**
- Dependency refresh done (`chore/upgrade-dependencies-2026-12`): upgraded runtime and dev
  packages (`three` 0.187.0, `postprocessing` 6.39.6, `@react-three/postprocessing` 3.2.2,
  `vite` 8.4.5, `vitest`/`@vitest/coverage-v8` 5.1.2, `jsdom` 31.3.0,
  `@testing-library/jest-dom` 8.0.0, `@playwright/test` 1.66.1, `@typescript-eslint/*` 8.77.0,
  `@vitejs/plugin-react` 6.3.1, `prettier` 3.10.3, `tailwindcss`/`@tailwindcss/vite` 4.3.5,
  `eslint-config-prettier` 10.2.0, `@types/node` 24.19.5) and cleared all 11 npm audit
  vulnerabilities (0 remaining). Held versions: `eslint` 9.39.5 (`eslint-plugin-react` /
  `eslint-plugin-jsx-a11y`), `typescript` 6.0.3 (`@typescript-eslint` <6.1.0), `three` 0.187.0
  (`postprocessing` 6.39.6 caps at <0.188.0), `@types/node` ^24 (matches Node 24 LTS baseline).
- Finer-grained voxel visual rework shipped on `feat/visual-voxel-rework` (issue #43):
  introduced `VOXEL_SIZE = 0.25` and `TERRAIN_STEP = 0.5`, deterministic `VoxelGrid`
  builder with hidden-voxel culling and crevice AO (`src/utils/voxelBuilder.ts`),
  seeded terrain + foreground frozen lake basin (`src/utils/terrain.ts`), and discrete
  voxel builders (`src/utils/voxelModels.ts`) for cottages, conifers, bushes, Victorian
  street lights, octagonal launch pads, multi-voxel sky lanterns, wooden pier, snowmen,
  fence, and perimeter alpine pines. Visually verified and refined in browser (zero
  console errors, pad/tree clearance, clean glowing windows, balanced firework bloom).
- Voxel rocket favicon shipped (TASK016): the dangling `/vite.svg` reference that 404'd on the
  deployed site is replaced by a purpose-built icon set in `public/`, and a new regression test
  asserts that every asset reference in `index.html` actually resolves. See
  `memory/tasks/TASK016-voxel-rocket-favicon.md`.
- Latest dependency refresh is done (TASK015): all direct dependencies are on their
  2026-10-17 latest, Vitest is on 5.x, and the runtime baseline is Node 24 LTS
  (`engines.node >=24.15.0`, CI + deploy workflows on Node 24). No source changes were
  required; the full suite and a real-browser smoke test pass. See
  `memory/tasks/TASK015-upgrade-dependencies-2026-10.md`.
- Safari/WebKit renders the deployed scene but rocket explosions were
  invisible. Fixed by replacing the GPU-driven custom `ShaderMaterial` particle
  system with a CPU-simulated instanced mesh using `MeshBasicMaterial`
  (`instanceMatrix`/`instanceColor`) and compact draw counts. See
  `memory/tasks/TASK014-safari-fireworks-rendering.md`.
- Review follow-ups from the August dependency upgrade: soft shadows restored via VSM (three 0.185 deprecation), dead patch-package config removed, vestigial CDN import map removed. See `memory/tasks/TASK013-address-review-findings.md`.
- Remaining upstream item: `THREE.Clock` deprecation warning from `@react-three/fiber` internals (still present in 9.8.2, not fixable in this repo).
- Held versions: ESLint stays on 9.39.5 (latest 9.x) and TypeScript on 6.0.3 (latest 6.x) because the latest `eslint-plugin-react`/`eslint-plugin-jsx-a11y` and `@typescript-eslint` do not yet support ESLint 10 / TypeScript 7.
- Future work: revisit ESLint 10 and TypeScript 7 once plugin ecosystem support lands.

## Recent changes

- Added a voxel rocket favicon set in `public/` (`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `site.webmanifest`) plus `scripts/generate-favicons.mjs` to regenerate the PNGs, replacing the dangling `/vite.svg` reference that 404'd on the deployed site. `index.html` now also sets `theme-color`. New `tests/vitest/indexHtmlAssets.test.ts` guards every `index.html` asset reference and the manifest's relative icon paths.
- Dependency refresh (2026-10-17): `vitest`/`@vitest/coverage-v8` 4 → 5.0.5, `three` 0.186.1, `@react-three/fiber` 9.8.2, `@react-three/drei` 10.7.9, `@react-three/postprocessing` 3.2.0, `react`/`react-dom` 19.3.1, `vite` 8.3.4, `@vitejs/plugin-react` 6.1.2, `@typescript-eslint/*` 8.71.2, `jsdom` 30.1.3, `prettier` 3.9.10, `@playwright/test` 1.64.1, and the `@testing-library/*` trio. GitHub Actions bumped to latest majors (`checkout` v7, `setup-node` v7, `upload-pages-artifact` v5, `deploy-pages` v5). `npm audit fix` cleared 3 transitive advisories (0 vulnerabilities). No `src/` changes were needed.
- Runtime baseline moved to Node 24 LTS: `engines.node >=24.15.0` (the `jsdom` floor on the 24.x line), `ci.yml` and `deploy-pages.yml` on `node-version: '24'`, and `@types/node` on ^24 (types now match the runtime instead of targeting a newer Node).
- `SceneCanvas` uses VSM (`shadows="variance"`) to keep soft shadows under three 0.185+.
- Removed `patch-package`, `patches/three+0.182.0.patch`, and the `stats-gl` override; removed the inert CDN import map from `index.html`.
- Upgraded all direct dependencies to latest stable (2026-08-01): `three` 0.185.1, `@react-three/fiber` 9.7.0, `vite` 8.2.0, `vitest` 4.1.10, `jsdom` 30.0.1, `@testing-library/jest-dom` 7.0.0, `prettier` 3.9.6, `eslint` 9.39.5, `typescript` 6.0.3, and others.
- Applied `npm audit fix` (0 vulnerabilities), re-formatted `Snowfall.tsx` for Prettier 3.9.6, and aligned the `index.html` CDN import map with installed versions.
- Completed a real-browser smoke test (canvas + WebGL2 mounted, no console errors).
- Refreshed direct dependencies to the latest compatible versions available in March 2026, including Tailwind v4 tooling, Three.js, Vitest, JSDOM, TypeScript ESLint, and Node type definitions. Vite and `@vitejs/plugin-react` were intentionally held on their current compatible major because the latest Tailwind Vite plugin still peers only through Vite 7.
- Updated the lockfile with `npm install` and adjusted the `App` unit test mock so Suspense fallback assertions still pass under the newer Vitest/JSDOM stack.
- Core scene components are present in `src/` including `House`, `FireworksManager`, `SkyLantern`, and `Environment` (see `src/` for component implementations).
- Project uses TypeScript, Vite, R3F, and Vitest.
- Static voxel scenery now uses instanced meshes with shared geometry/material caching, and fireworks particles use pooling to avoid churn.
- Tailwind CSS is on v4 and now wired through the Vite plugin, using the v4 `@import "tailwindcss";` entrypoint in `src/index.css`.
- The 3D scene is now code-split and lazy-loaded (`SceneCanvas`), so initial HTML/CSS renders before heavy Three.js bundles.
- Added staged scene hydration (world, atmosphere, lanterns, fireworks, postprocessing) plus WebGL context loss handling and a lower initial DPR to reduce GPU pressure.
- Added SceneCanvas tests that exercise idle scheduling, WebGL context loss handling, and rocket add/remove behavior.
- Fireworks now uses a packed struct-of-arrays simulation (typed buffers) and writes matrices/colors directly into instanced attributes to minimize per-frame overhead and GC churn.
- Ice lake reflections use a fixed reflector resolution (`256`, decoupled from dynamic DPR) to prevent `MeshReflectorMaterial` FBO leaks during DPR changes.

## Next steps & immediate tasks

- Re-evaluate ESLint 10 / TypeScript 7 upgrade when `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, and `@typescript-eslint` add support.
- Follow-up (done 2026-10-17): dev-server port unified on **5173** in `vite.config.ts`, matching `README.md`, `AGENTS.md`, `playwright.config.ts`, and `tests/performance.spec.ts`. The repo's Playwright perf spec now runs end-to-end.
- Complete Memory Bank files and create `memory/tasks/TASK001-backfill-memory-bank.md` to track this work (in progress).
- Add a `memory/designs/` placeholder and capture any design decisions for the fireworks system.
- Added targeted unit tests for particle generator and rocket step logic; next: consider integration tests for the full `FireworksManager` rendering lifecycle.
- A minimal CI workflow was added at `.github/workflows/ci.yml` to run `lint`, `format:check`, `typecheck`, and `test` on PRs/pushes to `main`.

## Decisions & rationale

- Keep logic that affects behavior outside of rendering code so it’s easier to unit test and reason about (e.g., rocket lifecycle helpers and configuration objects).
- Prioritize small, testable increments for new features (e.g., new particle presets are configuration-driven).

## Open questions

- Should we add automated visual regression or smoke tests for the default scene preview? (low-priority, add as follow-up task)

---

_Update this file to reflect current work and immediate next actions._
