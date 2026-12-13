# THE LAST HIGHWAY

> **Every delivery has a story. Every road has a secret.**

![Three.js](https://img.shields.io/badge/Three.js-WebGL2-000000?style=flat-square&logo=threedotjs)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript)
![Rapier3D](https://img.shields.io/badge/Rapier3D-WASM%20Physics-F97316?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite)

A cinematic, story-driven **Indian Truck Simulation** game built for the browser with WebGL 2, deterministic Rapier3D WebAssembly physics, authentic Indian highway environments, a permanent transport yard hub, persistent transport business progression, and integrated-GPU performance optimization.

---

## Storyline

You play as **Vikram Sharma**, inheriting an ageing Indian cargo lorry and a struggling family business—**Sharma Transport Co.**—at **Sharma Transport Yard** along NH-58. Starting with limited funds (`₹1,500`), an old diesel truck, and local grocery contracts, your goal is to rebuild the company reputation, upgrade your fleet, and conquer increasingly challenging Himalayan mountain passes.

### Story Chapters

| Chapter | Title | Region / Focus |
| :--- | :--- | :--- |
| **Chapter 1** | **A New Beginning** | Sharma Transport Yard → Rampur General Store (`5.0 km`, `₹2,500`) |
| **Chapter 2** | **The Long Road** | Foothill Highway, Toll Plazas & Valley Villages |
| **Chapter 3** | **Into the Mountains** | Heavy Timber & Freight across 11 Pine Ridge Switchbacks |
| **Chapter 4** | **Midnight Delivery** | Night-Time Rain & Fog Run to Cloud Pass Station |
| **Chapter 5** | **The Forgotten Highway** | Dusk Mist & Upper Bypass Dispatches |
| **Chapter 6** | **The Unknown Destination** | High Alpine Summit Charter (`485m ASL`) |

> **Scalable Expansion Architecture**: The game includes a modular `StoryEventManager` with location triggers, radio dialogue queues, road events, and chapter world modifiers so future atmospheric mystery chapters can plug in cleanly. All mystery/horror events are strictly disabled in the standard release.

---

## Key Features

### Permanent Starting Hub — Sharma Transport Yard
- **Sharma Transport Office** (*Est. 1989 · All India Goods Carrier*)
- **Truck Parking Bay** where your lorry spawns with engine off for realistic shift startup
- **Cargo Warehouse & Loading Bay** with glowing 3D objective markers
- **Sharma Garage & Repair Station** for diesel refueling, vehicle repairs, mechanical upgrades, and Indian truck paint liveries
- **Security Gate & Highway Exit** opening directly onto NH-58 with directional mileage signs and a nearby **Punjabi Highway Dhaba**

### First Story Mission — *The First Delivery*
1. Watch or skip the cinematic introduction over Sharma Transport Yard.
2. Start the diesel engine (`[E]`).
3. Pull into the Cargo Warehouse bay to load **2.5 tonnes of Grocery supplies** (`[F]` or stop inside the bay).
4. Exit through the Security Gate onto NH-58.
5. Follow live GPS navigation and directional arrows for **5.0 km** to **Rampur General Store**.
6. Park inside the highlighted delivery zone to earn **₹2,500** (+ safe cargo integrity bonus), XP, reputation, and unlock Chapter 2.

### Complete Career & Business Loop
`Garage → Select Contract → Load Cargo → Start Journey → Follow GPS → Deliver Cargo → Earn ₹ → Upgrade Truck → Unlock New Chapters & Routes`

- **Persistent Local Save (`tlh-career-save-v1`)**: Tracks player level, XP, `₹` balance, business reputation, completed deliveries, total distance travelled, fuel level, truck condition, unlocked locations, and chapter progression.
- **Mechanical Upgrades & Liveries**: Upgrade **Diesel Turbo & Injectors** (+8% torque/lv), **Air Brakes** (+10% braking/lv), **Heavy-Duty Leaf Springs** (+8% stability/lv), **Auxiliary Fuel Tank** (+20% capacity/lv), and unlock authentic Indian highway paint liveries.

### Authentic Indian Driving & World
- **Raycast-Suspension Rapier3D Physics**: Fixed 60Hz physics timestep with visual interpolation, 6-speed automatic/manual gearbox, hill-start assist, ABS/traction control, cargo mass physics, fuel consumption, and surface grip (asphalt, gravel, dirt, grass, rock, wet/snow).
- **Interactive RHD Cabin & Cameras**: Cockpit, Chase, Bonnet, Cinematic, Side, and Reverse views with animated steering wheel, live analog/digital instrument cluster, wipers, headlights (Off/Low/High), turn indicators, hazards, and configurable side mirrors.
- **Living Indian Highway**: NHAI FASTag toll plaza, roadside dhabas, petrol pumps, Himalayan villages, utility poles, AI left-hand-drive Indian traffic (cars, SUVs, buses, lorries, auto-rickshaws, motorcycles, tractors), dynamic day/night cycle, and procedural weather (clear, rain, thunderstorm, fog, snow).
- **Spatial Audio (Howler.js)**: Multi-band diesel engine RPM loops, air brakes, gear shifts, Indian air horn / city horn, wipers, weather ambience, and UI feedback.

---

## Performance & Integrated GPU Optimization

Designed to run smoothly on laptops with **Intel integrated graphics**:

- **Optimized Terrain PBR Shader**: Biome weights evaluated before texture reads so unused layers are skipped, 1–2 tap anti-tiling sampling, and distance-gated normal mapping.
- **Chunked World & Lazy Foliage Streaming**: Off-thread Web Worker terrain heightmap generation, hysteresis-throttled terrain/road chunk streaming, GPU-instanced vegetation, and lazy on-demand route foliage sector building.
- **4 Graphics Presets (`AUTO` default, `LOW`, `MEDIUM`, `HIGH`)**: Hardware capability detection + smooth adaptive render resolution scaling without frequent quality thrashing.
- **Low-Overhead HUD**: High-frequency simulation runs outside React state; HUD telemetry updates are throttled to 5Hz with a cached offscreen Route Minimap canvas.
- **Developer Performance Profiler (`[F8]`)**: Disabled by default; displays live FPS, average FPS, frame time, subsystem timings (Physics, Terrain, Road, Foliage, Render), draw calls, rendered triangles, loaded chunks, active traffic, graphics preset, render resolution, and JS heap memory.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W / S` or `↑ / ↓` | Accelerate / Brake & Reverse |
| `A / D` or `← / →` | Steer Left / Right |
| `E` | Start / Stop Engine Ignition |
| `F` | Load Cargo / Garage Yard Service |
| `Space` | Handbrake |
| `C` / `1–6` | Cycle Camera / Direct Camera Presets |
| `X` | Recenter Camera Look |
| `T` / `Q` | Shift Gear Up / Down (Manual Mode) |
| `L` | Headlights (Off / Low / High) |
| `V` | Windshield Wipers |
| `G` | Indian Air Horn |
| `[` / `]` / `H` | Left Indicator / Right Indicator / Hazards |
| `R` | Reset Truck Position |
| `F8` | Toggle Developer Performance Profiler |
| `Esc` | Pause / Resume |

---

## Project Structure

```text
src/
├── audio/           # Howler.js diesel engine, brakes, horn, weather & spatial audio
├── components/      # HUD, Minimap, Performance Profiler, Contracts, Garage & Story modals
├── controls/        # Keyboard & Touch input controllers
├── core/            # GameEngine, fixed-timestep GameLoop, EventBus, ResourceManager
├── gameplay/
│   ├── missions/    # MissionManager & contract objective state machine
│   ├── story/       # StoryData (6 chapters, contracts, upgrades) & StoryEventManager
│   └── traffic/     # Pooled AI Indian highway traffic system
├── optimization/    # QualityManager, PerformanceManager, LODManager, ObjectPool
├── physics/         # Rapier3D PhysicsWorld & raycast-suspension TruckPhysics
├── rendering/       # WebGL2 Renderer, LightingManager, SceneManager, PostProcessing, Cameras
├── screens/         # MainMenuScreen & GameplayScreen
├── shaders/         # Custom GLSL PBR terrain shaders
├── stores/          # Zustand stores (useGameStore & persistent useCareerStore)
├── vehicles/        # Indian cargo truck loader, RHD cockpit, mirrors & lighting
├── workers/         # Off-thread TerrainWorker for chunk heightmap generation
├── world/
│   ├── buildings/   # Himalayan structures & Indian roadside props (toll plaza, petrol pump, dhaba)
│   ├── roads/       # Procedural mountain highway mesh, markings, barriers & trimesh colliders
│   ├── terrain/     # Chunked LOD terrain & distant mountain ring
│   ├── vegetation/  # Instanced conifers, rocks, bushes & lazy route foliage sectors
│   ├── weather/     # Dynamic weather, rain/snow particles & day/night cycle
│   └── yard/        # SharmaTransportYard & DestinationLandmarks (Rampur General Store)
└── __tests__/       # 16 Vitest suites (71 unit & integration tests)
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (20+ recommended)
- Modern browser with **WebGL 2** and **WebAssembly** support

### Installation & Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build production bundle (TypeScript check + Vite build)
npm run build

# Preview production build locally
npm run preview
```

### Testing & Code Quality

```bash
# Run all unit & integration tests (Vitest)
npm test

# Type-check with TypeScript
npm run typecheck

# Lint with ESLint
npm run lint
```

---

## Asset Licenses

All third-party 3D models, textures, HDRI environments, and audio assets are documented in [ASSET_LICENSES.md](./ASSET_LICENSES.md).
