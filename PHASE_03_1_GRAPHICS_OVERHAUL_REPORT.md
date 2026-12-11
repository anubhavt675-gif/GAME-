# PHASE 03.1 COMPLETION REPORT — PHOTOREALISTIC GRAPHICS OVERHAUL

**Project:** Himalayan Truck Simulator 3D  
**Phase:** Phase 03.1 — Photorealistic Graphics Overhaul  
**Status:** Implemented & Automated Tests / Production Build Passing (`28/28` tests, `0` TS/ESLint errors; live Chrome screenshot verification blocked by host Chrome DevTools MCP environment)

---

## 1. Technical Graphics Audit (Root Causes Identified Before Overhaul)

1. **Synthetic Procedural Terrain & Road Textures:** Phase 02/03 used synthetic FFT-noise terrain/asphalt maps that lacked genuine photogrammetry surface microstructure, natural rock cleavage grain, and crisp ambient occlusion inside crevices.
2. **Zero Indirect IBL Lighting (`scene.environment` unset):** Metallic parts, gravel shoulders, rock escarpments, and asphalt specular response relied exclusively on direct directional sunlight + uniform high-intensity `HemisphereLight`/`AmbientLight` (`1.35` / `0.42`), washing out contrast and flattening shadows.
3. **Under-detailed Terrain Close-up Normals:** `terrain.frag.glsl` previously sampled only `farUv` ground normals regardless of distance, leaving close-range terrain beside the road soft and uniform.
4. **Barren Foothill Scale:** Without instanced 3D pine conifers, photogrammetry boulders, scrub bushes, and roadside grass clusters, the 7.48 km highway lacked foreground spatial scale cues.
5. **Minimal Post-Processing & Grounding:** `PostProcessing.ts` previously held only `RenderPass` + `OutputPass` (unused by `HIGH`), while the temporary box vehicle had no radial contact AO shadow beneath its wheels when shadows were reduced/off.
6. **Camera Composition:** Chase camera (`66°` FOV, `12 m` look-ahead) aimed downward with less emphasis on surrounding mountain peaks and approaching highway curves.

---

## 2. CC0 Asset Sources & Local Licensing

All new HDRI, photogrammetry PBR textures, botanical sprites, and binary `.glb` models were fetched from **CC0 1.0 Public Domain** Poly Haven sources or authored locally with zero external runtime hotlinking:

| Category | Local Path(s) | Origin & Derivation | Size | License |
| --- | --- | --- | --- | --- |
| HDRI Environment | `public/environments/himalayan_daylight_1k.hdr` | Poly Haven `drakensberg_solitary_mountain_puresky` (`1k` HDR) | `1,055 KB` | CC0 1.0 |
| Terrain Grass PBR | `public/assets/textures/terrain/alpine_grass_*.webp` | Poly Haven `aerial_grass_rock` (`Diffuse + AO`, `nor_gl`, `Rough`, `1024×1024`) | WebP | CC0 1.0 |
| Terrain Soil PBR | `public/assets/textures/terrain/mountain_soil_*.webp` | Poly Haven `forest_floor` (`Diffuse + AO`, `nor_gl`, `Rough`, `1024×1024`) | WebP | CC0 1.0 |
| Terrain Gravel PBR | `public/assets/textures/terrain/mountain_gravel_*.webp` | Poly Haven `dry_ground_rocks` (`Diffuse + AO`, `nor_gl`, `Rough`, `1024×1024`) | WebP | CC0 1.0 |
| Terrain Rock PBR | `public/assets/textures/terrain/himalayan_rock_*.webp` | Poly Haven `cliff_side` (`Diffuse + AO`, `nor_gl`, `Rough`, `1024×1024`) | WebP | CC0 1.0 |
| Terrain Snow PBR | `public/assets/textures/terrain/alpine_snow_*.webp` | Poly Haven `snow_02` (`Diffuse + AO`, `nor_gl`, `Rough`, `1024×1024`) | WebP | CC0 1.0 |
| Road Asphalt PBR | `public/assets/textures/roads/asphalt_*.webp` | Poly Haven `asphalt_02` + tire wear sheen & outer shoulder dust (`1024×1024`) | WebP | CC0 1.0 |
| Road Shoulder PBR | `public/assets/textures/roads/road_shoulder_*.webp` | Poly Haven `dry_ground_rocks` (`512×512`) | WebP | CC0 1.0 |
| Pine Bark & Foliage | `public/assets/textures/environment/*` | Poly Haven `pine_bark` (`512×512`) + botanical needle frond / LOD1 / grass / bush maps | WebP | CC0 1.0 |
| Photogrammetry Granite | `public/models/environment/rock_granite_01.glb` | Poly Haven `rock_07` 1k mesh + normal/diffuse/ARM repacked into `.glb` | `454.8 KB` | CC0 1.0 |
| Fractured Cliff Boulder | `public/models/environment/boulder_alpine_02.glb` | Sculpted cleavage boulder + Poly Haven `cliff_side` PBR | `136.7 KB` | CC0 1.0 |
| Scree Stone Cluster | `public/models/environment/stone_cluster_03.glb` | 3-stone weathered scree formation + `dry_ground_rocks` PBR | `188.0 KB` | CC0 1.0 |
| Himalayan Conifers | `pine_deodar_tall.glb`, `pine_deodar_mid.glb`, `pine_spruce_alpine.glb` | Curved bark trunk + tiered multi-whorl drooping needle frond geometry (non-cone) | `255.6–259.9 KB` | CC0 1.0 |
| Pine LOD1 Impostor | `public/models/environment/pine_deodar_lod1.glb` | Crossed vertical billboard card for distant conifer LOD (`> 155–235 m`) | `57.7 KB` | Original / CC0 |
| Bushes & Grass Tufts | `alpine_bush_01.glb`, `grass_cluster_01.glb` | Multi-card alpha-cutout scrub bushes & bent volumetric grass clusters | `22.7 KB` / `12.5 KB` | Original / CC0 |

Attribution files created/updated in:
- `public/environments/LICENSES.md`
- `public/assets/textures/terrain/LICENSES.md`
- `public/assets/textures/roads/LICENSES.md`
- `public/assets/textures/environment/LICENSES.md`
- `public/models/environment/LICENSES.md`

---

## 3. Polished 500 m Visual Test Zone Architecture (`src/world/vegetation/`)

Per Phase 03.1 scope discipline, environmental asset instancing is intentionally scoped to the **500 m Visual Test Zone** along the starting road corridor (`roadStartM: 0` to `roadEndM: 560`, `±225 m` lateral range from Base Camp through curved foothills toward Hairpin #1) before expanding world-wide.

### Modules Implemented
- `src/world/vegetation/VegetationTypes.ts`
- `src/world/vegetation/VegetationConfig.ts`
- `src/world/vegetation/VegetationPlacement.ts`
- `src/world/vegetation/VegetationAssetLoader.ts`
- `src/world/vegetation/VisualTestZoneManager.ts`
- `src/world/vegetation/index.ts` (preserving `IVegetationSystem` interface)

### Exact Verified Placement Counts (`DEFAULT_VISUAL_TEST_ZONE_CONFIG`, Seed `20260714`)
Total generated `ULTRA` pool: **`2,050` deterministic instances** (all verified strictly clear of asphalt and gravel shoulders):
- **Trees (`540` total)**: `pine_deodar_tall` (`191`), `pine_deodar_mid` (`190`), `pine_spruce_alpine` (`159`) — seated at `groundY - 0.22 m` with `>= 10.0 m` road-center clearance (`>= 4.5 m` past shoulder)
- **Rocks & Stones (`250` total)**: `rock_granite_01` (`77`), `boulder_alpine_02` (`87`), `stone_cluster_03` (`86`) — seated with `>= 7.1 m` road-center clearance
- **Alpine Bushes (`280` total)**: `alpine_bush_01` (`280`)
- **Roadside Grass Tufts (`980` total)**: `grass_cluster_01` (`980`) — seated with `>= 5.85 m` road-center clearance (`>= 0.35 m` outside shoulder edge)

### Optimization & Preset Scaling
- All batches render via `THREE.InstancedMesh` with per-instance color tinting (`setColorAt`), tight bounding spheres, frustum culling, vertex shader wind sway (`uWindTime`), and automatic LOD0 3D pine -> LOD1 billboard impostor swapping beyond quality-configured distances (`120 m` LOW, `155 m` MEDIUM, `190 m` HIGH, `235 m` ULTRA).
- Preset capacity scaling:
  - `LOW`: `110` trees, `65` rocks, `70` bushes, `180` grass (`425` max), tree/rock shadows off, post-processing off
  - `MEDIUM`: `240` trees, `130` rocks, `140` bushes, `420` grass (`930` max), shadow maps on, post-processing off
  - `HIGH`: `390` trees, `195` rocks, `210` bushes, `720` grass (`1,515` max), `UnrealBloomPass` + Filmic Grading + `SMAAPass` + `OutputPass`
  - `ULTRA`: `540` trees, `250` rocks, `280` bushes, `980` grass (`2,050` max), adds `GTAOPass` (`samples: 8`, `blendIntensity: 0.42`)

---

## 4. Rendering, Shader, Sky, Lighting, Post-FX & Camera Upgrades

- **Terrain PBR Shader (`src/shaders/terrain/terrain.frag.glsl`)**: Preserved the strict `<= 8` custom `sampler2D` limit (`terrainShader.test.ts` verified passing) while upgrading near/far ground normal detail blending, near/far triplanar rock detail normals + rock crevice shading, micro-AO modulation, and alpine haze matching.
- **Rayleigh + Mie Sky & Distant Horizon (`src/rendering/SceneManager.ts`, `src/world/terrain/DistantMountainRing.ts`)**: Upgraded sky shader to directional Rayleigh/Mie atmospheric scattering with warm solar horizon halo + two-layer sunlit cumulus & high cirrus cloud banks matching `FogExp2(0xc4daec, 0.00021)` and distant alpine silhouettes.
- **HDRI PMREM IBL & Lighting (`src/core/ResourceManager.ts`, `src/rendering/LightingManager.ts`, `src/rendering/Renderer.ts`)**:
  - `ResourceManager` loads `/environments/himalayan_daylight_1k.hdr` via `RGBELoader` + `PMREMGenerator` (tracking `WebGLRenderTarget` for leak-free disposal), attaches `KTX2Loader` onto `GLTFLoader` (`attachKTX2`), and provides a procedural sky IBL fallback (`createProceduralEnvironmentMap`).
  - `LightingManager` sets raking late-morning sun `(0.68, 0.44, 0.58)` (`intensity: 3.05`), calibrated `HemisphereLight`/`AmbientLight` (`0.58` / `0.14`) so HDRI shadows retain natural depth, quality-scaled shadow frustum extents (`70 / 95 / 120 m`), and `scene.environmentIntensity` (`0.68–0.96`).
  - `Renderer` calibrates ACES Filmic `toneMappingExposure = 1.04`.
- **Grounded Vehicle Contact Shadow (`src/vehicles/TruckController.ts`)**: Added soft radial AO plane beneath the truck chassis so wheels ground cleanly on asphalt across all presets.
- **Configurable Post-Processing (`src/rendering/PostProcessing.ts`, `src/optimization/QualityManager.ts`)**: `LOW`/`MEDIUM` bypass composer for integrated-GPU frame rates; `HIGH` enables half-float `EffectComposer` with subtle `UnrealBloomPass(strength: 0.14, threshold: 0.94)`, `ShaderPass` filmic contrast/vignette grading, `SMAAPass`, and `OutputPass`; `ULTRA` adds `GTAOPass` with graceful fallback.
- **Third-Person Camera (`src/rendering/CameraManager.ts`)**: Refined framing (`58°` base FOV rising subtly to `62.5°` with speed, `distance: 10.4`, `height: 3.35`, `lookAheadDistance: 24.0`, `lookAheadHeight: 2.75`) plus `Test Zone` inspector teleport in `TerrainDebugPanel.tsx` / `GameEngine.ts`.

---

## 5. Verification Results (Executed After Final Implementation)

- **Prettier (`npm run format`)**: Exited `0`.
- **TypeScript (`npm run typecheck`)**: Exited `0` — zero strict type errors.
- **ESLint (`npm run lint`)**: Exited `0` — zero errors, zero warnings.
- **Vitest Suite (`npm run test`)**: **8 test files passed (8), 28 tests passed (28)** in `2.36 s`:
  - `src/__tests__/engineCore.test.ts` (`9 tests`)
  - `src/__tests__/terrainShader.test.ts` (`3 tests` — verifies custom terrain shader `<= 8` `sampler2D` limit)
  - `src/__tests__/terrainSystem.test.ts` (`5 tests`)
  - `src/__tests__/physicsWorld.test.ts` (`1 test`)
  - `src/__tests__/terrainCollision.test.ts` (`2 tests`)
  - `src/__tests__/roadSystem.test.ts` (`3 tests`)
  - `src/__tests__/roadCollision.test.ts` (`2 tests`)
  - `src/__tests__/visualTestZone.test.ts` (`3 tests` — verifies valid local `#?RADIANCE` HDRI header, all 9 valid binary `glTF 2.0` `.glb` files `< 600 KB`, deterministic `VegetationPlacement`, strict road/shoulder clearances, ground seating alignment, and preset monotonicity)
- **Production Build (`npm run build`)**: **130 modules transformed in `717 ms`**:
  - `dist/assets/TerrainWorker-C6xhljM7.js`: `26.46 kB`
  - `dist/assets/GameplayScreen-PwWJ5wT9.js`: `180.65 kB` (`gzip: 52.40 kB`)
  - `dist/assets/vendor-three-DOAI41BO.js`: `808.24 kB` (`gzip: 236.14 kB`)
  - `dist/assets/vendor-rapier-fydst1je.js`: `4,332.81 kB` (`gzip: 1,669.29 kB`)

---

## 6. Known Limitations & Visual Verification Status

- **Live Browser Screenshot & FPS Capture Unavailable in Host Sandbox:** `npm run preview -- --port 4173 --strictPort` served locally, and the `browser` verification subagent was invoked, but Chrome DevTools MCP failed to attach (`Could not find DevToolsActivePort for chrome at C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`). Therefore, live desktop screenshots, runtime FPS, and live visual preset comparisons must be verified manually in Chrome via `npm run preview` / `npm run dev` before expanding the Visual Test Zone to the full `7.48 km` map.
- **GLB Texture Encoding & Scoped Density:** The 9 `.glb` environment models use compact embedded JPEG/PNG textures (`12.5 KB`–`454.8 KB`) loaded via Three.js `GLTFLoader` (with `KTX2Loader` pre-attached for future Basis/KTX2 foliage atlases); full-map forest streaming (`chunks 0..21` beyond the `0..560 m` showcase corridor) remains intentionally gated until live visual review.
