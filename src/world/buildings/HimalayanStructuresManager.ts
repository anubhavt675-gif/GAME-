import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { QualityProfile } from '@/types/graphics';
import type { RoadSampler } from '@world/roads/RoadSampler';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import { buildIndianRoadsideProps, type IndianRoadsideBundle } from './IndianRoadsideProps';

export interface BuildingPlacement {
  id: string;
  assetUrl: string;
  position: [number, number, number];
  rotationYRad: number;
  scale: number;
}

export interface IStructureManager {
  spawnStructure(spec: BuildingPlacement): Promise<void>;
  removeStructure(id: string): void;
  dispose(): void;
}

export interface StructureExclusionZone {
  x: number;
  z: number;
  radiusM: number;
}

export interface StructureColliderBox {
  tag: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  rotationEuler: [number, number, number];
}

interface PlacedStructureRecord {
  id: string;
  root: THREE.Object3D;
  center: THREE.Vector3;
  maxVisDistM: number;
}

const STRUCTURE_SPECS = {
  dhaba: '/models/buildings/dhaba_stall.glb',
  house: '/models/buildings/mountain_house.glb',
  warehouse: '/models/buildings/cargo_warehouse.glb',
  pole: '/models/buildings/utility_pole.glb',
  retainingWall: '/models/buildings/retaining_wall.glb',
  signboard: '/models/buildings/road_signboard.glb',
} as const;

/**
 * Populates authentic Himalayan roadside settlements (dhabas, stone houses, cargo depots,
 * stone retaining walls, utility poles, and mountain pass signage) grounded cleanly into terrain
 * slopes with zero road/barrier overlap and distance-culled visibility.
 */
export class HimalayanStructuresManager implements IStructureManager {
  public readonly group = new THREE.Group();
  private readonly structures: PlacedStructureRecord[] = [];
  private readonly exclusionZones: StructureExclusionZone[] = [];
  private readonly colliderBoxes: StructureColliderBox[] = [];
  private readonly spawnedMap = new Map<string, THREE.Object3D>();
  private readonly utilityPolePool: THREE.Matrix4[] = [];
  private readonly lanternMaterials = new Set<THREE.MeshStandardMaterial>();
  private readonly nightLights: THREE.PointLight[] = [];
  private utilityPoleMesh: THREE.InstancedMesh | null = null;
  private indianProps: IndianRoadsideBundle | null = null;

  private resourceManager: ResourceManager | null = null;
  private lastCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private visDistScale = 1.0;
  private nightUpdateAccum = 0;

  constructor() {
    this.group.name = 'HimalayanRoadsideStructures';
    for (let i = 0; i < 2; i++) {
      const pt = new THREE.PointLight(0xffb457, 0, 28, 1.8);
      pt.castShadow = false;
      pt.name = `VillageNightLight-${i + 1}`;
      pt.visible = false;
      this.nightLights.push(pt);
      this.group.add(pt);
    }
  }

  public async init(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    profile: QualityProfile,
  ): Promise<void> {
    this.resourceManager = resourceManager;
    this.applyQuality(profile);

    const minRoadClearance =
      DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + DEFAULT_ROAD_CONFIG.shoulderWidth + 2.2;

    const placeLandmark = async (
      id: string,
      url: string,
      roadDistM: number,
      side: -1 | 1,
      lateralExtraM: number,
      probeRadiusM: number,
      maxVisDistM: number,
      scale = 1.0,
      faceOpposite = false,
    ) => {
      const sample = roadSampler.getSampleAt(roadDistM);
      const latOffset = minRoadClearance + lateralExtraM;
      const wx = sample.x + sample.rx * latOffset * side;
      const wz = sample.z + sample.rz * latOffset * side;

      const nearest = roadSampler.getNearestRoadPoint({ x: wx, z: wz });
      if (nearest.absLateralDist < minRoadClearance + probeRadiusM * 0.45) {
        return;
      }

      // Sink below minimum terrain corner height so deep stone foundation skirts never float on slopes
      const centerY = terrainSampler.getHeightAt(wx, wz);
      const minFootY = Math.min(
        centerY,
        terrainSampler.getHeightAt(wx + probeRadiusM, wz),
        terrainSampler.getHeightAt(wx - probeRadiusM, wz),
        terrainSampler.getHeightAt(wx, wz + probeRadiusM),
        terrainSampler.getHeightAt(wx, wz - probeRadiusM),
      );

      // Face structure entrance cleanly toward the highway centerline
      const toRoadX = -sample.rx * side * (faceOpposite ? -1 : 1);
      const toRoadZ = -sample.rz * side * (faceOpposite ? -1 : 1);
      const rotY = Math.atan2(toRoadX, toRoadZ);

      try {
        const gltf = await resourceManager.loadGLTF(url);
        const clone = gltf.scene.clone(true);
        clone.name = id;
        clone.position.set(wx, minFootY + 0.15, wz);
        clone.rotation.set(0, rotY, 0);
        clone.scale.setScalar(scale);
        clone.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            c.castShadow = profile.shadowsEnabled && profile.preset !== 'LOW';
            c.receiveShadow = true;
            const mats = Array.isArray(c.material) ? c.material : [c.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial && m.name.includes('Lantern')) {
                this.lanternMaterials.add(m);
              }
            }
          }
        });
        this.group.add(clone);
        this.spawnedMap.set(id, clone);
        this.structures.push({
          id,
          root: clone,
          center: new THREE.Vector3(wx, minFootY, wz),
          maxVisDistM,
        });
        this.exclusionZones.push({
          x: wx,
          z: wz,
          radiusM: Math.max(4.5, probeRadiusM * 1.45),
        });
        if (probeRadiusM >= 1.8) {
          this.colliderBoxes.push({
            tag: `structure-${id}`,
            position: [wx, minFootY + 2.1, wz],
            halfExtents: [probeRadiusM * 0.9, 2.2, probeRadiusM * 0.85],
            rotationEuler: [0, rotY, 0],
          });
        }
      } catch (err) {
        console.warn(`[HimalayanStructuresManager] Failed to load "${url}":`, err);
      }
    };

    const placements: Array<Promise<void>> = [
      // Base Camp Depot & Garhwal Pass Welcome Signboard
      placeLandmark('base-warehouse', STRUCTURE_SPECS.warehouse, 36, -1, 10.5, 5.2, 850, 1.0),
      placeLandmark('base-dhaba', STRUCTURE_SPECS.dhaba, 72, 1, 7.2, 3.6, 820, 1.0),
      placeLandmark('base-pass-sign', STRUCTURE_SPECS.signboard, 94, -1, 1.8, 1.2, 650, 1.0, true),

      // Lower Forest Settlement inside Visual Test Zone (300..520 m)
      placeLandmark('testzone-house-1', STRUCTURE_SPECS.house, 315, -1, 8.0, 4.4, 850, 0.96),
      placeLandmark('testzone-house-2', STRUCTURE_SPECS.house, 348, 1, 9.2, 4.4, 850, 1.02),
      placeLandmark('testzone-dhaba', STRUCTURE_SPECS.dhaba, 412, -1, 6.8, 3.6, 820, 1.0),
      placeLandmark(
        'testzone-retaining-wall',
        STRUCTURE_SPECS.retainingWall,
        468,
        1,
        1.2,
        1.8,
        720,
        1.0,
      ),

      // Mid-Route Himalayan Mountain Hamlets & Tea Stops
      placeLandmark('mid-dhaba-1', STRUCTURE_SPECS.dhaba, 1460, 1, 7.2, 3.6, 820, 1.0),
      placeLandmark('mid-house-1', STRUCTURE_SPECS.house, 1495, -1, 8.6, 4.4, 850, 1.0),
      placeLandmark('mid-retaining-1', STRUCTURE_SPECS.retainingWall, 2320, -1, 1.2, 1.8, 720, 1.0),
      placeLandmark('mid-house-2', STRUCTURE_SPECS.house, 3260, 1, 8.8, 4.4, 850, 0.98),
      placeLandmark('mid-dhaba-2', STRUCTURE_SPECS.dhaba, 5240, -1, 7.5, 3.6, 820, 1.0),

      // Alpine Summit Cargo Destination Pad
      placeLandmark('summit-warehouse', STRUCTURE_SPECS.warehouse, 7820, 1, 9.8, 5.2, 920, 1.0),
      placeLandmark('summit-dhaba', STRUCTURE_SPECS.dhaba, 7870, -1, 7.2, 3.6, 850, 0.95),
    ];

    await Promise.all(placements);
    await this.buildUtilityPoles(resourceManager, terrainSampler, roadSampler, profile);

    this.indianProps = buildIndianRoadsideProps(
      terrainSampler,
      roadSampler,
      profile.shadowsEnabled && profile.preset !== 'LOW',
    );
    for (const s of this.indianProps.structures) {
      this.group.add(s.root);
      this.structures.push(s);
    }
    for (const ez of this.indianProps.exclusionZones) {
      this.exclusionZones.push(ez);
    }

    scene.add(this.group);
    this.update(roadSampler.getRoadPositionAt(24));
  }

  private async buildUtilityPoles(
    resourceManager: ResourceManager,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    profile: QualityProfile,
  ): Promise<void> {
    try {
      const gltf = await resourceManager.loadGLTF(STRUCTURE_SPECS.pole);
      let poleGeo: THREE.BufferGeometry | null = null;
      let poleMat: THREE.Material | THREE.Material[] | null = null;

      gltf.scene.traverse((c) => {
        if (!poleGeo && c instanceof THREE.Mesh) {
          poleGeo = c.geometry;
          poleMat = c.material;
        }
      });
      if (!poleGeo || !poleMat) return;

      const dummy = new THREE.Object3D();
      const totalM = roadSampler.getRouteLength();
      const offsetLat =
        DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + DEFAULT_ROAD_CONFIG.shoulderWidth + 2.4;

      for (let d = 55; d < totalM - 80; d += 92) {
        const s = roadSampler.getSampleAt(d);
        if (s.isHairpin) continue;
        const side: -1 | 1 = 1;
        const px = s.x + s.rx * offsetLat * side;
        const pz = s.z + s.rz * offsetLat * side;
        const py = terrainSampler.getHeightAt(px, pz);

        dummy.position.set(px, py - 0.3, pz);
        dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
        dummy.updateMatrix();
        this.utilityPolePool.push(dummy.matrix.clone());
      }

      if (this.utilityPolePool.length > 0) {
        const inst = new THREE.InstancedMesh(poleGeo, poleMat, this.utilityPolePool.length);
        inst.name = 'HimalayanUtilityPoles';
        inst.castShadow = profile.shadowsEnabled && profile.preset !== 'LOW';
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        this.utilityPoleMesh = inst;
        this.group.add(inst);
      }
    } catch (err) {
      console.warn('[HimalayanStructuresManager] Failed to load utility pole GLB:', err);
    }
  }

  public applyQuality(profile: QualityProfile): void {
    this.visDistScale = profile.preset === 'LOW' ? 0.65 : profile.preset === 'MEDIUM' ? 0.85 : 1.05;
    const castShadow = profile.shadowsEnabled && profile.preset !== 'LOW';

    for (const s of this.structures) {
      s.root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = castShadow;
        }
      });
    }
    if (this.utilityPoleMesh) {
      this.utilityPoleMesh.castShadow = castShadow;
    }
    this.lastCamPos.x = Number.POSITIVE_INFINITY;
  }

  public update(cameraPos: THREE.Vector3): void {
    if (cameraPos.distanceToSquared(this.lastCamPos) < 40 * 40) return;
    this.lastCamPos.copy(cameraPos);

    for (const s of this.structures) {
      const dist = cameraPos.distanceTo(s.center);
      s.root.visible = dist <= s.maxVisDistM * this.visDistScale;
    }

    if (this.utilityPoleMesh && this.utilityPolePool.length > 0) {
      const maxDistSq = (760 * this.visDistScale) ** 2;
      let count = 0;
      for (let i = 0; i < this.utilityPolePool.length; i++) {
        const m = this.utilityPolePool[i]!;
        const dx = m.elements[12]! - cameraPos.x;
        const dz = m.elements[14]! - cameraPos.z;
        if (dx * dx + dz * dz <= maxDistSq) {
          this.utilityPoleMesh.setMatrixAt(count++, m);
        }
      }
      this.utilityPoleMesh.count = count;
      this.utilityPoleMesh.visible = count > 0;
      this.utilityPoleMesh.instanceMatrix.needsUpdate = true;
      if (count > 0) {
        this.utilityPoleMesh.computeBoundingBox();
        this.utilityPoleMesh.computeBoundingSphere();
      }
    }
  }

  public async spawnStructure(spec: BuildingPlacement): Promise<void> {
    if (!this.resourceManager) return;
    const gltf = await this.resourceManager.loadGLTF(spec.assetUrl);
    const clone = gltf.scene.clone(true);
    clone.name = spec.id;
    clone.position.set(...spec.position);
    clone.rotation.set(0, spec.rotationYRad, 0);
    clone.scale.setScalar(spec.scale);
    this.group.add(clone);
    this.spawnedMap.set(spec.id, clone);
    this.structures.push({
      id: spec.id,
      root: clone,
      center: new THREE.Vector3(...spec.position),
      maxVisDistM: 900,
    });
  }

  public removeStructure(id: string): void {
    const obj = this.spawnedMap.get(id);
    if (!obj) return;
    obj.removeFromParent();
    this.spawnedMap.delete(id);
  }

  public getExclusionZones(): readonly StructureExclusionZone[] {
    return this.exclusionZones;
  }

  public getColliderSpecs(): readonly StructureColliderBox[] {
    return this.colliderBoxes;
  }

  public setNightIllumination(
    nightFactor01: number,
    cameraPos: THREE.Vector3,
    maxDynamicLights: number,
  ): void {
    const night = Math.max(0, Math.min(1, nightFactor01));
    const emissiveGain = 0.25 + night * 2.6;
    for (const mat of this.lanternMaterials) {
      mat.emissive.setHex(0xffa640);
      mat.emissiveIntensity = emissiveGain;
    }

    if (night < 0.12 || maxDynamicLights <= 0) {
      for (const l of this.nightLights) {
        l.visible = false;
        l.intensity = 0;
      }
      return;
    }

    // Throttle closest-building light tracking to ~4Hz
    this.nightUpdateAccum++;
    if (this.nightUpdateAccum % 15 !== 1 && this.nightLights[0]?.visible) {
      for (const l of this.nightLights) {
        if (l.visible) l.intensity = night * 9.5;
      }
      return;
    }

    const sorted: Array<{ distSq: number; center: THREE.Vector3 }> = [];
    for (const s of this.structures) {
      if (!s.root.visible || s.id.includes('retaining') || s.id.includes('sign')) continue;
      const dx = s.center.x - cameraPos.x;
      const dz = s.center.z - cameraPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= 95 * 95) {
        sorted.push({ distSq: dSq, center: s.center });
      }
    }
    sorted.sort((a, b) => a.distSq - b.distSq);

    const activeCap = Math.min(maxDynamicLights, this.nightLights.length);
    for (let i = 0; i < this.nightLights.length; i++) {
      const light = this.nightLights[i]!;
      const target = i < activeCap ? sorted[i] : undefined;
      if (target) {
        light.position.set(target.center.x, target.center.y + 3.4, target.center.z);
        light.intensity = night * 9.5;
        light.visible = true;
      } else {
        light.visible = false;
        light.intensity = 0;
      }
    }
  }

  public dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
    this.structures.length = 0;
    this.exclusionZones.length = 0;
    this.colliderBoxes.length = 0;
    this.spawnedMap.clear();
    this.lanternMaterials.clear();
    for (const l of this.nightLights) l.dispose();
    this.nightLights.length = 0;
    this.indianProps?.dispose();
    this.indianProps = null;
    this.utilityPolePool.length = 0;
    this.utilityPoleMesh = null;
  }
}
