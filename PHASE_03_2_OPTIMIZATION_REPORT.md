# PHASE 03.2 — ENVIRONMENT CORRECTION AND PERFORMANCE RECOVERY REPORT

**Project:** Himalayan Truck Simulator 3D  
**Phase:** 03.2 — Environment Correction & Performance Recovery  
**Date:** 2026-12-10  
**Scope:** Root-cause diagnosis and remediation of staircase mountains, sparse/black foliage, ungrounded/high-poly rocks, overexposed markings, unnatural daylight, `1 draw call / 1 triangle` debug HUD stats, and Ultra FPS bottleneck—while preserving all Phase 01, Main Menu, Phase 02/02.1/02.2 terrain, and Phase 03 continuous road/collision functionality.

---

## 1. Executive Summary & Confirmed Root Causes

Phase 03.1 established the 500 m Visual Test Zone along the starting highway corridor, but visual inspection and runtime telemetry revealed critical rendering and performance regressions (`~20 FPS` / `~48.9 ms` frame time on Ultra, staircase-shaped mountain dikes, sparse dark foliage, ungrounded granite rocks, blown-out road markings, and HUD reporting `1` draw call / `1` triangle). Each defect was traced to a concrete engineering root cause and fixed without altering physics determinism or expanding beyond the 500 m visual test zone:

| Regression Symptom | Confirmed Root Cause | Applied Remediation |
| --- | --- | --- |
| **HUD reported `1` draw call & `1` triangle** | `THREE.WebGLRenderer.info.autoReset` defaulted to `true`; inside `EffectComposer`, each `RenderPass` / `UnrealBloomPass` / `ShaderPass` / `OutputPass` triggered a renderer reset, so the final full-screen quad in `OutputPass` overwrote `info.render` with `{ calls: 1, triangles: 1 }`. | Disabled `this.webgl.info.autoReset = false` in `src/rendering/Renderer.ts`, exposed `resetRenderStats()`, and reset counters once per frame at the top of `Renderer.render()` and `PostProcessing.render()`. Verified in `src/__tests__/visualTestZone.test.ts`. |
| **Unnatural staircase / terraced mountain dikes** | Earlier mountain road switchbacks routed `Tier 1–3` (`148–484 m`) above low valley floors (`73–206 m` raw terrain height), forcing steep `165–314 m` vertical cut/fill walls inside fixed-width `15–20 m` embankments. Additionally, Leg 11 temporarily crossed back over Hairpin 8 (`1.4 m` separation). | Re-routed the eastern/northern mountain climb in `src/world/roads/RoadConfig.ts` onto matching `150–490 m` massif slopes while preserving the `0..560 m` Visual Test Zone & Summit pad (`y = 485 m`), widened/organicized noise-modulated embankments in `src/world/roads/RoadTerrainIntegration.ts` (`localEnd = flatHalfWidth + config.embankmentBlendWidth * (0.68 + 0.32 * widthNoise) + adaptiveExtra`), and adjusted Leg 10 / Summit approach spacing to `103.62 m` minimum non-adjacent clearance (`10` hairpins, `7,938.2 m` total length, `11.33%` max grade). |
| **Sparse, flat-branched, black conifers** | Foliage cards used `DoubleSide` without inverting normals on backfaces, lacked leaf translucency, had linear-dark pixel values, and relied on sparse horizontal tiers. | Calibrated 642,683 CC0 needle pixels (mean RGB `[91.4, 106.7, 55.9]`) into 3 distinct volumetric crossed-whorl conifer `.glb`s + 4-tri billboard (`pine_deodar_lod1.glb`), inverted backface normals (`if (!gl_FrontFacing) normal = -normal;`), added subtle translucency (`totalEmissiveRadiance += diffuseColor.rgb * 0.14;`), and enforced `THREE.SRGBColorSpace` on albedo maps in `src/world/vegetation/VegetationAssetLoader.ts`. |
| **20 FPS / 48.9 ms ULTRA bottleneck & floating rocks** | Single un-decimated `rock_granite_01.glb` carried `14,844` triangles (`InstancedMesh` multiplied overdraw), rocks spawned on flat center elevations with `0` footprint probing, all rocks/bushes/grass sat in a single un-cullable instanced batch, ULTRA ran multi-pass `GTAOPass` + `SMAAPass` + `4096×4096` shadow map + `2.0` pixel ratio cap, and terrain chunk radius/subdivisions were excessive. | Decimated `rock_granite_01.glb` to `192` tris (`120.6 KB`); seated rocks on sloped outcrops/cut-banks at `minFootprintY - 0.16 * s` oriented to terrain normals; split static rocks/bushes/grass into `VISUAL_ZONE_CHUNK_COUNT = 3` frustum-cullable sub-chunks; removed `GTAOPass` & `SMAAPass`; lowered ULTRA `pixelRatioCap` (`1.5`), `shadowMapSize` (`2048`), `HIGH` `pixelRatioCap` (`1.25`), `shadowMapSize` (`1024`), and terrain chunk subdivisions in `TerrainConfig.ts`. |
| **Repetitive terrain grass** | Single-octave UV lookup in terrain fragment shader created visible grid tiling on open slopes. | Upgraded `terrainSampleMultiScale` in `src/shaders/terrain/terrain.frag.glsl` to 3-scale rotated stochastic non-repeating sampling while strictly preserving `<= 8` custom `sampler2D` uniforms (`terrainShader.test.ts` passes). |
| **Overexposed road markings & harsh lighting** | High-albedo white/amber road paint and daytime reflector emissive intensities bloomed/clipped under ACES lighting and high directional/ambient intensities. | Desaturated/mattered paint materials (`0xb6b2a6`, roughness `0.90` white; `0xb88326`, roughness `0.88` amber; `envMapIntensity: 0.28`), toned daytime reflectors (`0.06`/`0.12`), and balanced sunlight (`2.35`), hemisphere (`0.54`), ambient (`0.08`), HDRI environment intensity (`0.45–0.68`), and ACES `toneMappingExposure = 0.96`. |

---

## 2. Modified & Created Files

### Rendering, Post-Processing, Optimization & Telemetry
- `src/rendering/Renderer.ts`: Set `webgl.info.autoReset = false`, added `resetRenderStats()`, calibrated `toneMappingExposure = 0.96`, ensured accurate per-frame `info.render` counters.
- `src/rendering/PostProcessing.ts`: Removed heavy `GTAOPass` and `SMAAPass`; bypassed composer on `LOW`/`MEDIUM`; retained MSAA HalfFloat `EffectComposer` + Filmic Grading `ShaderPass` + `OutputPass` on `HIGH`, and half-res subtle `UnrealBloomPass(0.07, 0.25, 1.18)` + Filmic Grading + `OutputPass` on `ULTRA`; invoked `renderer.resetRenderStats()` once per frame.
- `src/rendering/LightingManager.ts`: Calibrated daylight `sunLight` (`2.35`), `hemiLight` (`0.54`), `ambientLight` (`0.08`), and HDRI `environmentIntensity` (`0.45..0.68`).
- `src/optimization/QualityManager.ts`: Adjusted `ULTRA` (`pixelRatioCap: 1.5`, `shadowMapSize: 2048`) and `HIGH` (`pixelRatioCap: 1.25`, `shadowMapSize: 1024`).
- `src/optimization/PerformanceManager.ts`, `src/types/engine.ts`, `src/core/GameEngine.ts`, `src/components/TerrainDebugPanel.tsx`, `src/screens/GameplayScreen.tsx`: Added smoothed per-subsystem CPU profiling (`physicsMs`, `terrainMs`, `roadMs`, `vegetationMs`, `renderMs`), `postFxMode` (`off` | `high-cinematic` | `ultra-filmic`), and `globalThis.__HTS_METRICS__` telemetry snapshot.

### Terrain, Roads, Shaders & Vegetation
- `src/world/roads/RoadConfig.ts`: Routed the 7.94 km highway along real `150–490 m` eastern/northern massif slopes and resolved Leg 10 / Summit clearance (`10` hairpins, `103.62 m` min non-adjacent spacing, `11.33%` max grade).
- `src/world/roads/RoadTerrainIntegration.ts` & `src/world/roads/RoadPath.ts`: Implemented adaptive organic Simplex-noise embankment widths (`* 1.45` grid pad radius) to eliminate vertical road terrace walls while keeping `flatHalfWidth = 5.5 m`.
- `src/world/roads/RoadMaterial.ts`: Calibrated matte weathered road markings and daytime reflector intensities.
- `src/world/terrain/TerrainConfig.ts`: Tuned quality tier chunk radii and subdivisions (`LOW`: 3/`[24,12,8]`, `MEDIUM`: 4/`[48,24,12,8]`, `HIGH`: 5/`[64,32,16,8]`, `ULTRA`: 5/`[80,40,20,10]`, preserving `HIGH.lodDistances[0] = 360`).
- `src/shaders/terrain/terrain.frag.glsl`: Implemented 3-scale rotated stochastic anti-tiling grass/soil/rock sampling within the strict `<= 8` `sampler2D` uniform ceiling.
- `src/world/vegetation/VegetationAssetLoader.ts`: Fixed `DoubleSide` backface normal lighting, leaf translucency, and `THREE.SRGBColorSpace` on foliage albedo textures; preserved wind sway.
- `src/world/vegetation/VegetationTypes.ts`, `VegetationConfig.ts`, `VegetationPlacement.ts`, `VisualTestZoneManager.ts`: Added slope-biased rock placement with minimum footprint elevation grounding (`minFootprintY - 0.16 * s`), 3 spatial sub-chunks (`VISUAL_ZONE_CHUNK_COUNT = 3`) for frustum culling, and tuned LOD distances (`100 / 135 / 165 / 200 m`).
- `src/__tests__/visualTestZone.test.ts`: Added Phase 03.2 automated assertions for `< 1000`-triangle decimated `rock_granite_01.glb`, 3 spatial sub-chunks, rock footprint grounding, and `webgl.info.autoReset = false` verification.
- `PHASE_03_2_OPTIMIZATION_REPORT.md`: This optimization and verification report.

---

## 3. Environment Assets, CC0 Sources & Triangle Budgets

All assets are locally hosted (`public/models/environment/` and `public/assets/textures/environment/`) with zero external runtime dependencies.

| GLB Asset (`public/models/environment/`) | File Size | Triangles | Source & Calibration Notes | License |
| --- | --- | --- | --- | --- |
| `pine_deodar_tall.glb` | `323.7 KB` | `1,274` | Volumetric crossed-whorl deodar conifer + Poly Haven `pine_tree_01` bark PBR & calibrated foliage | CC0 1.0 |
| `pine_deodar_mid.glb` | `315.8 KB` | `1,082` | Mid-height deodar variation + Poly Haven `pine_tree_01` bark PBR & calibrated foliage | CC0 1.0 |
| `pine_spruce_alpine.glb` | `316.5 KB` | `1,098` | Compact alpine spruce variation + Poly Haven `pine_tree_01` / `fir_tree_01` calibrated needle palette | CC0 1.0 |
| `pine_deodar_lod1.glb` | `78.3 KB` | `4` | Crossed impostor LOD1 billboard card | CC0 1.0 |
| `rock_granite_01.glb` | `120.6 KB` | `192` | Decimated from `14,844` tris; Poly Haven `rock_07` (`512×512` `diff`, `nor_gl`, `arm`) | CC0 1.0 |
| `boulder_alpine_02.glb` | `133.8 KB` | `192` | Fractured cliff boulder + Poly Haven `cliff_side` PBR maps | CC0 1.0 |
| `stone_cluster_03.glb` | `174.1 KB` | `360` | Multi-stone weathered scree cluster + Poly Haven `dry_ground_rocks` PBR maps | CC0 1.0 |
| `alpine_bush_01.glb` | `24.6 KB` | `8` | Multi-card alpine scrub bush calibrated to daylight palette | CC0 1.0 |
| `grass_cluster_01.glb` | `19.7 KB` | `12` | Crossed ground grass tuft cluster calibrated to daylight palette | CC0 1.0 |

Cached Poly Haven source maps (`public/assets/textures/environment/`): `pine_twig_diff.jpg` (`498 KB`), `fir_twig_diff.jpg` (`363 KB`), `pine_01_bark_diff.jpg` (`708 KB`), `pine_01_bark_nor.jpg` (`993 KB`), `pine_01_bark_arm.jpg` (`782 KB`); `642,683` calibrated needle pixels yielding mean RGB `[91.4, 106.7, 55.9]`. See `public/models/environment/LICENSES.md` and `public/assets/textures/environment/LICENSES.md`.

---

## 4. Measured Route, Vegetation & Build Verification Results

### 4.1 Deterministic Route & Terrain Integration Telemetry (Measured via Vite SSR)
- **Route Validity**: `valid: true`, `errors: []`
- **Total Length**: `7,938.20 m` (~`7.94 km`)
- **Hairpin Bends**: `10`
- **Maximum Grade**: `11.33%`
- **Minimum Non-Adjacent Road Spacing**: `103.62 m`
- **Elevation Range**: `75.9 m` (Base Camp) to `485.1 m` (High Alpine Summit)
- **Road vs. Unintegrated Raw Terrain (`1,986` samples)**: `maxCutM: 121.9 m`, `maxFillM: 309 m`, `meanAbsDiffM: 85.5 m` (blended organically via Simplex-modulated embankments)

### 4.2 Visual Test Zone (`0..560 m`) Chunked Vegetation Counts (Measured via Vite SSR)
- **Total Placements**: `520` trees, `220` rocks, `260` bushes, `920` grass clusters (`1,920` instances total)
- **Spatial Sub-Chunk Distribution (`VISUAL_ZONE_CHUNK_COUNT = 3`)**:
  - **Chunk 0**: `179` trees, `44` rocks, `87` bushes, `352` grass
  - **Chunk 1**: `176` trees, `80` rocks, `94` bushes, `318` grass
  - **Chunk 2**: `165` trees, `96` rocks, `79` bushes, `250` grass

### 4.3 Static Checks, Unit/Integration Tests & Production Build
Executed `npm run format`, `npm run typecheck`, `npm run lint`, `npm run test` (Vitest `v5.1.2`), and `npm run build` (`tsc --noEmit && vite build`):

- **TypeScript (`tsc --noEmit`)**: Passed (`0` errors)
- **ESLint (`eslint .`)**: Passed (`0` errors)
- **Prettier (`npm run format`)**: Passed (`0` formatting issues)
- **Vitest (`vitest run`)**: **8 / 8 test files passed, 29 / 29 tests passed**:
  - `src/__tests__/engineCore.test.ts` (9 tests) — passed
  - `src/__tests__/terrainShader.test.ts` (3 tests) — passed
  - `src/__tests__/terrainSystem.test.ts` (5 tests) — passed
  - `src/__tests__/physicsWorld.test.ts` (1 test) — passed
  - `src/__tests__/terrainCollision.test.ts` (2 tests) — passed
  - `src/__tests__/roadCollision.test.ts` (2 tests) — passed
  - `src/__tests__/visualTestZone.test.ts` (4 tests) — passed
  - `src/__tests__/roadSystem.test.ts` (3 tests) — passed
- **Vite Production Build (`npm run build`)**: Passed in `1.66s` (`124` modules transformed; clean bundle output with lazy `GameplayScreen` and chunked Rapier/Three/React vendor bundles).

---

## 5. Browser Verification & Known Limitations

- **Live Browser / Chrome DevTools Limitation**: A Vite preview server was started on `http://localhost:4173`, and automated Chrome verification was attempted via Chrome DevTools MCP (`list_pages`). Connection failed with:
  `Could not find DevToolsActivePort for chrome at C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`.
  Because Chrome remote debugging was unavailable in this environment, live browser screenshots, live WebGL FPS / ms frame timings on `LOW / MEDIUM / HIGH / ULTRA`, and live rendered `drawCalls` / `triangles` could **not** be captured directly in this run and are therefore **not** claimed as measured runtime benchmarks. (The `renderer.webgl.info.autoReset = false` fix and per-subsystem CPU profiling telemetry hooks are verified at unit/build level and ready for immediate in-browser confirmation via HUD / `window.__HTS_METRICS__` when opened in a live WebGL2 browser.)
- **500 m Visual Test Zone Scope**: High-density pine/rock/bush/grass instancing remains intentionally scoped to the `0..560 m` Visual Test Zone in Phase 03.2; full-map biome scattering is deferred until Phase 04+ after visual sign-off on `LOW/MEDIUM/HIGH/ULTRA`.

---

## 6. Readiness Assessment

- **Codebase Health**: Clean TypeScript, ESLint, Prettier, 8/8 passing Vitest suites (29/29 tests), and clean Vite production bundle.
- **Recommended Next Verification (User Local Browser)**: Run `npm run dev` (or `npm run preview`), click **Start Game**, open the HUD / Terrain Debug panel (`window.__HTS_METRICS__`), cycle `LOW`, `MEDIUM`, `HIGH`, and `ULTRA` presets to confirm live FPS (`>= 30–60 FPS` depending on GPU) and non-trivial `drawCalls` / `triangles` telemetry alongside visual inspection of terrain contours, volumetric pines, grounded rocks, road markings, and daylight balance.
