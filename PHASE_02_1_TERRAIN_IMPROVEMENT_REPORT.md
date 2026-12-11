# PHASE 02.1 TERRAIN IMPROVEMENT REPORT — Himalayan Truck Simulator 3D

**Date:** December 10, 2026  
**Project:** Himalayan Truck Simulator 3D (`himalayan-truck-simulator-3d@0.1.0`)  
**Scope:** Phase 02.1 — Realistic Mountain Terrain Overhaul

---

## 1. Root Causes Identified in Initial Phase 02 Terrain

Inspecting the initial Phase 02 heightmap, shader, lighting, and camera configuration revealed five specific root causes behind the canyon-like appearance, dark shadows, repetitive textures, and enclosed spawn view:

1. **Artificial Canyon & Steep Spawn Walls**: `baseCamp` previously forced `targetElevation = 85m` inside a narrow `92m` blend ring (`blendRadius: 150 - flatRadius: 58`) surrounded by `~380m` ridges, while `queryCorridorInfo()` carved a narrow trench straight through surrounding peaks.
2. **Excessively High Spatial Frequencies**: `ridgeFrequency: 0.00095` and sharp cusp exponents produced steep walls everywhere rather than broad `1.2–2.2 km` Himalayan massifs with gradual foothills.
3. **Dark Terrain Albedo & Harsh Self-Shadows**: Low linear reflectance in initial grass/rock textures, weak hemisphere (`0.9`) and ambient (`0.22`) fill lights, exposure `1.05`, and `chunk.mesh.castShadow = true` produced dark shadow bands across slopes.
4. **Single-Scale Tiling & Missing Horizon Ring**: Distant chunks ended abruptly at `viewRadiusChunks` with no far mountain silhouette ring, and terrain textures lacked close-vs-far multi-scale blending + gravel transition layers.
5. **Narrow Chase Camera**: `60°` FOV aimed steeply downward at `(0, 1.35, 0)` hid distant peaks and lacked terrain collision clamping.

---

## 2. Implemented Terrain & Environment Improvements

### A. Mountain Geometry & Open Starting Valley ([TerrainConfig.ts](src/world/terrain/TerrainConfig.ts), [HeightmapGenerator.ts](src/world/terrain/HeightmapGenerator.ts))
- Broadened noise spatial scales (`warpFrequency: 0.00032`, `continentFrequency: 0.00024`, `ridgeFrequency: 0.00048`, `valleyFrequency: 0.00034`) and blended rolling hill FBM (`hillNoise`) with softened ridged multifractal (`Math.pow(1 - |n|, 1.65)`).
- Added `computeMainValleyMask(x, z)`: sculpts an organic sweeping alpine valley (`~460–780m` wide floor + gradual `~540m` foothill rise) passing through **Base Camp `(0, 0) @ 76m`** (`flatRadius: 68m`, `blendRadius: 260m`) and opening northward (`-Z`) toward layered peaks.
- Removed narrow road-trench carving from `sampleHeight` (`corridorBlendWidth: 0`), preserving `corridorPoints` purely for surface classification and Phase 03 road alignment.
- Preserved `4,096 × 4,096 m` playable world (`0–800 m` elevation), `256 × 256 m` chunk grid, 4-edge skirts, and exact Rapier column-major `collisionHeights[ix * collDim + iz]`.

### B. Upgraded PBR Terrain Textures & Triplanar Shader ([terrain.frag.glsl](src/shaders/terrain/terrain.frag.glsl), [TerrainMaterial.ts](src/world/terrain/TerrainMaterial.ts), [TerrainChunk.ts](src/world/terrain/TerrainChunk.ts))
- Regenerated brighter, higher-reflectance `1024×1024` seamless periodic WebP textures (`alpine_grass`, `mountain_soil`, `himalayan_rock`, `alpine_snow`) and added a 5th **`mountain_gravel`** PBR set (`15` maps total, `2,559,140` bytes / `~2.44 MB`; documented in [LICENSES.md](public/assets/textures/terrain/LICENSES.md)).
- Upgraded `terrain.frag.glsl` with dual-scale near/far texture sampling (`0.095` close detail fading out over `45–190m` + rotated `0.026` landscape scale), macro landscape breakup, 6 geological surface blends (meadow grass, golden dry grass, dark mountain soil, gravel scree, world-space triplanar granite rock on steep slopes, and upper-peak snow), plus blue-gray aerial perspective haze (`550–3200m`).
- Disabled chunk shadow casting (`chunk.mesh.castShadow = false`, keeping `receiveShadow = true`) to remove dark self-shadow artifacts and save GPU shadow-pass cost.

### C. Distant Mountain Horizon Ring ([DistantMountainRing.ts](src/world/terrain/DistantMountainRing.ts), [TerrainManager.ts](src/world/terrain/TerrainManager.ts))
- Added a single annular 3D terrain mesh spanning `1,280 m` to `7,200 m` (`128 × 20` grid, **1 draw call**, zero Rapier physics overhead) with seeded ridged Himalayan peaks (`550–1,450 m`) and custom atmospheric horizon haze shader blending seamlessly into the sky.

### D. Natural Daylight, Procedural Cloud Sky & Third-Person Camera ([Renderer.ts](src/rendering/Renderer.ts), [LightingManager.ts](src/rendering/LightingManager.ts), [SceneManager.ts](src/rendering/SceneManager.ts), [CameraManager.ts](src/rendering/CameraManager.ts), [GameEngine.ts](src/core/GameEngine.ts))
- Raised `toneMappingExposure` to `1.20` (ACES Filmic); boosted daylight sun (`0xfff6e8`, intensity `3.05`), bright alpine sky/meadow hemisphere light (`0xb8d9fa` / `0x7c8470`, intensity `1.35`), and ambient fill (`0.42`).
- Expanded sky dome to `9,000 m` with lightweight 4-octave procedural FBM daylight cumulus clouds, crisp cerulean-to-horizon gradient, and gentle `FogExp2` (`0xcce0f0`, base density `0.00024`).
- Updated chase camera (`FOV: 66°`, `far: 11000 m`, `chaseDistance: 11.4 m`, `chaseHeight: 3.7 m`, `lookAhead: 12.0 m`) with **terrain collision clamping** (`groundY + 1.85 m`) so the camera frames the open valley and peaks without clipping underground.

---

## 3. Executed Testing & Build Results

| Check | Status | Details |
| --- | --- | --- |
| `npm run format` | **PASSED** | Prettier formatted all source & config files cleanly |
| `npm run typecheck` | **PASSED** | `tsc --noEmit` with strict mode: `0` errors |
| `npm run lint` | **PASSED** | `eslint .`: `0` errors, `0` warnings |
| `npm run test` (`terrainSystem.test.ts`) | **PASSED (5/5)** | Verified deterministic seeds, `100×100m+` flat Base Camp (`76m`), `< 26°` gentle slopes across `r = 90..260m` (no canyon walls), clear north valley sightline (`< 145m` for `z = -120..-340`), realistic peak/valley distribution (`> 92%` `< 55°`), zero chunk edge seams (`< 1e-5`), `TerrainSampler`, `TerrainLOD`, and `DistantMountainRing` |
| `npm run test` (`terrainCollision.test.ts`) | **PASSED (2/2)** | Verified Rapier WASM heightfield alignment via `world.castRay` (`< 0.05m` at vertices, `< 1.5m` mid-cell) and Base Camp vehicle spawn + driving without falling through |
| `npm run test` (`engineCore.test.ts`, `physicsWorld.test.ts`) | **PASSED (10/10)** | All Phase 01 core engine & physics tests pass |
| `npm run build` | **PASSED** | Vite `8.4.2` transformed `107` modules in `488 ms` (`GameplayScreen`: `117.26 kB` / `33.82 kB` gzip; `TerrainWorker`: `13.82 kB`) |
| Live Chrome Screenshots & Live FPS | **NOT EXECUTED** | `chrome_devtools` MCP could not connect because Chrome remote debugging (`C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) was unavailable |

---

## 4. Known Limitations

1. **Live Browser Screenshots & FPS Pending**: Automated Chrome screenshots (ground-level spawn, aerial view, preset comparisons) and live browser FPS telemetry could not be captured because Chrome remote debugging (`DevToolsActivePort`) was not active in this environment. Visually verify locally via `npm run dev` before starting Phase 03.
2. **Scope Boundaries Preserved**: Final mountain asphalt roads, guardrails, pine forests, detailed Indian truck models, traffic, missions, and weather simulation remain reserved for Phase 03+.
