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
