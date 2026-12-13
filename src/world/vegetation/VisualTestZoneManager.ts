import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { QualityProfile } from '@/types/graphics';
import type { StructureExclusionZone } from '@world/buildings/HimalayanStructuresManager';
import type { RoadSampler } from '@world/roads/RoadSampler';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import {
  type LoadedPrimitiveAsset,
  type LoadedSpeciesId,
  VegetationAssetLoader,
} from './VegetationAssetLoader';
import { DEFAULT_VISUAL_TEST_ZONE_CONFIG } from './VegetationConfig';
import { VISUAL_ZONE_CHUNK_COUNT, VegetationPlacement } from './VegetationPlacement';
import type {
  VegetationInstanceTransform,
  VegetationQualitySettings,
  VegetationSpeciesId,
  VegetationStats,
  VisualTestZoneConfig,
  VisualTestZonePlacementData,
} from './VegetationTypes';

const TREE_SPECIES: readonly VegetationSpeciesId[] = [
  'pine_deodar_tall',
  'pine_deodar_mid',
  'pine_spruce_alpine',
];

const ROCK_SPECIES: readonly VegetationSpeciesId[] = [
  'rock_granite_01',
  'boulder_alpine_02',
  'stone_cluster_03',
];

const TREE_CANONICAL_HEIGHT: Record<string, number> = {
  pine_deodar_tall: 15.2,
  pine_deodar_mid: 11.6,
  pine_spruce_alpine: 9.8,
};

export class VisualTestZoneManager {
  public readonly config: VisualTestZoneConfig;
  public readonly group = new THREE.Group();

  private readonly loader = new VegetationAssetLoader();
  private placement: VisualTestZonePlacementData | null = null;
  private assets: Map<LoadedSpeciesId, LoadedPrimitiveAsset[]> | null = null;

  private readonly treeSpeciesMeshes = new Map<VegetationSpeciesId, THREE.InstancedMesh[]>();
  private readonly treeBuckets = new Map<VegetationSpeciesId, VegetationInstanceTransform[]>();
  private lod1Meshes: THREE.InstancedMesh[] = [];

  private readonly staticMeshes: Array<{
    category: 'rock' | 'bush' | 'grass';
    species: VegetationSpeciesId;
    meshes: THREE.InstancedMesh[];
  }> = [];

  private currentQuality: VegetationQualitySettings;
  private lastLodCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly zoneCenter = new THREE.Vector3(0, 80, -240);
  private readonly lod0CountersScratch = new Map<VegetationSpeciesId, number>();
  private assetsFromGlb = false;
  private initialized = false;

  private activeTreesLod0 = 0;
  private activeTreesLod1 = 0;
  private activeRocks = 0;
  private activeBushes = 0;
  private activeGrass = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();

  constructor(config: VisualTestZoneConfig = DEFAULT_VISUAL_TEST_ZONE_CONFIG) {
    this.config = config;
    this.group.name = 'HimalayanVisualTestZone';
    this.currentQuality = config.qualityMap.MEDIUM;
  }

  public async init(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    profile: QualityProfile,
    exclusions: readonly StructureExclusionZone[] = [],
  ): Promise<void> {
    this.currentQuality = this.config.qualityMap[profile.preset];

    const [{ assets, allFromGlb }] = await Promise.all([
      this.loader.loadAll(resourceManager, profile),
      Promise.resolve(),
    ]);
    this.assets = assets;
    this.assetsFromGlb = allFromGlb;
    const midSample = roadSampler.getSampleAt((this.config.roadStartM + this.config.roadEndM) * 0.5);
    this.zoneCenter.set(midSample.x, midSample.y, midSample.z);
    this.placement = VegetationPlacement.generate(
      this.config,
      terrainSampler,
      roadSampler,
      exclusions,
    );

    this.buildTreeBatches();
    this.buildStaticBatches();
    this.applyQuality(profile);
    scene.add(this.group);
    this.initialized = true;
  }

  public getLoadedAssets(): Map<LoadedSpeciesId, LoadedPrimitiveAsset[]> | null {
    return this.assets;
  }

  private buildTreeBatches(): void {
    if (!this.placement || !this.assets) return;

    this.treeBuckets.clear();
    for (const sp of TREE_SPECIES) {
      this.treeBuckets.set(sp, []);
    }
    for (const inst of this.placement.trees) {
      this.treeBuckets.get(inst.species)?.push(inst);
    }

    for (const sp of TREE_SPECIES) {
      const list = this.treeBuckets.get(sp) ?? [];
      const cap = Math.max(1, list.length);
      const primitives = this.assets.get(sp) ?? [];
      const instMeshes: THREE.InstancedMesh[] = [];

      for (const prim of primitives) {
        const inst = new THREE.InstancedMesh(prim.geometry, prim.material, cap);
        inst.name = `Veg-${sp}`;
        inst.count = 0;
        inst.receiveShadow = true;
        inst.castShadow = this.currentQuality.treeCastShadow;
        inst.frustumCulled = false;
        instMeshes.push(inst);
        this.group.add(inst);
      }
      this.treeSpeciesMeshes.set(sp, instMeshes);
    }

    const lod1Cap = Math.max(1, this.placement.trees.length);
    const lod1Prims = this.assets.get('pine_deodar_lod1') ?? [];
    this.lod1Meshes = lod1Prims.map((prim) => {
      const inst = new THREE.InstancedMesh(prim.geometry, prim.material, lod1Cap);
      inst.name = 'Veg-pine_deodar_lod1';
      inst.count = 0;
      inst.receiveShadow = false;
      inst.castShadow = false;
      inst.frustumCulled = false;
      this.group.add(inst);
      return inst;
    });
  }

  private buildStaticBatches(): void {
    if (!this.placement || !this.assets) return;

    const populateCategory = (
      category: 'rock' | 'bush' | 'grass',
      list: VegetationInstanceTransform[],
      speciesList: readonly VegetationSpeciesId[],
    ) => {
      for (const sp of speciesList) {
        const prims = this.assets!.get(sp) ?? [];
        for (let chunkIdx = 0; chunkIdx < VISUAL_ZONE_CHUNK_COUNT; chunkIdx++) {
          const subset = list.filter((i) => i.species === sp && i.chunkIndex === chunkIdx);
          if (subset.length === 0) continue;
          const meshes: THREE.InstancedMesh[] = [];

          for (const prim of prims) {
            const inst = new THREE.InstancedMesh(prim.geometry, prim.material, subset.length);
            inst.name = `Veg-${sp}-c${chunkIdx}`;
            subset.forEach((tr, idx) => {
              this.dummy.position.set(tr.x, tr.y, tr.z);
              this.dummy.rotation.set(tr.pitchRad, tr.yawRad, tr.rollRad, 'YXZ');
              this.dummy.scale.set(tr.scaleX, tr.scaleY, tr.scaleZ);
              this.dummy.updateMatrix();
              inst.setMatrixAt(idx, this.dummy.matrix);
              this.colorScratch.setRGB(tr.tintR, tr.tintG, tr.tintB);
              inst.setColorAt(idx, this.colorScratch);
            });
            inst.instanceMatrix.needsUpdate = true;
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            inst.computeBoundingBox();
            inst.computeBoundingSphere();
            inst.receiveShadow = true;
            inst.castShadow = category === 'rock' && this.currentQuality.rockCastShadow;
            inst.frustumCulled = true;
            meshes.push(inst);
            this.group.add(inst);
          }
          this.staticMeshes.push({ category, species: sp, meshes });
        }
      }
    };

    populateCategory('rock', this.placement.rocks, ROCK_SPECIES);
    populateCategory('bush', this.placement.bushes, ['alpine_bush_01']);
    populateCategory('grass', this.placement.grass, ['grass_cluster_01']);
  }

  public applyQuality(profile: QualityProfile): void {
    this.currentQuality = this.config.qualityMap[profile.preset];
    this.loader.applyQuality(profile);

    if (!this.placement) return;

    const applyCap = (category: 'rock' | 'bush' | 'grass', maxAllowed: number): number => {
      const entries = this.staticMeshes.filter((e) => e.category === category);
      const totalAvailable = entries.reduce(
        (sum, e) => sum + (e.meshes[0]?.instanceMatrix.count ?? 0),
        0,
      );
      const ratio = totalAvailable > 0 ? Math.min(1, maxAllowed / totalAvailable) : 1;
      let shown = 0;

      for (const e of entries) {
        for (let m = 0; m < e.meshes.length; m++) {
          const mesh = e.meshes[m]!;
          const maxCap = mesh.instanceMatrix.count;
          const nextCount = Math.floor(maxCap * ratio);
          mesh.count = nextCount;
          mesh.visible = nextCount > 0;
          mesh.castShadow = category === 'rock' && this.currentQuality.rockCastShadow;
          if (m === 0) shown += nextCount;
        }
      }
      return shown;
    };

    this.activeRocks = applyCap('rock', this.currentQuality.maxRocks);
    this.activeBushes = applyCap('bush', this.currentQuality.maxBushes);
    this.activeGrass = applyCap('grass', this.currentQuality.maxGrass);

    for (const meshes of this.treeSpeciesMeshes.values()) {
      for (const mesh of meshes) {
        mesh.castShadow = this.currentQuality.treeCastShadow;
      }
    }

    this.rebuildTreeLOD(
      this.lastLodCamPos.x === Number.POSITIVE_INFINITY ? new THREE.Vector3() : this.lastLodCamPos,
    );
  }

  public update(dt: number, cameraPos: THREE.Vector3): void {
    if (!this.initialized) return;

    this.loader.windTimeUniform.value += dt;

    // Distance-cull entire visual test zone once player drives far up the highway
    const zoneDistSq =
      (cameraPos.x - this.zoneCenter.x) ** 2 + (cameraPos.z - this.zoneCenter.z) ** 2;
    const withinZone = zoneDistSq <= 860 * 860;
    if (this.group.visible !== withinZone) {
      this.group.visible = withinZone;
    }
    if (!withinZone) return;

    if (cameraPos.distanceToSquared(this.lastLodCamPos) > 900) {
      this.rebuildTreeLOD(cameraPos);
      // Render detailed grass chunks only near the player vehicle (<= 165m) to save fill-rate
      for (const entry of this.staticMeshes) {
        if (entry.category !== 'grass') continue;
        for (const m of entry.meshes) {
          if (m.count <= 0) {
            m.visible = false;
            continue;
          }
          if (m.boundingSphere) {
            const d = cameraPos.distanceTo(m.boundingSphere.center) - m.boundingSphere.radius;
            m.visible = d <= 165;
          }
        }
      }
    }
  }

  public setWeatherConditions(_windTimeS: number, windStrength: number, snow01: number): void {
    this.loader.windStrengthUniform.value = windStrength;
    this.loader.snowTintUniform.value = snow01;
  }

  private rebuildTreeLOD(cameraPos: THREE.Vector3): void {
    if (!this.placement) return;
    this.lastLodCamPos.copy(cameraPos);

    const maxTrees = Math.min(this.currentQuality.maxTrees, this.placement.trees.length);
    const lodDistSq = this.currentQuality.lodSwitchDistanceM ** 2;

    const lod0Counters = this.lod0CountersScratch;
    lod0Counters.clear();
    for (const sp of TREE_SPECIES) lod0Counters.set(sp, 0);
    let lod1Count = 0;

    for (let i = 0; i < maxTrees; i++) {
      const tr = this.placement.trees[i]!;
      const dx = tr.x - cameraPos.x;
      const dy = tr.y - cameraPos.y;
      const dz = tr.z - cameraPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq <= lodDistSq) {
        const idx = lod0Counters.get(tr.species) ?? 0;
        const meshes = this.treeSpeciesMeshes.get(tr.species);
        if (meshes) {
          this.dummy.position.set(tr.x, tr.y, tr.z);
          this.dummy.rotation.set(tr.pitchRad, tr.yawRad, tr.rollRad, 'YXZ');
          this.dummy.scale.set(tr.scaleX, tr.scaleY, tr.scaleZ);
          this.dummy.updateMatrix();
          this.colorScratch.setRGB(tr.tintR, tr.tintG, tr.tintB);

          for (const mesh of meshes) {
            if (idx < mesh.instanceMatrix.count) {
              mesh.setMatrixAt(idx, this.dummy.matrix);
              mesh.setColorAt(idx, this.colorScratch);
            }
          }
          lod0Counters.set(tr.species, idx + 1);
        }
      } else if (this.lod1Meshes.length > 0) {
        const canonicalH = TREE_CANONICAL_HEIGHT[tr.species] ?? 12.2;
        const scaleHeightRatio = (canonicalH * tr.scaleY) / 12.2;
        this.dummy.position.set(tr.x, tr.y, tr.z);
        this.dummy.rotation.set(0, tr.yawRad, 0);
        this.dummy.scale.set(tr.scaleX, scaleHeightRatio, tr.scaleZ);
        this.dummy.updateMatrix();
        this.colorScratch.setRGB(tr.tintR, tr.tintG, tr.tintB);

        for (const lodMesh of this.lod1Meshes) {
          if (lod1Count < lodMesh.instanceMatrix.count) {
            lodMesh.setMatrixAt(lod1Count, this.dummy.matrix);
            lodMesh.setColorAt(lod1Count, this.colorScratch);
          }
        }
        lod1Count++;
      }
    }

    let totalLod0 = 0;
    for (const [sp, count] of lod0Counters.entries()) {
      totalLod0 += count;
      const meshes = this.treeSpeciesMeshes.get(sp) ?? [];
      for (const mesh of meshes) {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    for (const lodMesh of this.lod1Meshes) {
      lodMesh.count = lod1Count;
      lodMesh.visible = lod1Count > 0;
      lodMesh.instanceMatrix.needsUpdate = true;
      if (lodMesh.instanceColor) lodMesh.instanceColor.needsUpdate = true;
    }

    this.activeTreesLod0 = totalLod0;
    this.activeTreesLod1 = lod1Count;
  }

  public getStats(): VegetationStats {
    let drawCalls = 0;
    for (const meshes of this.treeSpeciesMeshes.values()) {
      for (const m of meshes) {
        if (m.visible && m.count > 0) drawCalls++;
      }
    }
    for (const m of this.lod1Meshes) {
      if (m.visible && m.count > 0) drawCalls++;
    }
    for (const entry of this.staticMeshes) {
      for (const m of entry.meshes) {
        if (m.visible && m.count > 0) drawCalls++;
      }
    }

    return {
      totalInstances:
        this.activeTreesLod0 +
        this.activeTreesLod1 +
        this.activeRocks +
        this.activeBushes +
        this.activeGrass,
      activeTreesLod0: this.activeTreesLod0,
      activeTreesLod1: this.activeTreesLod1,
      activeRocks: this.activeRocks,
      activeBushes: this.activeBushes,
      activeGrass: this.activeGrass,
      drawCalls,
      assetsLoaded: this.assetsFromGlb,
    };
  }

  public dispose(): void {
    this.initialized = false;
    this.group.removeFromParent();
    this.group.clear();
    this.treeSpeciesMeshes.clear();
    this.treeBuckets.clear();
    this.lod1Meshes = [];
    this.staticMeshes.length = 0;
    this.loader.dispose();
  }
}
