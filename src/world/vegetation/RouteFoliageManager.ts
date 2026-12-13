import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { StructureExclusionZone } from '@world/buildings/HimalayanStructuresManager';
import type { RoadSampler } from '@world/roads/RoadSampler';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import type { LoadedPrimitiveAsset, LoadedSpeciesId } from './VegetationAssetLoader';
import { DEFAULT_VISUAL_TEST_ZONE_CONFIG } from './VegetationConfig';
import { VegetationPlacement } from './VegetationPlacement';
import type {
  VegetationInstanceTransform,
  VegetationQualitySettings,
  VegetationSpeciesId,
} from './VegetationTypes';

const SECTOR_SPAN_M = 720;

interface RouteSectorBatch {
  index: number;
  sStart: number;
  sEnd: number;
  built: boolean;
  center: THREE.Vector3;
  radiusM: number;
  group: THREE.Group;
  treeLod0Meshes: THREE.InstancedMesh[];
  treeLod1Meshes: THREE.InstancedMesh[];
  rockMeshes: THREE.InstancedMesh[];
  bushMeshes: THREE.InstancedMesh[];
  grassMeshes: THREE.InstancedMesh[];
  maxTreeCap: number;
  maxRockCap: number;
  maxBushCap: number;
  maxGrassCap: number;
}

/**
 * Expands the Phase 08 Visual Test Zone vegetation & geological craftsmanship smoothly along the
 * remaining 560 m -> 7,938 m Himalayan route using distance-culled 720 m instanced sectors.
 * Shares already-loaded GLB geometries/materials with VisualTestZoneManager (zero duplicate asset loads).
 */
export class RouteFoliageManager {
  public readonly group = new THREE.Group();
  private readonly sectors: RouteSectorBatch[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();

  private currentQuality: VegetationQualitySettings =
    DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.MEDIUM;
  private maxRenderDistM = 950;
  private lastCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private totalVisibleInstances = 0;
  private sharedAssets: Map<LoadedSpeciesId, LoadedPrimitiveAsset[]> | null = null;
  private terrainSampler: TerrainSampler | null = null;
  private roadSampler: RoadSampler | null = null;
  private exclusions: readonly StructureExclusionZone[] = [];
  private lastAppliedRoughness = -1;

  constructor() {
    this.group.name = 'HimalayanRouteFoliageSectors';
  }

  public init(
    scene: THREE.Scene,
    assets: Map<LoadedSpeciesId, LoadedPrimitiveAsset[]>,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    profile: QualityProfile,
    exclusions: readonly StructureExclusionZone[] = [],
  ): void {
    this.sharedAssets = assets;
    this.terrainSampler = terrainSampler;
    this.roadSampler = roadSampler;
    this.exclusions = exclusions;
    const totalRouteM = roadSampler.getRouteLength();
    const startAfterTestZoneM = DEFAULT_VISUAL_TEST_ZONE_CONFIG.roadEndM;
    this.currentQuality = DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap[profile.preset];

    // Register lightweight sector descriptors; build only the first 2 sectors upfront
    // and stream upcoming sectors lazily (max 1 per update) to prevent startup freezes.
    for (let sStart = startAfterTestZoneM; sStart < totalRouteM - 60; sStart += SECTOR_SPAN_M) {
      const sEnd = Math.min(totalRouteM - 30, sStart + SECTOR_SPAN_M);
      const midSample = roadSampler.getSampleAt((sStart + sEnd) * 0.5);
      const sectorIdx = this.sectors.length + 1;
      const sectorGroup = new THREE.Group();
      sectorGroup.name = `RouteVegSector-${sectorIdx}`;
      sectorGroup.visible = false;
      this.group.add(sectorGroup);

      const sector: RouteSectorBatch = {
        index: sectorIdx,
        sStart,
        sEnd,
        built: false,
        center: new THREE.Vector3(midSample.x, midSample.y, midSample.z),
        radiusM: SECTOR_SPAN_M * 0.58 + 185,
        group: sectorGroup,
        treeLod0Meshes: [],
        treeLod1Meshes: [],
        rockMeshes: [],
        bushMeshes: [],
        grassMeshes: [],
        maxTreeCap: 0,
        maxRockCap: 0,
        maxBushCap: 0,
        maxGrassCap: 0,
      };
      this.sectors.push(sector);
      if (sectorIdx <= 2) {
        this.buildSector(sector);
      }
    }

    this.applyQuality(profile);
    scene.add(this.group);
    this.update(roadSampler.getRoadPositionAt(24));
  }

  private buildSector(sector: RouteSectorBatch): void {
    if (sector.built || !this.sharedAssets || !this.terrainSampler || !this.roadSampler) return;
    sector.built = true;

    const assets = this.sharedAssets;
    const densityScale = 0.65;
    const sectorCfg = {
      ...DEFAULT_VISUAL_TEST_ZONE_CONFIG,
      seed: DEFAULT_VISUAL_TEST_ZONE_CONFIG.seed + sector.index * 97,
      roadStartM: sector.sStart,
      roadEndM: sector.sEnd,
      lateralRadiusM: 185,
      qualityMap: {
        ...DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap,
        ULTRA: {
          ...DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA,
          maxTrees: Math.round(
            DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA.maxTrees * densityScale,
          ),
          maxRocks: Math.round(
            DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA.maxRocks * densityScale,
          ),
          maxBushes: Math.round(
            DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA.maxBushes * densityScale,
          ),
          maxGrass: Math.round(DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA.maxGrass * 0.55),
        },
      },
    };

    const placement = VegetationPlacement.generate(
      sectorCfg,
      this.terrainSampler,
      this.roadSampler,
      this.exclusions,
    );

    const createInstancedForList = (
      list: VegetationInstanceTransform[],
      species: LoadedSpeciesId,
      castShadow: boolean,
      outTarget: THREE.InstancedMesh[],
    ) => {
      if (list.length === 0) return;
      const prims = assets.get(species) ?? [];
      for (const prim of prims) {
        const inst = new THREE.InstancedMesh(prim.geometry, prim.material, list.length);
        inst.name = `Route-${species}-s${sector.index}`;
        list.forEach((tr, idx) => {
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
        inst.castShadow = castShadow;
        inst.frustumCulled = true;
        sector.group.add(inst);
        outTarget.push(inst);
      }
    };

    const treeBySpecies = new Map<VegetationSpeciesId, VegetationInstanceTransform[]>();
    for (const tr of placement.trees) {
      const arr = treeBySpecies.get(tr.species) ?? [];
      arr.push(tr);
      treeBySpecies.set(tr.species, arr);
    }
    for (const [sp, list] of treeBySpecies.entries()) {
      createInstancedForList(list, sp, this.currentQuality.treeCastShadow, sector.treeLod0Meshes);
    }
    if (placement.trees.length > 0) {
      const lod1Transforms = placement.trees.map((tr) => ({
        ...tr,
        scaleY: tr.scaleY * (tr.species === 'pine_deodar_tall' ? 1.22 : 0.92),
      }));
      createInstancedForList(lod1Transforms, 'pine_deodar_lod1', false, sector.treeLod1Meshes);
    }

    const rocksBySpecies = new Map<VegetationSpeciesId, VegetationInstanceTransform[]>();
    for (const rk of placement.rocks) {
      const arr = rocksBySpecies.get(rk.species) ?? [];
      arr.push(rk);
      rocksBySpecies.set(rk.species, arr);
    }
    for (const [sp, list] of rocksBySpecies.entries()) {
      createInstancedForList(list, sp, this.currentQuality.rockCastShadow, sector.rockMeshes);
    }

    createInstancedForList(placement.bushes, 'alpine_bush_01', false, sector.bushMeshes);
    createInstancedForList(placement.grass, 'grass_cluster_01', false, sector.grassMeshes);

    sector.maxTreeCap = placement.trees.length;
    sector.maxRockCap = placement.rocks.length;
    sector.maxBushCap = placement.bushes.length;
    sector.maxGrassCap = placement.grass.length;

    this.applyQualityToSector(sector);
  }

  private applyQualityToSector(s: RouteSectorBatch): void {
    const ultra = DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap.ULTRA;
    const tRatio = this.currentQuality.maxTrees / ultra.maxTrees;
    const rRatio = this.currentQuality.maxRocks / ultra.maxRocks;
    const bRatio = this.currentQuality.maxBushes / ultra.maxBushes;
    const gRatio = this.currentQuality.maxGrass / ultra.maxGrass;

    const applyRatio = (meshes: THREE.InstancedMesh[], ratio: number, castShadow: boolean) => {
      for (const m of meshes) {
        m.count = Math.floor(m.instanceMatrix.count * ratio);
        m.visible = m.count > 0;
        m.castShadow = castShadow;
      }
    };

    applyRatio(s.treeLod0Meshes, tRatio, this.currentQuality.treeCastShadow);
    applyRatio(s.treeLod1Meshes, tRatio, false);
    applyRatio(s.rockMeshes, rRatio, this.currentQuality.rockCastShadow);
    applyRatio(s.bushMeshes, bRatio, false);
    applyRatio(s.grassMeshes, gRatio, false);
  }

  public applyQuality(profile: QualityProfile): void {
    this.currentQuality = DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap[profile.preset];
    this.maxRenderDistM =
      profile.preset === 'LOW'
        ? 560
        : profile.preset === 'MEDIUM'
          ? 760
          : profile.preset === 'HIGH'
            ? 940
            : 1080;

    for (const s of this.sectors) {
      if (s.built) {
        this.applyQualityToSector(s);
      }
    }

    this.lastCamPos.x = Number.POSITIVE_INFINITY;
  }

  public update(cameraPos: THREE.Vector3): void {
    if (this.sectors.length === 0) return;
    if (cameraPos.distanceToSquared(this.lastCamPos) < 225) return;
    this.lastCamPos.copy(cameraPos);

    let activeCount = 0;
    let builtThisTick = false;
    for (const s of this.sectors) {
      const dist = cameraPos.distanceTo(s.center);
      if (!s.built && !builtThisTick && dist - s.radiusM <= this.maxRenderDistM + 550) {
        this.buildSector(s);
        builtThisTick = true;
      }
      const visible = s.built && dist - s.radiusM <= this.maxRenderDistM;
      s.group.visible = visible;
      if (!visible) continue;

      const useLod0 = dist <= s.radiusM + this.currentQuality.lodSwitchDistanceM;
      for (const m of s.treeLod0Meshes) m.visible = useLod0 && m.count > 0;
      for (const m of s.treeLod1Meshes) m.visible = !useLod0 && m.count > 0;
      activeCount += Math.round(
        s.maxTreeCap * 0.5 + s.maxRockCap * 0.5 + s.maxBushCap * 0.4 + s.maxGrassCap * 0.4,
      );
    }
    this.totalVisibleInstances = activeCount;
  }

  public getActiveInstanceEstimate(): number {
    return this.totalVisibleInstances;
  }

  public setWeatherConditions(_windTimeS: number, windStrength: number, snow01: number): void {
    if (!this.sharedAssets) return;
    const targetRough = Math.max(0.45, 0.88 - windStrength * 0.04 + snow01 * 0.06);
    if (Math.abs(targetRough - this.lastAppliedRoughness) < 0.015) return;
    this.lastAppliedRoughness = targetRough;
    for (const prims of this.sharedAssets.values()) {
      for (const prim of prims) {
        prim.material.roughness = targetRough;
      }
    }
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (const s of this.sectors) {
      s.group.clear();
    }
    this.sectors.length = 0;
  }
}
