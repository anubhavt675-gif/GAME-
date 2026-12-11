import * as THREE from 'three';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import type { QualityProfile } from '@/types/graphics';
import { DistantMountainRing } from './DistantMountainRing';
import { HeightmapGenerator } from './HeightmapGenerator';
import { TerrainChunkManager } from './TerrainChunkManager';
import { TerrainCollision } from './TerrainCollision';
import { DEFAULT_TERRAIN_CONFIG } from './TerrainConfig';
import { TerrainGenerator } from './TerrainGenerator';
import { TerrainLOD } from './TerrainLOD';
import { TerrainMaterial } from './TerrainMaterial';
import { TerrainSampler } from './TerrainSampler';
import type { TerrainQualitySettings, TerrainStats, TerrainWorldConfig } from './TerrainTypes';

export interface TerrainInitProgress {
  step: 'generator' | 'materials' | 'chunks' | 'colliders' | 'ready';
  ratio: number;
  label: string;
}

export class TerrainManager {
  public readonly config: TerrainWorldConfig;
  public readonly heightmap: HeightmapGenerator;
  public readonly generator: TerrainGenerator;
  public readonly lod = new TerrainLOD();

  public material: TerrainMaterial | null = null;
  public collision: TerrainCollision | null = null;
  public chunkManager: TerrainChunkManager | null = null;
  public distantRing: DistantMountainRing | null = null;
  public sampler: TerrainSampler;

  private currentQuality: TerrainQualitySettings;
  private wireframe = false;
  private showChunkBounds = false;
  private initialized = false;

  constructor(config: TerrainWorldConfig = DEFAULT_TERRAIN_CONFIG) {
    this.config = config;
    this.heightmap = new HeightmapGenerator(config);
    this.generator = new TerrainGenerator(config);
    this.currentQuality = config.qualityMap.MEDIUM;
    this.sampler = new TerrainSampler(this.heightmap);
  }

  public async init(
    scene: THREE.Scene,
    physicsWorld: PhysicsWorld,
    qualityProfile: QualityProfile,
    onProgress?: (progress: TerrainInitProgress) => void,
    sunDirection: THREE.Vector3 = new THREE.Vector3(0.62, 0.56, 0.54).normalize(),
    maxFragmentTextures = 16,
  ): Promise<void> {
    this.currentQuality = this.config.qualityMap[qualityProfile.preset];

    onProgress?.({
      step: 'generator',
      ratio: 0.15,
      label: 'Initializing terrain generator & worker pool...',
    });
    await this.generator.init(this.currentQuality.maxConcurrentJobs);

    onProgress?.({
      step: 'materials',
      ratio: 0.35,
      label: 'Preparing PBR Himalayan terrain materials...',
    });
    this.material = await TerrainMaterial.create(
      qualityProfile,
      this.currentQuality,
      maxFragmentTextures,
    );
    this.material.setWireframe(this.wireframe);

    this.distantRing = new DistantMountainRing(this.config.seed, sunDirection);
    this.distantRing.setWireframe(this.wireframe);
    scene.add(this.distantRing.mesh);

    this.collision = new TerrainCollision(physicsWorld, this.heightmap, this.config.chunkSize);
    this.chunkManager = new TerrainChunkManager(
      this.config,
      this.material.material,
      this.generator,
      this.collision,
      this.lod,
      this.currentQuality,
    );
    this.chunkManager.setShowChunkBounds(this.showChunkBounds);
    scene.add(this.chunkManager.group);

    this.sampler = new TerrainSampler(this.heightmap, (cx, cz) =>
      Boolean(this.chunkManager?.isChunkLoaded(cx, cz)),
    );

    const preloadRadius = Math.min(2, this.currentQuality.viewRadiusChunks);
    onProgress?.({
      step: 'chunks',
      ratio: 0.5,
      label: 'Generating mountain heightmap & loading spawn chunks...',
    });

    await this.chunkManager.preloadArea(
      this.config.baseCamp.x,
      this.config.baseCamp.z,
      preloadRadius,
      (done, total) => {
        const chunkRatio = total > 0 ? done / total : 1;
        onProgress?.({
          step: done >= total ? 'colliders' : 'chunks',
          ratio: 0.5 + chunkRatio * 0.45,
          label: `Loading terrain chunks & colliders (${done}/${total})...`,
        });
      },
    );

    this.initialized = true;
    onProgress?.({
      step: 'ready',
      ratio: 1,
      label: 'Mountain terrain ready',
    });
  }

  public update(focusPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    if (!this.initialized || !this.chunkManager) return;
    this.chunkManager.update(focusPos, camera);
  }

  public applyQuality(profile: QualityProfile): void {
    this.currentQuality = this.config.qualityMap[profile.preset];
    this.material?.applyQuality(profile, this.currentQuality);
    this.chunkManager?.setQuality(this.currentQuality);
  }

  public setWireframe(enabled: boolean): void {
    this.wireframe = enabled;
    this.material?.setWireframe(enabled);
    this.distantRing?.setWireframe(enabled);
  }

  public isWireframe(): boolean {
    return this.wireframe;
  }

  public setShowChunkBounds(enabled: boolean): void {
    this.showChunkBounds = enabled;
    this.chunkManager?.setShowChunkBounds(enabled);
  }

  public isShowChunkBounds(): boolean {
    return this.showChunkBounds;
  }

  public getStats(focusPos: THREE.Vector3): TerrainStats {
    return {
      loadedChunks: this.chunkManager?.getLoadedChunkCount() ?? 0,
      pendingJobs: this.generator.getPendingJobCount(),
      activeColliders: this.collision?.getActiveColliderCount() ?? 0,
      cachedChunks: this.chunkManager?.getCachedChunkCount() ?? 0,
      seed: this.config.seed,
      currentElevation: this.sampler.getHeightAt(focusPos.x, focusPos.z),
      currentSlopeDeg: this.sampler.getSlopeAt(focusPos.x, focusPos.z),
      currentSurfaceType: this.sampler.getSurfaceTypeAt(focusPos.x, focusPos.z),
    };
  }

  public dispose(): void {
    this.initialized = false;
    this.distantRing?.dispose();
    this.distantRing = null;
    this.chunkManager?.dispose();
    this.chunkManager = null;
    this.collision?.dispose();
    this.collision = null;
    this.material?.dispose();
    this.material = null;
    this.generator.dispose();
  }
}
