# PHASE 02.2 CRITICAL FIX REPORT — Terrain Rendering & Collision Fix

**Date:** December 10, 2026  
**Project:** Himalayan Truck Simulator 3D (`himalayan-truck-simulator-3d@0.1.0`)  
**Scope:** Phase 02.2 — Critical Terrain Rendering & Collision Fix

---

## 1. Confirmed Root Causes

1. **Primary Root Cause — Invisible Ground Terrain (Shader Sampler Limit Exceeded)**:
   - Phase 02.1 added a 5th material layer (`mountain_gravel`), expanding `terrain.frag.glsl` to **15 custom `sampler2D` uniforms** (`5` materials × `3` maps: albedo, normal, roughness).
   - `THREE.ShaderLib.standard` (`MeshStandardMaterial`) also declares built-in `#ifdef`-guarded `sampler2D` uniforms (`directionalShadowMap`, etc.), pushing the compiled fragment shader past the WebGL 2 guaranteed minimum **`GL_MAX_TEXTURE_IMAGE_UNITS = 16`** on standard GPU/ANGLE drivers.
   - As a result, WebGL `gl.linkProgram()` rejected `TerrainMaterial`, causing Three.js to skip rendering ALL `99` terrain chunk meshes while physics colliders, the truck, Base Camp crates, sky dome, and 0-sampler `DistantMountainRing` continued running at ~60 FPS.
2. **Secondary Root Cause — Floating Distant Mountain Ring**:
   - `DistantMountainRing` previously started at `innerRadius = 1280 m` with inner elevation `~85–200 m` and no grounded skirt below `y = 0`, leaving an exposed underside gap when viewed across lower-elevation valleys or at reduced chunk distances.

---

## 2. Applied Fixes

### A. Packed Roughness Texture & 8-Sampler GLSL Budget ([terrain_roughness_pack.webp](public/assets/textures/terrain/terrain_roughness_pack.webp), [terrain.frag.glsl](src/shaders/terrain/terrain.frag.glsl), [TerrainMaterial.ts](src/world/terrain/TerrainMaterial.ts))
- Packed the 4 terrain roughness maps into a single `1024×1024` RGBA WebP (`R = grass`, `G = soil`, `B = gravel`, `A = rock`; `480.3 KB`).
- Reduced `terrain.frag.glsl` from **15** down to **8 custom `sampler2D` uniforms**:
  1. `uGrassAlbedo`
  2. `uSoilAlbedo`
  3. `uGravelAlbedo`
  4. `uRockAlbedo`
  5. `uSnowAlbedo`
  6. `uRoughnessPack`
  7. `uGroundNormal` (`alpine_grass_normal.webp`)
  8. `uRockNormal` (`himalayan_rock_normal.webp`, triplanar)
- Snow roughness is computed procedurally (`0.46 + 0.14 * tMicro`), and `uGroundNormal` samples cleanly at `farUv * 1.45` without mipmap-distorting UV mixing.
- Combined with `THREE.ShaderLib.standard` built-in samplers, total declared `sampler2D` count in the patched fragment shader is `14` (`<= 16` WebGL 2 hardware minimum).
- Added GPU capability fallback in `TerrainMaterial.create(..., maxFragmentTextures)`: if `renderer.webgl.capabilities.maxTextures < 12`, falls back cleanly to a solid green `MeshStandardMaterial({ color: 0x627c44, roughness: 0.9 })`.

### B. Grounded Distant Mountain Horizon Skirt ([DistantMountainRing.ts](src/world/terrain/DistantMountainRing.ts))
- Moved `innerRadius` inward to `1,020 m` (overlapping safely under outer playable chunks).
- Ring `0` (`r = 1020 m`) drops to `y = -180 m` as a deep solid skirt; Ring `1` (`r = 1130 m`) anchors beneath valley ground at `y = 35..55 m`; Rings `2..22` (`1130–7200 m`) rise organically into layered `480–1,350 m` Himalayan peaks with atmospheric horizon blending.

### C. Vehicle Grounding & Debug Alignment Telemetry ([GameEngine.ts](src/core/GameEngine.ts), [TerrainDebugPanel.tsx](src/components/TerrainDebugPanel.tsx), [engine.ts](src/types/engine.ts), [GameplayScreen.tsx](src/screens/GameplayScreen.tsx))
- Updated Base Camp vehicle spawn clearance to `validateSpawnPoint(baseCamp.x, baseCamp.z + 6, 1.05)` so tires rest cleanly on the `76 m` valley plateau without floating.
- Added `vehicleX`, `vehicleY`, `vehicleZ`, and `terrainHeightAtVehicle` to `EngineTelemetry` and displayed `VEH POS` + `GND @ VEH` inside `TerrainDebugPanel`.

---

## 3. Modified & Created Files

### Created Files
- `public/assets/textures/terrain/terrain_roughness_pack.webp` (`1024×1024` RGBA WebP, `480.3 KB`)
- `src/__tests__/terrainShader.test.ts` (GLSL sampler budget, CCW `+Y` triangle winding, bounding box/sphere, and `DistantMountainRing` grounding tests)
- `PHASE_02_2_CRITICAL_FIX_REPORT.md`

### Modified Files
- `public/assets/textures/terrain/LICENSES.md`
- `src/shaders/terrain/terrain.frag.glsl`
- `src/world/terrain/TerrainMaterial.ts`
- `src/world/terrain/TerrainManager.ts`
- `src/world/terrain/DistantMountainRing.ts`
- `src/types/engine.ts`
- `src/core/GameEngine.ts`
- `src/screens/GameplayScreen.tsx`
- `src/components/TerrainDebugPanel.tsx`

---

## 4. Executed Testing & Build Results

| Verification Check | Command | Result | Details |
| --- | --- | --- | --- |
| Formatting | `npm run format` | **PASSED** | All source & config files formatted |
| TypeScript Strict Check | `npm run typecheck` | **PASSED** | `tsc --noEmit`: `0` errors |
| Linting | `npm run lint` | **PASSED** | `eslint .`: `0` errors, `0` warnings |
| Shader & Winding Tests | `npm run test` (`terrainShader.test.ts`) | **PASSED (3/3)** | Verified `8` custom samplers (`14` total declared `<= 16`), upward `+Y` CCW triangle winding on every surface triangle, valid finite chunk `boundingBox`/`boundingSphere`, and `DistantMountainRing` `minY <= -100` |
| Terrain & Physics Tests | `npm run test` (`terrainSystem`, `terrainCollision`, `physicsWorld`, `engineCore`) | **PASSED (17/17)** | All `20/20` tests across `5` test files passed in `556 ms` |
| Production Build | `npm run build` | **PASSED** | Vite `8.4.2` transformed `107` modules in `375 ms` (`GameplayScreen`: `117.20 kB` / `33.55 kB` gzip) |
| Live Browser Screenshots & FPS | `npm run preview` + `browser` subagent | **NOT EXECUTED** | `chrome_devtools` MCP could not connect because Chrome remote debugging (`C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) is not active |

---

## 5. Performance Measurements & Remaining Limitations

- **Headless Automated Suite**: `5` test files, `20` tests passed in `556 ms`; production build completed in `375 ms`.
- **Live Browser FPS & Screenshots**: Not measured in this session due to missing Chrome `DevToolsActivePort` connection. Please launch `npm run dev` (or enable `chrome://inspect/#remote-debugging` in Chrome) to visually confirm the restored textured terrain, grounded truck, and distant mountains in the live browser viewport.
