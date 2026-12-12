# ASSET LICENSES & ATTRIBUTION — HIMALAYAN TRUCK SIMULATOR 3D

All visual assets, photogrammetry PBR textures, 3D `.glb` models, HDRI environments, and typography bundled with **Himalayan Truck Simulator 3D** are stored locally under `public/` with zero external runtime hotlinking.

---

## 1. HDRI Sky & Environment Lighting (`public/environments/`)

| Local Asset | Origin | License | Modifications |
| --- | --- | --- | --- |
| `public/environments/himalayan_daylight_1k.hdr` | Poly Haven [`drakensberg_solitary_mountain_puresky`](https://polyhaven.com/a/drakensberg_solitary_mountain_puresky) (`1k` HDR) | CC0 1.0 Public Domain | PMREM runtime IBL generation in `ResourceManager.ts` |

---

## 2. Terrain PBR Textures (`public/assets/textures/terrain/`)

| Local Asset Set | Poly Haven Source | Maps Included | License | Modifications |
| --- | --- | --- | --- | --- |
| `alpine_grass_*.webp` | [`aerial_grass_rock`](https://polyhaven.com/a/aerial_grass_rock) | Albedo (with subtle AO), Normal (`nor_gl`), packed Roughness | CC0 1.0 Public Domain | Resized to `1024×1024` WebP, alpine color calibration |
| `mountain_soil_*.webp` | [`forest_floor`](https://polyhaven.com/a/forest_floor) | Albedo + AO, Normal, Roughness | CC0 1.0 Public Domain | Resized to `1024×1024` WebP |
| `mountain_gravel_*.webp` | [`dry_ground_rocks`](https://polyhaven.com/a/dry_ground_rocks) | Albedo + AO, Normal, Roughness | CC0 1.0 Public Domain | Resized to `1024×1024` WebP |
| `himalayan_rock_*.webp` | [`cliff_side`](https://polyhaven.com/a/cliff_side) | Albedo + AO, Normal, Roughness | CC0 1.0 Public Domain | Resized to `1024×1024` WebP |
| `alpine_snow_*.webp` | [`snow_02`](https://polyhaven.com/a/snow_02) | Albedo + AO, Normal, Roughness | CC0 1.0 Public Domain | Resized to `1024×1024` WebP |
| `terrain_roughness_pack.webp` | Packed RGBA roughness from the above 4 Poly Haven sets | RGBA packed roughness | CC0 1.0 Public Domain | Channel-packed into 1 `1024×1024` texture |

---

## 3. Road & Infrastructure Textures (`public/assets/textures/roads/`)

| Local Asset | Poly Haven / Original Source | License | Modifications |
| --- | --- | --- | --- |
| `asphalt_*.webp` | Poly Haven [`asphalt_02`](https://polyhaven.com/a/asphalt_02) | CC0 1.0 Public Domain | Added dual-lane tire wear sheen & gravel dust shoulders |
| `road_shoulder_*.webp` | Poly Haven [`dry_ground_rocks`](https://polyhaven.com/a/dry_ground_rocks) | CC0 1.0 Public Domain | Resized to `512×512` WebP |
| `concrete_barrier_albedo.webp`, `curve_sign_albedo.webp` | Original procedural safety textures | CC0 / Original | Author-created Indian highway red-white barriers & chevron signage |

---

## 4. Vegetation & Geological 3D Models (`public/models/environment/`, `public/assets/textures/environment/`)

| Local Model / Texture | Origin & Texture Attribution | License | Modifications |
| --- | --- | --- | --- |
| `pine_deodar_tall.glb`, `pine_deodar_mid.glb`, `pine_spruce_alpine.glb` | Original multi-whorl conifer geometry + Poly Haven [`pine_tree_01`](https://polyhaven.com/a/pine_tree_01) bark PBR & calibrated [`pine_tree_01`](https://polyhaven.com/a/pine_tree_01)/[`fir_tree_01`](https://polyhaven.com/a/fir_tree_01) needle palette | CC0 1.0 Public Domain | Optimized (`380–492` tris), spherical outward normals, calibrated alpine needle tones |
| `pine_deodar_lod1.glb` | Crossed asymmetric conifer impostor billboard (`4` tris) + calibrated needle silhouette | CC0 1.0 Public Domain | Jagged non-conical branch gaps + core AO |
| `rock_granite_01.glb` | Decimated angular granite mesh + Poly Haven [`rock_07`](https://polyhaven.com/a/rock_07) PBR maps | CC0 1.0 Public Domain | Decimated to `192` tris (`120.6 KB`) with grounded bottom skirt |
| `boulder_alpine_02.glb`, `stone_cluster_03.glb` | Fractured alpine boulders + Poly Haven [`cliff_side`](https://polyhaven.com/a/cliff_side) / [`dry_ground_rocks`](https://polyhaven.com/a/dry_ground_rocks) maps | CC0 1.0 Public Domain | Slope-seated footprint & embedded base skirts |
| `alpine_bush_01.glb`, `grass_cluster_01.glb` | Multi-card alpine scrub & meadow grass tuft meshes calibrated to terrain albedo | CC0 1.0 Public Domain | Recalibrated olive/moss tuft tones |

---

## 5. Himalayan Buildings & Roadside Structures (`public/models/buildings/`, `public/assets/textures/buildings/`)

| Local Model / Texture | Origin | License | Modifications |
| --- | --- | --- | --- |
| `himalayan_stone_*.webp` | Poly Haven [`stone_wall`](https://polyhaven.com/a/stone_wall) (`diff`, `nor_gl`) | CC0 1.0 Public Domain | Resized to `512×512` WebP |
| `timber_wood_*.webp` | Poly Haven [`wood_table_001`](https://polyhaven.com/a/wood_table_001) (`diff`, `nor_gl`) | CC0 1.0 Public Domain | Resized to `512×512` WebP |
| `corrugated_tin_*.webp` | Poly Haven [`corrugated_iron`](https://polyhaven.com/a/corrugated_iron) (`diff`, `nor_gl`) | CC0 1.0 Public Domain | Resized to `512×512` WebP |
| `dhaba_stall.glb`, `mountain_house.glb`, `cargo_warehouse.glb`, `utility_pole.glb`, `retaining_wall.glb`, `road_signboard.glb` | Original Phase 08 Indian Himalayan architectural meshes mapped with the Poly Haven CC0 stone, timber, and corrugated tin textures above | CC0 1.0 / Original | Built with deep `-1.2 m` sloped hillside plinths & warm emissive lanterns |

---

## 6. Heavy Indian Cargo Truck Model (`public/assets/vehicles/indian-cargo-truck/`)

| Local Asset | Origin | License | Modifications |
| --- | --- | --- | --- |
| `truck.glb`, `lod/truck_med.glb`, `lod/truck_low.glb`, `lod/truck_interior.glb`, `textures/*.webp` | Original CC0 1.0 Indian 6x4 heavy truck procedural model (`scripts` / `build_indian_truck_glb.py`) | CC0 1.0 Public Domain | Full RHD cabin interior, working 3D gauges/needles/lamps, wipers, wing/cabin mirrors, tarpaulin cargo bed |

---

## 7. UI Fonts & Menu Art

- **Fonts (`public/assets/fonts/`)**: Barlow Condensed / Barlow (`LICENSE.txt` — SIL Open Font License 1.1).
- **Menu Key Art (`public/assets/backgrounds/himalayan-truck-menu.webp`)**: Original in-project generated asset.

---

## 8. Vehicle & Environmental Audio Assets (`public/assets/audio/`)

All Phase 10 MP3 audio files are stored locally under `public/assets/audio/` (`~0.84 MB` total across `46` assets, encoded via `ffmpeg` at `24 kHz` mono `48–80 kbps` MP3 with zero external runtime streaming).

| Category / Local Files | Origin / Author / Source URL | License | Notes & Modifications |
| --- | --- | --- | --- |
| `engine/diesel_idle.mp3`, `diesel_low.mp3`, `diesel_med.mp3`, `diesel_high.mp3`, `diesel_start.mp3`, `diesel_stop.mp3` | Derived from Wikimedia Commons [`Detroit62.ogg`](https://commons.wikimedia.org/wiki/File:Detroit62.ogg) (6.2L Detroit Diesel engine recording) layered with procedural 6-cylinder harmonic pulse shaping | **CC0 1.0 Public Domain** (source recording + original project DSP) | Resampled & crossfade-looped per RPM center (`750 / 1150 / 1650 / 2250 RPM`); honestly mixed recording + DSP |
| `engine/turbo_whistle.mp3`, `engine/engine_brake.mp3` | Original in-project procedural physical-modeling DSP | **CC0 / Original** | Bandpass turbo spool & exhaust compression braking loops |
| `weather/rain_light.mp3`, `rain_heavy.mp3`, `rain_cabin.mp3` | Wikimedia Commons [`Rain (1).ogg`](https://commons.wikimedia.org/wiki/File:Rain_(1).ogg) | **Public Domain** | Sliced, filtered (`450–6500 Hz` light, `9000 Hz` heavy, `1350 Hz` interior cabin), & seamless equal-power looped |
| `weather/thunder_clap.mp3` | Wikimedia Commons [`Rain and thunder (1).ogg`](https://commons.wikimedia.org/wiki/File:Rain_and_thunder_(1).ogg) | **Public Domain** | Lowpass-shaped thunder rumble burst trimmed for lightning synchronization |
| `weather/snowstorm_wind.mp3` | Original in-project procedural wind synthesis | **CC0 / Original** | Bandpass (`220–2100 Hz`) modulated cold mountain blizzard wind loop |
| `environment/pine_forest_day.mp3` | Wikimedia Commons [`Rain thunder and birds.ogg`](https://commons.wikimedia.org/wiki/File:Rain_thunder_and_birds.ogg) | **Public Domain** | Bandpass (`900–8000 Hz`) daytime mountain birdsong chorus |
| `environment/mountain_wind.mp3`, `night_crickets.mp3`, `village_ambience.mp3` | Original in-project procedural synthesis | **CC0 / Original** | Seamless alpine wind, nocturnal cricket stridulation, & distant hamlet temple bell ambience |
| `horn/indian_air_horn.mp3`, `city_horn.mp3` | Original in-project procedural horn synthesis | **CC0 / Original** | Non-melodic dual-trumpet (`311.1 Hz + 392.0 Hz`) & electric twin-tone (`415 Hz + 523.3 Hz`) loops |
| `brakes/*`, `transmission/*`, `tyres/*`, `suspension/*`, `collision/*`, `interior/*`, `ui/*` | Original in-project procedural Foley synthesis (`scripts` / `build_phase10_audio.py`) | **CC0 / Original** | Filtered pneumatic releases, gate shift clunks, reverse chirp, 6 road surface tyre loops, impacts, switches |
| `music/menu_himalayan_theme.mp3` | Original in-project instrumental composition | **CC0 / Original** | 16 s seamless Himalayan pentatonic (`D4–F#4–A4–B4–D5`) drone & acoustic flute motif |

---

## 9. AI Traffic Vehicle Models (`public/assets/vehicles/traffic/`)

| Local Model Files | Origin | License | Notes |
| --- | --- | --- | --- |
| `hatchback.glb`, `sedan.glb`, `suv.glb`, `pickup.glb`, `van.glb`, `indian_bus.glb`, `medium_truck.glb`, `heavy_truck.glb`, `manifest.json` | Original Phase 11 low/mid-poly procedural vehicle models (`scratch/build_phase11_traffic_glbs.py`) | **CC0 1.0 / Original** | `668–1,436` tris (`34.2–61.5 KB` each, `322.5 KB` total across all 8 categories) with named wheel pivots & emissive light materials |
