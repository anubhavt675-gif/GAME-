# PHASE 05 — REALISTIC INDIAN CARGO TRUCK MODEL INTEGRATION COMPLETION REPORT

**Project:** Himalayan Truck Simulator 3D  
**Phase:** 05 — Realistic Indian Cargo Truck Model Integration  
**Date:** 2026-12-10  
**Vehicle Model:** Shivalik 1618 6×4 Indian Heavy Cargo Truck (`indian-cargo-truck`)

---

## 1. Executive Summary

Phase 05 replaces the temporary primitive box vehicle in `TruckController.ts` with a multi-LOD, hierarchically rigged, CC0 1.0 Indian 6×4 heavy cargo truck GLB package (`4.93 MB` total) integrated cleanly into the existing Three.js rendering engine, Rapier WebAssembly physics world, `ResourceManager`, multi-angle `CameraManager`, `QualityManager` presets, and Phase 03 continuous mountain road network. All existing Phase 01–03.2 systems—including Main Menu UI, procedural terrain, continuous 7.94 km highway, 500 m Visual Test Zone, and physics determinism—remain intact and passing (`9 / 9` test suites, `32 / 32` tests).

---

## 2. Truck Model Provenance, Licensing & Asset Limitation Note

- **Asset Provenance & License Limitation**: Automated external downloads from Sketchfab require interactive user sessions or licensed commercial export bundles; additionally, commercial-game rips and editorial-only vehicle models are prohibited for CrazyGames web distribution. To satisfy commercial browser-distribution rules with exact wheel origins, right-hand-drive geometry, LOD tiers, and zero unauthorized branding, a bespoke original 6×4 Indian heavy cargo truck (`Shivalik 1618`) was constructed in glTF 2.0 binary format under **CC0 1.0 Public Domain**, incorporating CC0 Poly Haven surface PBR texture references (`rusty_metal_04`, `fabric_pattern_07`) blended with original decorative Indian truck art, rubber radial tread maps, and backlit RHD gauge clusters.
- **License File**: `public/assets/vehicles/indian-cargo-truck/license.txt`
- **External Artist GLB Drop-In Support**: Any externally acquired artist GLB (oriented `-Z` forward, `+Y` up, `1 unit = 1 m`) can replace `public/assets/vehicles/indian-cargo-truck/truck.glb` without modifying engine code by updating `normalization` (`scale`, `rotationY`, `offset`) and `nodeAliases` inside `public/assets/vehicles/indian-cargo-truck/model-config.json`. `TruckModelLoader.ts` automatically merges `model-config.json` overrides on load.

---

## 3. Asset Inventory, Polygon Budgets, Dimensions & Textures

### 3.1 GLB Meshes & Polygon Counts (Directly Verified from Binary Headers & Accessors)

| Asset File (`public/assets/vehicles/indian-cargo-truck/`) | Preset Tier / Role | Triangles | File Size | Bounding Dimensions (`W × H × L`) | Ground Contact (`minY..maxY`) |
| --- | --- | --- | --- | --- | --- |
| `truck.glb` | `HIGH` / `ULTRA` Exterior | `43,312` | `2,142.1 KB` | `2.78 m × 3.47 m × 8.76 m` (mirrors/bumpers incl.; chassis `2.48 m × 8.44 m`) | `-0.007 m .. 3.460 m` |
| `lod/truck_med.glb` | `MEDIUM` Exterior | `17,756` | `1,236.1 KB` | `2.78 m × 3.47 m × 8.40 m` | `-0.007 m .. 3.460 m` |
| `lod/truck_low.glb` | `LOW` Exterior | `7,636` | `768.0 KB` | `2.78 m × 3.46 m × 8.40 m` | `0.000 m .. 3.458 m` |
| `lod/truck_interior.glb` | Lazy RHD Cabin Interior | `2,996` | `550.4 KB` | `2.14 m × 1.41 m × 1.32 m` | `1.370 m .. 2.780 m` |

- **Total Vehicle Asset Package Size** (`public/assets/vehicles/indian-cargo-truck/` including all 4 GLBs, 17 `.webp` texture maps, `model-config.json`, `license.txt`): **`4.93 MB`** (well under the `< 10 MB` budget).

### 3.2 Texture Inventory (`public/assets/vehicles/indian-cargo-truck/textures/`)

All 17 `.webp` maps (`512×512`) are stored locally and embedded in the GLBs with explicit `SRGBColorSpace` on albedo/emissive maps and `NoColorSpace` on normal/ORM maps enforced in `TruckMaterialManager.ts`:

- Cabin Livery & Wear (`saffron-orange #D8621E`, `crimson #9E2A22`, `cream #E6D6B8`, `mahogany #4A2C1D` + geometric folk trim): `cab_paint_albedo.webp` (`19.5 KB`), `cab_paint_normal.webp` (`27.4 KB`), `cab_paint_orm.webp` (`35.7 KB`)
- Corrugated Timber/Steel Cargo Panels: `cargo_body_albedo.webp` (`6.4 KB`), `cargo_body_normal.webp` (`27.4 KB`), `cargo_body_orm.webp` (`35.7 KB`)
- Olive-Brown Tarpaulin Canvas: `tarpaulin_albedo.webp` (`17.3 KB`), `tarpaulin_normal.webp` (`70.4 KB`), `tarpaulin_orm.webp` (`42.9 KB`)
- Radial Heavy-Duty Tyres: `tire_albedo.webp` (`5.6 KB`), `tire_normal.webp` (`9.3 KB`), `tire_orm.webp` (`2.4 KB`)
- Weathered Chassis Steel: `chassis_albedo.webp` (`2.1 KB`), `chassis_normal.webp` (`27.4 KB`), `chassis_orm.webp` (`3.1 KB`)
- RHD Gauge Cluster & Interior Trim: `interior_albedo.webp` (`7.4 KB`), `interior_emissive.webp` (`4.9 KB`)

---

## 4. Model Hierarchy & Component Architecture

### 4.1 GLTF Scene Node Hierarchy

```text
TruckRoot
  Chassis            (twin ladder rails, crossmembers, axles/diffs, leaf springs, fuel tank, mudguards, spare tyre)
  Cabin              (contoured hood, slatted grille, steel bumper, twin-pane windshield, wipers, doors, roof headboard, snorkel)
  CargoBody          (timber/steel deck, ribbed sideboards, tailgate, sagging arched tarpaulin, criss-cross lash ropes, underrun bar)
  Interior           (lazy-loaded mount -> truck_interior.glb: InteriorCabin + SteeringWheel at RHD [+0.58, 2.08, -2.50])
  FrontLeftWheel     ([-1.06, 0.52, -2.55], single steer tyre + 10-lug hub, wrapped in SteerPivot)
  FrontRightWheel    ([+1.06, 0.52, -2.55], single steer tyre + 10-lug hub, wrapped in SteerPivot)
  MiddleLeftWheel    ([-1.02, 0.52, +1.35], dual tandem tyres + planetary hub)
  MiddleRightWheel   ([+1.02, 0.52, +1.35], dual tandem tyres + planetary hub)
  RearLeftWheel      ([-1.02, 0.52, +2.75], dual tandem tyres + planetary hub)
  RearRightWheel     ([+1.02, 0.52, +2.75], dual tandem tyres + planetary hub)
  Mirrors            (West-Coast C-brackets + reflective mirror glass)
  Headlights         (Headlight lenses + roof amber marker lamps)
  BrakeLights        (Rear tail/brake lenses + white reverse lenses)
  Indicators         (Front & rear left/right amber turn lenses)
  Exhaust            (Vertical stack, perforated heat shield, muffler)
  CameraAnchors      (Cam_Cockpit, Cam_Chase, Cam_ChaseLook, Cam_Hood, Cam_FrontCinematic, Cam_Side, Cam_Reverse)
```

### 4.2 Created & Modified Code Modules

- `src/core/ResourceManager.ts`: Registered `MeshoptDecoder` on `GLTFLoader` alongside Draco & KTX2 decoders; added real `onProgress(ratio)` streaming progress callback on `loadGLTF`.
- `src/vehicles/VehicleConfig.ts` & `src/physics/VehiclePhysics.ts`: Preserved `TEMP_TEST_TRUCK_CONFIG` backward compatibility and added optional `colliderHeight` + `visualOffsetY` so `TemporaryBoxVehiclePhysics` keeps a low stable collider center of mass (`colliderHeight = 2.40 m`, `visualOffsetY = -1.20 m`) with GLB tyre bottoms (`y = 0.00`) flush on road geometry.
- `src/vehicles/TruckConfig.ts`: Defined `INDIAN_CARGO_TRUCK_SPEC` (`6,800 kg`, `wheelRadius: 0.52 m`, `2.48 m × 3.48 m × 8.44 m`), `DEFAULT_TRUCK_MODEL_CONFIG`, node aliases, camera anchors, and LOD resolver (`LOW` -> `truck_low.glb`, `MEDIUM` -> `truck_med.glb`, `HIGH`/`ULTRA` -> `truck.glb`).
- `src/vehicles/TruckAttachmentPoints.ts`: Resolves local `CameraAnchors`, wheel hubs, exhaust tip, and tow hitch with offset correction (`visualOffsetY`).
- `src/vehicles/TruckMaterialManager.ts`: Configures PBR roughness/metalness/glass transparency, enforces `SRGBColorSpace` vs `NoColorSpace`, scales anisotropic filtering and shadow casting per quality preset.
- `src/vehicles/TruckLighting.ts`: Drives headlights (`KeyL`), brake lights (`Space`/`KeyS`), automatic reverse white lamps (`signedSpeedMs < -0.2`), left/right indicators (`[` / `]`), hazards (`KeyH`), and a lightweight non-shadow-casting forward fill `SpotLight` on `HIGH`/`ULTRA`.
- `src/vehicles/TruckWheelAnimator.ts`: Wraps front wheel nodes in steering pivots (`±0.42 rad`), spins all 6 wheel assemblies synchronized with `signedSpeedMs / wheelRadius`, and rotates the RHD `SteeringWheel`.
- `src/vehicles/TruckModelLoader.ts`, `src/vehicles/TruckModel.ts`, `src/vehicles/TruckVisualController.ts`: Handles async GLB loading, `model-config.json` resolution, instance material cloning without corrupting shared `ResourceManager` texture caches, lazy `truck_interior.glb` loading (on `'cockpit'` camera or `ULTRA` preset), dynamic LOD swaps, and fallback emergency recovery rig if a fetch fails.
- `src/vehicles/TruckController.ts` & `src/vehicles/VehicleManager.ts`: Removed `buildTemporaryBoxTruckMesh()` completely and integrated `TruckVisualController`.
- `src/types/engine.ts`, `src/rendering/CameraManager.ts`, `src/core/GameEngine.ts`, `src/components/HudOverlay.tsx`: Added multi-angle camera modes (`chase`, `cockpit`, `hood`, `front`, `side`, `reverse`, `orbit`, `inspector`), tuned `8.44 m` truck chase offset (`distance: 13.8 m`, mouse-wheel adjustable `9.5..20.0 m`), skipped ground clamping during interior `'cockpit'` view, integrated vehicle spawn/reset/LOD switching, and documented lighting hotkeys in the HUD.
- `src/__tests__/truckModel.test.ts`: Added automated verification of GLB headers, dimensions, poly budgets, hierarchy, wheel/steering animations, lighting states, presets, camera anchors, and Rapier road physics.

---

## 5. Verification, Testing & Limitations

### 5.1 Automated Checks & Unit/Integration Tests
- **TypeScript (`npm run typecheck`)**: Passed (`0` errors)
- **ESLint (`npm run lint`)**: Passed (`0` errors)
- **Vitest (`npm run test`)**: **9 / 9 test files passed, 32 / 32 tests passed**:
  - `src/__tests__/engineCore.test.ts` (9 tests)
  - `src/__tests__/terrainShader.test.ts` (3 tests)
  - `src/__tests__/terrainSystem.test.ts` (5 tests)
  - `src/__tests__/physicsWorld.test.ts` (1 test)
  - `src/__tests__/terrainCollision.test.ts` (2 tests)
  - `src/__tests__/truckModel.test.ts` (3 tests) — GLB package validation & dimensions, 6-wheel/steering/lighting/material/camera synchronization, Rapier road spawning (`|tyreBottom - roadY| < 0.15 m`), smooth forward driving (`> 4.5 m` traveled, `> 4.0 m/s`), and reset (`< 0.05 m`)
  - `src/__tests__/visualTestZone.test.ts` (4 tests)
  - `src/__tests__/roadCollision.test.ts` (2 tests)
  - `src/__tests__/roadSystem.test.ts` (3 tests)
- **Production Build (`npm run build`)**: Passed (`132` modules transformed in `1.44s`).

### 5.2 Live Browser Verification & Known Limitations
- **Chrome DevTools Connection Limitation**: Starting `npm run preview -- --port 4173 --strictPort` succeeded, and Chrome DevTools MCP (`list_pages`) was attempted to capture live gameplay screenshots (`front three-quarter`, `rear three-quarter`, `side`, `cabin interior`, `HUD stats`) and measure live FPS/GPU frame times across presets. Connection failed with:
  `Could not find DevToolsActivePort for chrome at C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`.
  Accordingly, no live WebGL screenshots or live in-browser FPS metrics are claimed in this report.
- **Physics Scope (Expected for Phase 05)**: Vehicle locomotion currently continues using `TemporaryBoxVehiclePhysics` as specified; multi-axle suspension raycasts, drivetrain torque curves, gearbox ratios, and heavy cargo mass-shift physics are deferred to Phase 06. Wheel attachment coordinates and radii (`0.52 m`) are exported cleanly in `TruckConfig.ts` and `TruckAttachmentPoints.ts` for direct Phase 06 consumption.

---

## 6. Phase 06 Readiness

The codebase, 6-wheel visual rig, right-hand-drive interior, lighting controller, camera anchors, and Phase 03 road collision system are cleanly decoupled and tested (`9 / 9` Vitest suites passing), providing a ready foundation for **Phase 06 — Heavy Vehicle Suspension, Gearbox & Mountain Driving Physics**.
