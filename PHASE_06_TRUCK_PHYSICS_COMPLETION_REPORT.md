# PHASE 06 — ADVANCED TRUCK PHYSICS AND DRIVING SIMULATION COMPLETION REPORT

**Project:** Himalayan Truck Simulator 3D  
**Phase:** 06 — Advanced Truck Physics & Driving Simulation  
**Date:** 2026-12-10  
**Physics Engine:** Rapier.js (`@dimforge/rapier3d-compat` v0.21.0 WASM)

---

## 1. Implementation Summary

Phase 06 replaces the temporary kinematic box movement in `TruckController.ts` with a full, modular 6-wheel raycast suspension, diesel drivetrain, cargo mass/inertia, surface friction, fuel, and numeric damage simulation built cleanly over Rapier (`@dimforge/rapier3d-compat` v0.21.0) at a fixed `60 Hz` (`1/60 s`) timestep while keeping React decoupled behind `10 Hz` telemetry ticks and preserving all Phase 01–05 functionality (Main Menu, Three.js WebGL2 engine, procedural mountains, 7.94 km road network, 500 m Visual Test Zone, Indian 6×4 cargo truck model, cameras, presets, inspector, pause/resume, and reset).

---

## 2. Vehicle Physics Architecture

The vehicle simulation lives under `src/physics/vehicle/` with zero runtime dependencies on React:

- `VehiclePhysicsConfig.ts`: Centralized configuration (`DEFAULT_TRUCK_PHYSICS_CONFIG`, `SURFACE_PROPERTIES`, `CARGO_PRESETS`, `DEFAULT_DRIVING_OPTIONS`, `TruckDrivingOptions`).
- `TruckPhysics.ts`: Master `IVehiclePhysics` coordinator owning the compound Rapier rigid body (`chassisHalfExtents: [1.15, 0.5, 4.05]` lower frame + zero-density upper cab/cargo box `upperHalfExtents: [1.1, 1.0, 3.7]`), fixed-step 6-wheel raycasts (`world.castRayAndGetNormal`), zero-allocation scratch vectors/typed arrays (`Float64Array`), impulse application at tyre contact points, and telemetry synchronization. Detailed GLB truck meshes are never used as dynamic triangle-mesh colliders.
- `EngineSimulation.ts`: Virtual diesel engine curve (`600..2500 RPM`), idle control (`750 RPM`), `135 kW` power cap, engine braking (`150 Nm`), damage scaling, fuel shutoff, and optional engine stall (`< 380 RPM`).
- `TransmissionSystem.ts`: 6-speed forward (`[4.8, 3.0, 1.95, 1.35, 1.0, 0.76]`) + Reverse (`5.2`) + Neutral gearbox (`finalDrive: 5.2`, `0.55 s` shift delay) supporting default **Automatic** (with anti-hunting hill-climb upshift check) and optional **Manual** (`Q` / `T`) modes with over-rev protection.
- `SuspensionSystem.ts`: Independent 6-wheel spring/damper solver (`maxLengthM: 0.7 m`, `referenceSagM: 0.15 m`, compression ratio `0.38`, rebound ratio `0.55`, bump-stop multiplier `3.5`) outputting normalized compression and visual wheel vertical travel offsets (`offsetY`).
- `SteeringSystem.ts`: Speed-sensitive steering limit (`0.52 rad` slow down to `0.05 rad` high speed via lateral acceleration bound `5.0 m/s^2`), gradual steering rate (`0.9 rad/s`), and self-centering return (`1.3 rad/s`).
- `BrakingSystem.ts`: Progressive service brakes (`62,000 N`), parking handbrake (`42,000 N`), `1.4 s` hill-start hold assistance on steep slopes, and optional ABS slip modulation (`absSlipLimit: 0.2`).
- `WheelPhysics.ts`: Combined longitudinal + lateral friction-circle tyre solver across 5 defined surfaces with rollover lateral cap (`0.62 g` when traction assist is enabled) and weather-hook multiplier (`gripMultiplier`).
- `TractionSystem.ts`: Angular velocity clamp (`2.2 rad/s` max) and automatic flip/out-of-world detection triggering clean road checkpoint recovery (`recoverVehicleToNearestRoad()`).
- `CargoWeightSystem.ts`: Computes realistic payload mass, raised centre of mass height, fuel multiplier, and scaled roll/pitch/yaw principal inertias for `empty`, `light`, `medium`, and `heavy` presets without altering truck visual dimensions.
- `FuelSystem.ts`: `300 L` diesel tank (`240 L` initial fill), idle (`2.2 L/h`) through full-load (`42.0 L/h` base scaled by payload) burn, low-fuel flag (`<= 15%`), and optional toggle for testing.
- `DamageSystem.ts`: Non-destructive impact-delta tracking for vehicle (`%`), engine performance degradation (`0.45..1.0`), and cargo integrity (`%`) above `1.5 m/s` delta threshold.
- `VehicleTelemetry.ts`: Pre-allocated live state snapshot sampled at `10 Hz` by `GameEngine` and pushed to `HudOverlay`, `TerrainDebugPanel`, and `globalThis.__HTS_METRICS__`.
- `PhysicsTestTrack.ts`: On-demand development proving ground mounted at `(-1100, 260, 420)` with 8 isolated test sections (`flat`, `gentleIncline` `6%`, `steepIncline` `13%`, `curve`, `uneven` speed bumps, `hairpin` `180°`, `gravel`, and `collision` impact pad).

---

## 3. Engine Simulation

- **Ignition & Fuel Coupling**: Engine starts active on gameplay launch (toggleable via `KeyE`), stops cleanly when ignition is turned off or fuel reaches zero (unless fuel burn is disabled), and supports optional stalling difficulty (`Settings -> Engine Stall Difficulty`).
- **Torque & Power**: Interpolates `[600, 330]` through peak `[1200..1500, 560 Nm]` to `[2500, 280 Nm]`, bounded by `135 kW` (`maxPowerW`) and smooth throttle response (`throttleResponse = 5.5`), avoiding passenger-car arcade launches while providing strong low-end torque to climb the 11.33% mountain highway.

---

## 4. Transmission Implementation

- **Automatic Mode (Default)**: Smoothly engages Reverse when braking while stationary/slow (`< 1.2 m/s`), shifts up above `2,150 RPM` only if the next gear supplies sufficient climb force for the current gradient (`canUpshift`), and downshifts below `1,050 RPM`.
- **Manual Mode (`Settings -> Transmission`)**: Driver controls shifts manually (`Q` gear down, `T` gear up) with `0.55 s` clutch shift interruption and automatic rejection of unsafe over-rev downshifts (`> 98% maxRpm`) or forward-to-reverse shifts at speed.

---

## 5. Suspension Implementation

- Spring constant $k$ is derived directly from `emptyMassKg` (`6,800 kg`) at `referenceSagM` (`0.15 m`) across 6 wheels (`~74.1 kN/m` per corner), letting real payload mass naturally increase static compression (`31.4%` empty front sag vs. `82.9%` heavy front sag).
- `TruckWheelAnimator.ts` reads `physics.wheelVisuals[i].offsetY` every render frame and moves both the front `_SteerPivot` groups and middle/rear dual wheel assemblies vertically along local `+Y` while applying exact `physics.getSteerAngleRad()`, synchronized wheel spin (`signedSpeedMs / 0.52 m`), and RHD cabin steering wheel rotation.

---

## 6. Cargo Weight Behavior (Directly Measured via Vite SSR + Rapier WASM)

Measured on the actual Phase 03 asphalt road (`d = 24 m`) across 45 settle steps + 300 full-throttle steps (`5.0 s` simulation):

| Cargo Preset | Payload Mass | Total Mass | Rest FL Susp % | Rest RL Susp % | 5s Speed | 5s Distance | Fuel Burn Rate | Avg CPU / Step |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Empty** (`empty`) | `0 kg` | `6,800 kg` | `31.4%` | `14.7%` | `29.3 km/h` | `22.0 m` | `42.00 L/h` | `0.4061 ms` |
| **Light** (`light`) | `2,500 kg` | `9,300 kg` | `46.2%` | `20.1%` | `25.6 km/h` | `18.5 m` | `46.53 L/h` | `0.2524 ms` |
| **Medium** (`medium`) | `5,500 kg` | `12,300 kg` | `63.7%` | `28.0%` | `22.2 km/h` | `16.4 m` | `51.81 L/h` | `0.2332 ms` |
| **Heavy** (`heavy`) | `9,000 kg` | `15,800 kg` | `82.9%` | `38.9%` | `20.3 km/h` | `15.2 m` | `59.40 L/h` | `0.1504 ms` |

Visible truck dimensions remain constant (`2.48 m × 3.48 m × 8.44 m`) across all cargo weights.

---

## 7. Wheel & Tyre Simulation

Surface friction, rolling resistance, and lateral stiffness table in `VehiclePhysicsConfig.ts`:

| Surface | Peak Grip ($\mu$) | Rolling Resistance | Lateral Multiplier | Source Detection |
| --- | --- | --- | --- | --- |
| `asphalt` | `1.05` | `0.012` | `1.00` | Road collider tags (`road-chunk-*`) & test asphalt (`surface:asphalt`) |
| `gravel` | `0.72` | `0.040` | `0.80` | `TerrainSampler` (`dirt`/`corridor`) & test gravel (`surface:gravel`) |
| `dirt` | `0.68` | `0.045` | `0.75` | `TerrainSampler` (`soil`) |
| `grass` | `0.58` | `0.060` | `0.70` | `TerrainSampler` (`grass`/`dry_grass`) |
| `rock` | `0.88` | `0.030` | `0.90` | `TerrainSampler` (`rock`/`snow`) & non-terrain props |

`setGripMultiplier()` is exposed on `TruckPhysics` for future Phase 08 rain/snow simulation.

---

## 8. Fuel & Damage Systems

- **Fuel**: Starts at `240 / 300 L`, computes dynamic `L/h` burn from smoothed engine load, throttle, mass ratio, and cargo multiplier, asserts `fuelLow` at `<= 15%`, stops the engine smoothly if exhausted, and allows dev refuel/toggle via Settings & Inspector.
- **Damage**: Uses collision-step velocity impulse magnitude (`dv >= 1.5 m/s`) to decrement `vehicleConditionPct`, `engineConditionPct`, and `cargoConditionPct`, degrading peak available engine torque proportionally while remaining purely numeric (dev `Repair Truck` resets to `100%`).

---

## 9. Updated Controls

All controls remain rebindable via `ControlsModal.tsx` and non-conflicting:
- `W` / `ArrowUp`: Accelerate / Forward
- `S` / `ArrowDown`: Service Brake / Reverse (in Automatic)
- `A` / `D` or `ArrowLeft` / `ArrowRight`: Speed-sensitive Steer
- `Space`: Parking Handbrake
- `E` (`toggleIgnition`): Engine Ignition On / Off (no conflict with Inspector `E` fly-up while Inspector mode is active)
- `Q` / `T` (`gearDown` / `gearUp`): Manual Transmission Shift Down / Up
- `C`: Cycle Camera (`chase`, `cockpit`, `hood`, `front`, `side`, `reverse`, `orbit`)
- `R`: Reset Vehicle
- `L` / `[` / `]` / `H`: Headlights / Left Indicator / Right Indicator / Hazards
- `I` / `F3` / `Escape`: Inspector & Physics Dev Panel / Rapier Wireframes / Pause

---

## 10. Modified & Created Files

### Created
- `src/physics/vehicle/VehiclePhysicsConfig.ts`
- `src/physics/vehicle/EngineSimulation.ts`
- `src/physics/vehicle/TransmissionSystem.ts`
- `src/physics/vehicle/SuspensionSystem.ts`
- `src/physics/vehicle/SteeringSystem.ts`
- `src/physics/vehicle/BrakingSystem.ts`
- `src/physics/vehicle/WheelPhysics.ts`
- `src/physics/vehicle/TractionSystem.ts`
- `src/physics/vehicle/CargoWeightSystem.ts`
- `src/physics/vehicle/FuelSystem.ts`
- `src/physics/vehicle/DamageSystem.ts`
- `src/physics/vehicle/VehicleTelemetry.ts`
- `src/physics/vehicle/TruckPhysics.ts`
- `src/physics/vehicle/PhysicsTestTrack.ts`
- `src/__tests__/truckPhysics.test.ts`
- `PHASE_06_TRUCK_PHYSICS_COMPLETION_REPORT.md`

### Modified
- `src/vehicles/TruckConfig.ts`, `TruckController.ts`, `TruckWheelAnimator.ts`, `TruckLighting.ts`, `TruckVisualController.ts`, `VehicleManager.ts`
- `src/types/engine.ts`, `src/types/input.ts`
- `src/controls/KeyboardController.ts`, `src/controls/InputManager.ts`, `src/core/EventBus.ts`
- `src/stores/useGameStore.ts`, `src/core/GameEngine.ts`, `src/components/GameCanvas.tsx`
- `src/components/ControlsModal.tsx`, `src/components/SettingsModal.tsx`, `src/components/HudOverlay.tsx`, `src/components/TerrainDebugPanel.tsx`, `src/screens/GameplayScreen.tsx`, `src/styles/global.css`
- `src/__tests__/truckModel.test.ts`

---

## 11. Actual Test Results

Ran `npm run format`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`:

- **TypeScript (`tsc --noEmit`)**: Passed (`0` errors)
- **ESLint (`eslint .`)**: Passed (`0` errors)
- **Prettier (`npm run format`)**: Passed
- **Vitest (`vitest run`)**: **10 / 10 test files passed, 35 / 35 tests passed**:
  - `src/__tests__/engineCore.test.ts` (9 tests)
  - `src/__tests__/terrainSystem.test.ts` (5 tests)
  - `src/__tests__/terrainShader.test.ts` (3 tests)
  - `src/__tests__/physicsWorld.test.ts` (1 test)
  - `src/__tests__/terrainCollision.test.ts` (2 tests)
  - `src/__tests__/truckModel.test.ts` (3 tests)
  - `src/__tests__/roadCollision.test.ts` (2 tests)
  - `src/__tests__/visualTestZone.test.ts` (4 tests)
  - `src/__tests__/roadSystem.test.ts` (3 tests)
  - `src/__tests__/truckPhysics.test.ts` (3 tests) — verifies diesel ignition/torque/stall/engine braking, automatic & manual gears with over-rev protection, steering speed sensitivity, ABS/hill-hold/surface friction, uphill & Hairpin 1 traversal, empty vs heavy cargo acceleration/suspension differences, pause/resume stability, and all 8 `PhysicsTestTrack` proving-ground sections (including gravel surface detection, washboard suspension articulation variance, barrier collision damage, and repair).
- **Production Build (`npm run build`)**: Passed in `1.51s` (`145` modules transformed).

---

## 12. Actual Performance Measurements & Browser Limitation

- **Physics CPU Benchmark (Vite SSR + Rapier WASM in Node)**:
  - `600` consecutive `fixedUpdate` + `PhysicsWorld.step(true)` calls with steering modulation: **`208.09 ms` total (`0.3468 ms / step`)**, well inside the `16.67 ms` (`60 Hz`) frame budget (`44.6 km/h`, Gear `4`, `1600 RPM`, `6/6` grounded wheels).
  - Cargo-preset sweep across `300` full-throttle steps averaged **`0.1504–0.4061 ms / physics step`** (Zero allocations inside `fixedUpdate`; all vectors, rays, and wheel force arrays pre-allocated).
- **Live Browser / Chrome DevTools Limitation**:
  A Vite preview server was started on `http://localhost:4173`, and automated Chrome verification was attempted via Chrome DevTools MCP (`list_pages`). Connection failed with:
  `Could not find DevToolsActivePort for chrome at C:\Users\Anubhav\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`.
  Accordingly, live in-browser screenshots and live WebGL FPS timings on `LOW / MEDIUM / HIGH / ULTRA` could not be measured in this environment and are not claimed as live GPU benchmarks.

---

## 13. Known Limitations

- Detailed interactive cockpit gauges, steering-wheel/switch raycasting, and audio engine RPM synthesis await Phase 07/Audio integration (telemetry hooks are already live).
- Live in-browser driving verification in `Chrome` needs local Chrome remote debugging enabled or manual opening via `npm run dev` / `npm run preview`.

---

## 14. Phase 07 Readiness Report

The modular `src/physics/vehicle/` architecture (`VehicleTelemetrySnapshot` exposing live `speedKmh`, `rpm`, `gearLabel`, `throttle`, `brake`, `steerAngleDeg`, `fuelPct`, `engineLoad`, `vehicleConditionPct`, `cargoConditionPct`, `slopeDeg`, `suspension`), RHD cockpit camera anchor (`Cam_Cockpit`), animated cabin `SteeringWheel`, and passing 35/35 physics & vehicle tests make the project ready for **Phase 07 — Cockpit Interaction & Audio/Instrument Polish**.
