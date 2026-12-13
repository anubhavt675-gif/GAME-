import * as THREE from 'three';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import type { QualityProfile } from '@/types/graphics';
import { disposeObject3D } from '@utils/disposal';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { RoadCollision } from './RoadCollision';
import { DEFAULT_ROAD_CONFIG } from './RoadConfig';
import { type GeneratedRoadBundle, RoadGenerator } from './RoadGenerator';
import { RoadPath } from './RoadPath';
import { RoadSampler } from './RoadSampler';
import { getDefaultRoadIntegration } from './RoadTerrainIntegration';
import type {
  RoadCheckpoint,
  RoadDebugFlags,
  RoadHairpinInfo,
  RoadNetworkConfig,
  RoadQualitySettings,
  RoadStats,
} from './RoadTypes';

export interface RoadSpawnTransform {
  position: [number, number, number];
  yawRad: number;
  distanceM: number;
  surfaceY: number;
}

export class RoadManager {
  public readonly config: RoadNetworkConfig;
  public readonly roadPath: RoadPath;
  public readonly sampler: RoadSampler;

  private bundle: GeneratedRoadBundle | null = null;
  private collision: RoadCollision | null = null;
  private currentQuality: RoadQualitySettings;
  private maxRoadVisibleDistM = 1150;
  private readonly lastUpdatePos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private wireframe = false;
  private initialized = false;

  private debugGroup: THREE.Group | null = null;
  private centerlineOverlay: THREE.Object3D | null = null;
  private boundaryOverlay: THREE.Object3D | null = null;
  private corridorOverlay: THREE.Object3D | null = null;
  private checkpointOverlay: THREE.Object3D | null = null;

  private readonly debugFlags: RoadDebugFlags = {
    showCenterline: false,
    showBoundaries: false,
    showCorridor: false,
    showCheckpoints: false,
  };

  constructor(config: RoadNetworkConfig = DEFAULT_ROAD_CONFIG, existingPath?: RoadPath) {
    this.config = config;
    this.roadPath =
      existingPath ??
      (config === DEFAULT_ROAD_CONFIG
        ? getDefaultRoadIntegration().roadPath
        : new RoadPath(config));
    this.sampler = new RoadSampler(this.roadPath);
    this.currentQuality = config.qualityMap.MEDIUM;
  }

  public async init(
    scene: THREE.Scene,
    physicsWorld: PhysicsWorld,
    terrainSampler: TerrainSampler,
    qualityProfile: QualityProfile,
  ): Promise<void> {
    this.currentQuality = this.config.qualityMap[qualityProfile.preset];
    const terrainTier = DEFAULT_TERRAIN_CONFIG.qualityMap[qualityProfile.preset];
    this.maxRoadVisibleDistM = terrainTier.viewRadiusChunks * DEFAULT_TERRAIN_CONFIG.chunkSize - 45;

    this.bundle = await RoadGenerator.generate(
      this.config,
      terrainSampler,
      qualityProfile,
      this.currentQuality,
      this.roadPath,
    );
    this.bundle.materials.setWireframe(this.wireframe);
    scene.add(this.bundle.rootGroup);

    this.collision = new RoadCollision(physicsWorld);
    this.collision.registerGeometry(
      this.bundle.chunks.map((c) => ({ chunk: c.chunk, colliderData: c.colliderData })),
      this.bundle.barriers.colliderSpecs,
    );

    // Guarantee starting road chunk + adjacent approach chunk colliders exist before spawn
    this.collision.ensureChunkCollider(0);
    this.collision.ensureChunkCollider(1);

    const startPos = this.sampler.getRoadPositionAt(24);
    this.collision.updateAroundPosition(startPos, this.currentQuality.colliderRadiusM);
    this.updateChunkVisibility(startPos);

    this.debugGroup = new THREE.Group();
    this.debugGroup.name = 'RoadInspectorOverlays';
    scene.add(this.debugGroup);

    this.initialized = true;
  }

  public update(focusPos: THREE.Vector3, force = false): void {
    if (!this.initialized || !this.collision) return;
    if (!force && focusPos.distanceToSquared(this.lastUpdatePos) < 144) return;
    this.lastUpdatePos.copy(focusPos);
    this.collision.updateAroundPosition(focusPos, this.currentQuality.colliderRadiusM);
    this.updateChunkVisibility(focusPos);
  }

  public applyQuality(profile: QualityProfile): void {
    this.currentQuality = this.config.qualityMap[profile.preset];
    const terrainTier = DEFAULT_TERRAIN_CONFIG.qualityMap[profile.preset];
    this.maxRoadVisibleDistM = terrainTier.viewRadiusChunks * DEFAULT_TERRAIN_CONFIG.chunkSize - 45;
    this.lastUpdatePos.x = Number.POSITIVE_INFINITY;
    if (!this.bundle) return;

    this.bundle.materials.applyQuality(profile, this.currentQuality);
    this.bundle.markings.setReflectorsEnabled(this.currentQuality.enableReflectors);
    this.bundle.barriers.applyQuality(this.currentQuality);

    for (const c of this.bundle.chunks) {
      c.asphaltMesh.castShadow = this.currentQuality.castShadow;
      c.shoulderMesh.castShadow = this.currentQuality.castShadow;
    }
  }

  private updateChunkVisibility(focusPos: THREE.Vector3): void {
    if (!this.bundle) return;
    const maxDist = this.maxRoadVisibleDistM;
    for (const c of this.bundle.chunks) {
      const [cx, , cz] = c.chunk.center;
      const edgeDist = Math.hypot(cx - focusPos.x, cz - focusPos.z) - c.chunk.radius;
      const visible = edgeDist <= maxDist;
      c.group.visible = visible;
      this.bundle.markings.setChunkVisible(c.chunk.index, visible);
    }
    this.bundle.barriers.updateVisibility(focusPos, maxDist);
  }

  public setWireframe(enabled: boolean): void {
    this.wireframe = enabled;
    this.bundle?.materials.setWireframe(enabled);
  }

  public setWeatherConditions(wetness01: number, snow01: number, puddleDetail01: number): void {
    this.bundle?.materials.setWeatherConditions(wetness01, snow01, puddleDetail01);
  }

  public getSpawnTransform(distanceM = 24, clearanceY = 1.05): RoadSpawnTransform {
    const pos = this.sampler.getRoadPositionAt(distanceM);
    const yawRad = this.sampler.getRoadYawAt(distanceM);
    return {
      position: [pos.x, pos.y + this.config.crownHeightM + clearanceY, pos.z],
      yawRad,
      distanceM,
      surfaceY: pos.y + this.config.crownHeightM,
    };
  }

  public getCheckpoints(): RoadCheckpoint[] {
    return this.roadPath.checkpoints;
  }

  public getHairpins(): RoadHairpinInfo[] {
    return this.roadPath.hairpins;
  }

  public setDebugFlags(partial: Partial<RoadDebugFlags>): RoadDebugFlags {
    Object.assign(this.debugFlags, partial);
    this.syncDebugOverlays();
    return { ...this.debugFlags };
  }

  public getDebugFlags(): RoadDebugFlags {
    return { ...this.debugFlags };
  }

  private syncDebugOverlays(): void {
    if (!this.debugGroup) return;

    if (this.debugFlags.showCenterline) {
      if (!this.centerlineOverlay) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < this.roadPath.samples.length; i += 2) {
          const s = this.roadPath.samples[i]!;
          pts.push(new THREE.Vector3(s.x, s.surfaceY + 0.45, s.z));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({ color: 0xf6a12b });
        this.centerlineOverlay = new THREE.Line(geo, mat);
        this.centerlineOverlay.name = 'RoadDebugCenterline';
        this.debugGroup.add(this.centerlineOverlay);
      }
      this.centerlineOverlay.visible = true;
    } else if (this.centerlineOverlay) {
      this.centerlineOverlay.visible = false;
    }

    if (this.debugFlags.showBoundaries) {
      if (!this.boundaryOverlay) {
        const grp = new THREE.Group();
        grp.name = 'RoadDebugBoundaries';
        const leftPts: THREE.Vector3[] = [];
        const rightPts: THREE.Vector3[] = [];
        for (let i = 0; i < this.roadPath.samples.length; i += 2) {
          const s = this.roadPath.samples[i]!;
          const hw = s.width * 0.5;
          leftPts.push(new THREE.Vector3(s.x - s.rx * hw, s.surfaceY + 0.3, s.z - s.rz * hw));
          rightPts.push(new THREE.Vector3(s.x + s.rx * hw, s.surfaceY + 0.3, s.z + s.rz * hw));
        }
        const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftPts), mat));
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightPts), mat));
        this.boundaryOverlay = grp;
        this.debugGroup.add(grp);
      }
      this.boundaryOverlay.visible = true;
    } else if (this.boundaryOverlay) {
      this.boundaryOverlay.visible = false;
    }

    if (this.debugFlags.showCorridor) {
      if (!this.corridorOverlay) {
        const grp = new THREE.Group();
        grp.name = 'RoadDebugCorridor';
        const halfCorridor =
          this.config.roadWidth * 0.5 +
          this.config.shoulderWidth +
          this.config.embankmentBlendWidth;
        const leftPts: THREE.Vector3[] = [];
        const rightPts: THREE.Vector3[] = [];
        for (let i = 0; i < this.roadPath.samples.length; i += 3) {
          const s = this.roadPath.samples[i]!;
          leftPts.push(
            new THREE.Vector3(s.x - s.rx * halfCorridor, s.y + 0.35, s.z - s.rz * halfCorridor),
          );
          rightPts.push(
            new THREE.Vector3(s.x + s.rx * halfCorridor, s.y + 0.35, s.z + s.rz * halfCorridor),
          );
        }
        const mat = new THREE.LineBasicMaterial({ color: 0xe879f9 });
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(leftPts), mat));
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rightPts), mat));
        this.corridorOverlay = grp;
        this.debugGroup.add(grp);
      }
      this.corridorOverlay.visible = true;
    } else if (this.corridorOverlay) {
      this.corridorOverlay.visible = false;
    }

    if (this.debugFlags.showCheckpoints) {
      if (!this.checkpointOverlay) {
        const grp = new THREE.Group();
        grp.name = 'RoadDebugCheckpoints';
        const pillarGeo = new THREE.CylinderGeometry(0.45, 0.45, 18, 12);
        const pillarMat = new THREE.MeshBasicMaterial({
          color: 0xf6a12b,
          transparent: true,
          opacity: 0.55,
        });
        const ringGeo = new THREE.RingGeometry(4.2, 4.9, 28);
        ringGeo.rotateX(-Math.PI * 0.5);

        for (const cp of this.roadPath.checkpoints) {
          const pillar = new THREE.Mesh(pillarGeo, pillarMat);
          pillar.position.set(cp.position[0], cp.position[1] + 9, cp.position[2]);
          const ring = new THREE.Mesh(ringGeo, pillarMat);
          ring.position.set(cp.position[0], cp.position[1] + 0.25, cp.position[2]);
          grp.add(pillar, ring);
        }
        this.checkpointOverlay = grp;
        this.debugGroup.add(grp);
      }
      this.checkpointOverlay.visible = true;
    } else if (this.checkpointOverlay) {
      this.checkpointOverlay.visible = false;
    }
  }

  public getMinimapPath(step = 8): Array<{ x: number; z: number }> {
    const out: Array<{ x: number; z: number }> = [];
    const samples = this.roadPath.samples;
    for (let i = 0; i < samples.length; i += Math.max(1, step)) {
      const s = samples[i];
      if (s) {
        out.push({ x: Number(s.x.toFixed(1)), z: Number(s.z.toFixed(1)) });
      }
    }
    const last = samples[samples.length - 1];
    if (last) {
      out.push({ x: Number(last.x.toFixed(1)), z: Number(last.z.toFixed(1)) });
    }
    return out;
  }

  public getStats(focusPos: THREE.Vector3): RoadStats {
    const nearest = this.sampler.getNearestRoadPoint(focusPos);
    const onRoad = nearest.absLateralDist <= nearest.sample.width * 0.5 + 0.75;

    return {
      routeLengthM: Math.round(this.roadPath.totalLength),
      hairpinCount: this.roadPath.hairpins.length,
      chunkCount: this.roadPath.chunks.length,
      activeRoadColliders: this.collision?.getActiveRoadColliderCount() ?? 0,
      activeBarrierColliders: this.collision?.getActiveBarrierColliderCount() ?? 0,
      currentRoadDistanceM: Math.round(nearest.distance),
      currentRoadElevationM: Math.round(nearest.surfaceY),
      currentRoadSlopeDeg: Number(((nearest.sample.slopeRad * 180) / Math.PI).toFixed(1)),
      currentSegmentIndex: nearest.segmentIndex,
      lateralOffsetM: Number(nearest.lateralOffset.toFixed(1)),
      onRoad,
    };
  }

  public dispose(): void {
    this.initialized = false;

    this.collision?.dispose();
    this.collision = null;

    if (this.bundle) {
      this.bundle.rootGroup.removeFromParent();
      disposeObject3D(this.bundle.rootGroup);
      this.bundle.materials.dispose();
      this.bundle = null;
    }

    if (this.debugGroup) {
      this.debugGroup.removeFromParent();
      disposeObject3D(this.debugGroup);
      this.debugGroup = null;
    }
    this.centerlineOverlay = null;
    this.boundaryOverlay = null;
    this.corridorOverlay = null;
    this.checkpointOverlay = null;
  }
}
