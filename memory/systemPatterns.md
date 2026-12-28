# System Patterns — Voxel New Years Celebration

This document captures the high-level architecture, component responsibilities, and recurring design patterns used in the codebase.

## High-level architecture

- **Frontend-only SPA** built with React 19, TypeScript, Tailwind CSS v4, and Vite 8.
- **Lazy-loaded, staged 3D hydration**: `App.tsx` renders the header (supporting `?greeting=` URL customization with strict sanitization) and lazy-loads `SceneCanvas.tsx`. `SceneCanvas` stages scene subsystems via `requestIdleCallback` (`SceneWorld` → `SceneAtmosphere` → `SceneLanterns` → `FireworksManager` → `ScenePostProcessing`) with idle chunk prefetching so initial paint stays fast.
- **Pure procedural & simulation layer (`src/utils/`)**: Voxel geometry generation (`voxelModels.ts` barrel re-exporting focused builders under `src/utils/models/`: `shared`, `house`, `foliage`, `props`, `terrainMesh`, `villageDetails`), terrain carving (`terrain.ts`), village layout generation (`villageLayout.ts`), firework ring-buffer simulation, rocket stepping, and GPU cache helpers are kept pure and decoupled from R3F components for deterministic unit testing. Canonical geometry/palette constants (`LAKE_*`, `COLORS.fireworks*`, `WORLD_OFFSET_Y`, `MAX_FRAME_DELTA`) are single-sourced in `src/constants.ts`.
- **Event-driven rocket store (`src/utils/rocketStore.ts`)**: Interactive clicks (`SceneInteraction`, `LaunchPad`) and periodic cottage chimney launches (`House`) push rockets to `rocketStore`, which `FireworksManager` subscribes to directly — preventing rocket state churn from re-rendering the wider scene tree.

## Key modules & responsibilities

- `App.tsx`
  - Manages HUD/share/greeting/audio/auto-rotate state, live-previews sanitized `?greeting=` in `<h1>` while keeping raw input spacing, emits re-keyed `aria-live="polite"` announcements, mounts `useKeyboardShortcuts` and `usePrefersReducedMotion`, and renders the Suspense fallback + lazy `SceneCanvas` + `Hud`.
- `components/Hud.tsx`, `utils/urlParams.ts`, `hooks/useKeyboardShortcuts.ts`, `hooks/usePrefersReducedMotion.ts`
  - Collapsible glassmorphic toolbar, Share & Greeting popover with clipboard fallback and Escape focus restoration, auto-fading hint pill (stacked above toolbar on mobile), single-sourced `sanitizeGreeting` / `?seed=` URL helpers, global keyboard shortcuts with editable/interactive guards, and `prefers-reduced-motion` subscription.
- `utils/soundEngine.ts`
  - Procedural Web Audio synthesizer (`muted = true` by default, lazy `AudioContext` on unmute), stereo-panned launches/bursts, ambient wind, throttling, `visibilitychange` ducking, and reference-counted panner cleanup across all active source nodes.
- `SceneCanvas.tsx`
  - Configures `<Canvas shadows="variance" dpr={1}>`, primary VSM shadow-casting moon `directionalLight`, fill lights, fog (`['#060716', 26, 58]`), staged hydration, `ShadowMapController` (static shadow baking with `autoUpdate = false`, one-shot `needsUpdate = true` on `onWorldReady`/layout/context restore), and `WebGLContextListener`.
  - Handles `tier: 'mega'` rocket launches as 3-rocket staggered fan salvos (`0ms`, `140ms`, `280ms`) with synchronous `pos.clone()`, `salvoTimersRef` cleanup on fire, `contextLost`, and unmount, and `document.hidden` guards.
  - On `webglcontextlost`, unmounts heavy subsystems (`DynamicResScaler`, `SceneAtmosphere`, `SceneLanterns`, `FireworksManager`, `ScenePostProcessing`) and displays a recovery overlay with a one-click Reload button; restores cleanly on `webglcontextrestored`.
- `SceneWorld.tsx`
  - Generates a collision-free procedural village layout via `generateVillageLayout(seed)` (`src/utils/villageLayout.ts`), signals `onWorldReady` after layout commit for shadow baking, mounts 3 curated warm village key `pointLight`s positioned via `computeVillageKeyLightPositions(layout)` (guaranteed finite and distinct), and renders `Ground` (`castShadow={false}`, `receiveShadow={true}`), `IceLake`, `StaticVillageProps` (3 batched instanced layers for details, street lights, trees, and bushes; lamp cores share `STREET_LAMP_MATERIAL_OPTIONS`), `ChimneySmoke`, `House`s, and `LaunchPad`s.
- `components/InstancedVoxels.tsx`, `components/TwinklingVoxels.tsx` & `utils/threeCache.ts`
  - All static voxel models share a single cached `BoxGeometry` and cached `MeshStandardMaterial` / `MeshBasicMaterial` instances.
  - `TwinklingVoxels` animates per-instance `DynamicDrawUsage` `instanceColor` shimmer without mutating shared geometry/materials, pausing when `document.hidden`.
  - `<instancedMesh dispose={null}>` protects shared geometry/materials from R3F's recursive disposal, while a `useEffect` cleanup explicitly calls `mesh.dispose()` to free per-mesh `instanceMatrix` / `instanceColor` GPU buffers on unmount or count changes.
- `components/FireworksManager.tsx` & `utils/fireworks.ts`
  - CPU-simulated instanced particle ring buffer (`MAX_PARTICLES = 8000`, `MAX_ROCKETS = 256`, `MAX_LIGHTS = 4`) using active-index compaction (`activeIndices`/`activePos`), `Float64Array` `startTime` for exact spawn-frame age, closed-form drag/gravity physics, thermal ember cooling (`applyCoolingColor`), festive shell generators (`peony`, `willow`, `double-ring`, `strobe`, `tier: 'mega'`), time-accumulator trails with lateral drift, a 4-slot decaying flash light pool, and the shared `getFireworksParticleMaterial()` (`MeshBasicMaterial`, `toneMapped: false`) for cross-browser / Safari WebKit compatibility under post-processing.
  - Short-circuits idle frames completely (skipping particle scans, flash updates, and GPU buffer uploads when no rockets, live particles, or active flashes exist) and tempers HDR brightness for high-luminance/white bursts via `getExplosionBrightness`.
- `components/IceLake.tsx`
  - Uses `@react-three/drei`'s `MeshReflectorMaterial` with a **fixed** `LAKE_REFLECT_RESOLUTION = 256` (decoupled from dynamic DPR) because `MeshReflectorMaterial` reallocates 4 HalfFloat render targets, a `DepthTexture`, and a `BlurPass` on `resolution` changes without disposing prior targets.
- `components/DynamicResScaler.tsx`
  - Measures FPS every 500 ms and adjusts DPR (`0.5`–`1.5`) via pure `computeDprStep` with 60 Hz recovery hysteresis (`fps >= 58` for 3 consecutive checks), `visibilitychange` resets, and `elapsed > 2000ms` stall discarding.
- `SceneAtmosphere.tsx`, `SceneLanterns.tsx`, `ScenePostProcessing.tsx`, `SceneControls.tsx`
  - Seamless 3D simplex-noise `AuroraSky`, rotated-square `Snowfall`, `Stars`, `Cloud`, 8 warm-palette `SkyLantern`s with smooth vertical fade bounds, `EffectComposer` (`enableNormalPass={false}`, `multisampling={0}`) + mipmap `Bloom`, and clamped `OrbitControls` (`maxDistance={44}`).

## Design patterns used

- **Procedural voxel builder (`src/utils/voxelBuilder.ts`)**: Deterministic `mulberry32` PRNG + `fbm2D` noise + sparse `VoxelGrid` with 6-neighbor hidden-voxel culling and baked crevice ambient occlusion.
- **Zero-allocation render loops**: Scratch `THREE.Object3D`, `THREE.Color`, and `THREE.Vector3` instances are memoized outside `useFrame` across `FireworksManager` and `ChimneySmoke`.
- **Explicit GPU lifecycle discipline**: Shared geometries/materials live in `threeCache.ts`; per-mesh instance buffers are explicitly disposed in `useEffect` cleanups; offscreen FBOs are never churned by DPR changes.

## Testability & Observability

- Pure logic (`voxelBuilder`, `voxelModels`, `terrain`, `villageLayout`, `fireworks`, `rocket`, `rocketStore`, `DynamicResScaler` math, `urlParams` / `App` greeting sanitization, `soundEngine`, `useKeyboardShortcuts`, `usePrefersReducedMotion`, `indexHtmlAssets`) is unit-tested in `tests/vitest/` (37 suites, 218 tests).
- `DynamicResScaler` exposes `window.__FPS__` for `tests/performance.spec.ts` (Playwright FPS baseline benchmark).

---

_Keep this file updated as architecture evolves and when major design decisions are made._
