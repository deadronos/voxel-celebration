# Voxel Celebration 🎆

**Voxel Celebration** is an interactive 3D voxel-style New Year's celebration diorama built with **React 19**, **TypeScript**, and **Three.js** (via React Three Fiber).

**Live demo:** <https://deadronos.github.io/voxel-celebration/>

The scene features a cozy, fine-grained snowy voxel village (`VOXEL_SIZE = 0.25`) that organically randomizes its layout on each visit, complete with a reflective frozen lake, wooden pier, snowmen, rising chimney smoke, seamless 3D aurora borealis, snowfall, floating warm sky lanterns, and interactive fireworks.

![Voxel Celebration Screenshot](./image.png)

---

## Highlights ✅

- **Procedural voxel winter village**: Timber-and-plaster cottages with snow roofs and glowing windows, festive conifer pines, Victorian streetlamps, octagonal firework launch pads, cobblestone paths, wooden pier, snowmen, and rising chimney smoke — organically placed per visit with collision-free layout generation (`src/utils/villageLayout.ts`).
- **Interactive & automatic fireworks**: Click anywhere on the ground (clean click-vs-drag detection) to launch festive rockets, click glowing launch pads (with pointer cursor feedback) for mega-rocket salvos, press `Space` / `F` for quick launches or grand finales, or watch cottages periodically fire rockets from their chimneys — with burst, sphere, and ring shapes plus luminance-aware HDR bloom.
- **Minimal HUD & shareable URLs**: Collapsible glassmorphic bottom-right control dock (Grand Finale, New Village, Share & Greeting, Auto-Rotate, Reset Camera, Audio, Collapse) with an auto-fading interaction hint, live-previewed sanitized `?greeting=` editing, shareable deterministic `?seed=` URLs, and clipboard copy with fallback.
- **Procedural Web Audio SFX**: Muted by default with lazy `AudioContext` creation on unmute, stereo-panned rocket whistles, booms, crackles, ambient wind, throttling, reference-counted node cleanup, and tab-visibility ducking (`src/utils/soundEngine.ts`).
- **Accessibility & reduced motion**: Full keyboard shortcuts (`Space`, `F`, `R`, `N`, `M`, `H`/`?`, `Esc`), `aria-live` status announcements, `role="img"` canvas landmark, and `prefers-reduced-motion` support (pausing default auto-rotate, slowing snowfall/stars/clouds, dampening flashes/flicker, lengthening chimney delays, and disabling UI transitions).
- **Performance & WebGL stability**:
  - Code-split `SceneCanvas` with staged idle hydration and background chunk prefetching.
  - Shared `BoxGeometry` and cached materials (`src/utils/threeCache.ts`), 6-neighbor hidden-voxel culling + baked crevice AO (`src/utils/voxelBuilder.ts`), and explicit `InstancedMesh` GPU buffer disposal.
  - Curated village lighting budget + capped dynamic firework lights + zero-allocation ring-buffer particle simulation with idle short-circuiting.
  - Adaptive DPR scaling (`DynamicResScaler`) with 60 Hz recovery hysteresis, tab-visibility stall guards, fixed-resolution lake reflector (preventing FBO VRAM leaks), and WebGL context-loss recovery overlay.

---

## Tech stack 🔧

- **UI & 3D**: React 19, TypeScript 6, Three.js (`0.187.x`), `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing` (Bloom), Tailwind CSS v4
- **Build & Dev**: Vite 8
- **Testing & Quality**: Vitest 5 (37 unit test suites), Playwright (`tests/performance.spec.ts`), ESLint 9, Prettier 3

---

## Quick start ⚡

**Prerequisites:** Node.js 24 LTS (`>=24.15.0`, enforced by `engines.node`)

1. Install dependencies:

```bash
npm install
```

2. Run the dev server:

```bash
npm run dev
# then open http://localhost:5173
```

3. Build & preview:

```bash
npm run build
npm run preview
```

4. Tests, linting, typechecking & formatting:

```bash
npm test
npm run lint
npm run typecheck
npm run format:check
```

---

## Project layout 📁

```text
voxel-celebration/
├── public/                        # Voxel rocket favicon set & site.webmanifest
├── src/
│   ├── App.tsx                    # Entry UI, live greeting preview, HUD state, shortcuts, a11y live region
│   ├── SceneCanvas.tsx            # R3F Canvas, smooth reveal, staged idle hydration, WebGL context-loss handling
│   ├── SceneWorld.tsx             # Seeded village layout, curated warm key lights, world composition
│   ├── SceneAtmosphere.tsx        # AuroraSky, Snowfall, Stars, Cloud
│   ├── SceneLanterns.tsx          # 8 floating warm sky lanterns
│   ├── SceneControls.tsx          # OrbitControls (clamped zoom, camera reset & auto-rotate)
│   ├── ScenePostProcessing.tsx    # EffectComposer (multisampling=0) + mipmap Bloom
│   ├── constants.ts               # Color palettes, VOXEL_SIZE, TERRAIN_STEP, default camera framing
│   ├── hooks/                     # useKeyboardShortcuts, usePrefersReducedMotion
│   ├── components/                # R3F & UI components (Hud, House, Environment, IceLake, LaunchPad,
│   │                              # FireworksManager, ChimneySmoke, SkyLantern, AuroraSky,
│   │                              # Snowfall, InstancedVoxels, VoxelModel, DynamicResScaler,
│   │                              # SceneInteraction)
│   └── utils/                     # Pure logic & procedural builders (voxelBuilder, voxelModels
│                                  # barrel + models/, terrain, villageLayout, fireworks, rocket,
│                                  # rocketStore, soundEngine, urlParams, threeCache)
├── tests/
│   ├── vitest/                    # Unit & R3F component test suites
│   └── performance.spec.ts        # Playwright FPS baseline benchmark
├── memory/                        # Project memory bank (context, patterns, designs, tasks, progress)
└── .github/workflows/             # CI (ci.yml) & GitHub Pages deploy (deploy-pages.yml)
```

---

## Development notes 💡

- Pure procedural builders and simulation helpers live in `src/utils/` so they stay deterministic and fast to unit test outside WebGL.
- Prefer instancing (`InstancedVoxels`), shared geometry/materials (`src/utils/threeCache.ts`), and zero per-frame allocations inside `useFrame`.
- When adding `InstancedMesh` components with `dispose={null}`, explicitly call `mesh.dispose()` in a `useEffect` cleanup so GPU instance buffers are freed without disposing shared geometry/materials.
- Keep `IceLake`'s `MeshReflectorMaterial` `resolution` fixed (do not bind it to dynamic DPR) to avoid reallocating and leaking offscreen render targets.

---

## Deployment 🚀

- `.github/workflows/deploy-pages.yml` builds the site on Node 24 via `npm run build`, uploads `dist/` with `actions/upload-pages-artifact@v5`, and deploys with `actions/deploy-pages@v5`.
- Deployments trigger automatically when a tag matching `v*` (e.g. `v0.0.9`) is pushed.
- Production builds use base `'/voxel-celebration/'` (dev server uses `'/'`), serving at `https://deadronos.github.io/voxel-celebration/`.

---

## Contributing 🤝

1. Open an issue describing the feature or bug.
2. Create a PR with a clear description and add/update tests in `tests/vitest/`.
3. Ensure `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`, and `npm run build` pass locally before requesting review.

> Note: `.github/workflows/ci.yml` runs `lint`, `format:check`, `typecheck`, `test`, and `build` automatically on pull requests and pushes to `main`.

4. Update `memory/` for architectural decisions or major milestones.

---

## License & credits

See `LICENSE` (if present) for license details. Inspired by voxel art and real-time WebGL fireworks simulations.
