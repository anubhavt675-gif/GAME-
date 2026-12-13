import * as THREE from 'three';
import { TerrainChunk } from './TerrainChunk';
import type { TerrainCollision } from './TerrainCollision';
import type { TerrainGenerator } from './TerrainGenerator';
import type { TerrainLOD } from './TerrainLOD';
import type {
  TerrainChunkGeometryData,
  TerrainQualitySettings,
  TerrainWorldConfig,
} from './TerrainTypes';

interface DesiredChunkEntry {
  key: string;
  chunkX: number;
  chunkZ: number;
  lodLevel: number;
  segments: number;
  distSq: number;
  needsCollider: boolean;
}

export class TerrainChunkManager {
  public readonly group = new THREE.Group();

  private readonly config: TerrainWorldConfig;
  private readonly material: THREE.Material;
  private readonly generator: TerrainGenerator;
  private readonly collision: TerrainCollision;
  private readonly lodSelector: TerrainLOD;

  private readonly activeChunks = new Map<string, TerrainChunk>();
  private readonly lruCache = new Map<string, TerrainChunkGeometryData>();
  private readonly desiredKeysScratch = new Set<string>();
  private readonly desiredListScratch: DesiredChunkEntry[] = [];
  private readonly unloadKeysScratch: string[] = [];
  private readonly lastStreamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly frustum = new THREE.Frustum();
  private readonly projMatrix = new THREE.Matrix4();
  private readonly tempBox = new THREE.Box3();

  private quality: TerrainQualitySettings;
  private showChunkBounds = false;
  private maxCacheEntries = 64;
  private disposed = false;

  private readonly halfWorldChunksMin: number;
  private readonly halfWorldChunksMax: number;

  constructor(
    config: TerrainWorldConfig,
    material: THREE.Material,
    generator: TerrainGenerator,
    collision: TerrainCollision,
    lodSelector: TerrainLOD,
    initialQuality: TerrainQualitySettings,
  ) {
    this.config = config;
    this.material = material;
    this.generator = generator;
    this.collision = collision;
    this.lodSelector = lodSelector;
    this.quality = initialQuality;

    this.group.name = 'HimalayanTerrainChunks';

    const halfChunks = Math.floor(config.worldSize / (2 * config.chunkSize));
    this.halfWorldChunksMin = -halfChunks;
    this.halfWorldChunksMax = halfChunks;
  }

  public static chunkKey(chunkX: number, chunkZ: number): string {
    return `${chunkX},${chunkZ}`;
  }

  public isChunkLoaded(chunkX: number, chunkZ: number): boolean {
    return this.activeChunks.has(TerrainChunkManager.chunkKey(chunkX, chunkZ));
  }

  public getLoadedChunkCount(): number {
    return this.activeChunks.size;
  }

  public getCachedChunkCount(): number {
    return this.lruCache.size;
  }

  public setQuality(quality: TerrainQualitySettings): void {
    this.quality = quality;
    this.generator.setMaxConcurrentJobs(quality.maxConcurrentJobs);
    this.lastStreamPos.x = Number.POSITIVE_INFINITY;
  }

  public setShowChunkBounds(enabled: boolean): void {
    this.showChunkBounds = enabled;
    for (const chunk of this.activeChunks.values()) {
      chunk.setShowBounds(enabled);
    }
  }

  public async preloadArea(
    centerX: number,
    centerZ: number,
    radiusChunks: number,
    onStep?: (done: number, total: number) => void,
  ): Promise<void> {
    const centerCX = this.worldToChunkCoord(centerX);
    const centerCZ = this.worldToChunkCoord(centerZ);

    const targets: Array<{ cx: number; cz: number; dist: number }> = [];
    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        const cx = centerCX + dx;
        const cz = centerCZ + dz;
        if (!this.isChunkInWorld(cx, cz)) continue;
        const dist = Math.hypot(
          cx * this.config.chunkSize - centerX,
          cz * this.config.chunkSize - centerZ,
        );
        targets.push({ cx, cz, dist });
      }
    }

    targets.sort((a, b) => a.dist - b.dist);

    let completed = 0;
    const total = targets.length;

    await Promise.all(
      targets.map(async ({ cx, cz, dist }) => {
        const key = TerrainChunkManager.chunkKey(cx, cz);
        const { lodLevel, segments } = this.lodSelector.selectLOD(dist, this.quality);
        const needsCollider =
          Math.abs(cx - centerCX) <= this.quality.colliderRadiusChunks &&
          Math.abs(cz - centerCZ) <= this.quality.colliderRadiusChunks;

        const data = await this.loadOrGenerateChunkData(key, cx, cz, lodLevel, segments, dist);
        if (this.disposed) return;

        this.mountChunkMesh(key, cx, cz, data);
        if (needsCollider) {
          this.collision.ensureChunkCollider(
            key,
            cx,
            cz,
            data.collisionSegments,
            data.collisionHeights,
          );
        }

        completed++;
        onStep?.(completed, total);
      }),
    );
  }

  public update(focusPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    if (this.disposed) return;

    // Lightweight frustum visibility culling for already-mounted chunks every frame
    camera.updateMatrixWorld();
    this.projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projMatrix);

    const movedSq =
      (focusPos.x - this.lastStreamPos.x) ** 2 + (focusPos.z - this.lastStreamPos.z) ** 2;
    if (movedSq < 196 && this.activeChunks.size > 0) {
      for (const chunk of this.activeChunks.values()) {
        if (chunk.mesh.geometry.boundingBox) {
          this.tempBox.copy(chunk.mesh.geometry.boundingBox).translate(chunk.mesh.position);
          chunk.mesh.visible = this.frustum.intersectsBox(this.tempBox);
        }
      }
      return;
    }
    this.lastStreamPos.copy(focusPos);

    const centerCX = this.worldToChunkCoord(focusPos.x);
    const centerCZ = this.worldToChunkCoord(focusPos.z);
    const viewRadius = this.quality.viewRadiusChunks;
    const colliderRadius = this.quality.colliderRadiusChunks;

    this.desiredKeysScratch.clear();
    this.desiredListScratch.length = 0;

    for (let dz = -viewRadius; dz <= viewRadius; dz++) {
      for (let dx = -viewRadius; dx <= viewRadius; dx++) {
        const cx = centerCX + dx;
        const cz = centerCZ + dz;
        if (!this.isChunkInWorld(cx, cz)) continue;

        const worldCenterX = cx * this.config.chunkSize;
        const worldCenterZ = cz * this.config.chunkSize;
        const distX = worldCenterX - focusPos.x;
        const distZ = worldCenterZ - focusPos.z;
        const distSq = distX * distX + distZ * distZ;
        const dist = Math.sqrt(distSq);

        // Circular horizon cutoff with slight padding
        const maxDist = (viewRadius + 0.65) * this.config.chunkSize;
        if (dist > maxDist) continue;

        const key = TerrainChunkManager.chunkKey(cx, cz);
        this.desiredKeysScratch.add(key);

        const existing = this.activeChunks.get(key);
        const { lodLevel, segments } = this.lodSelector.selectLOD(
          dist,
          this.quality,
          existing?.getLodLevel(),
        );

        const needsCollider =
          Math.abs(cx - centerCX) <= colliderRadius && Math.abs(cz - centerCZ) <= colliderRadius;

        this.desiredListScratch.push({
          key,
          chunkX: cx,
          chunkZ: cz,
          lodLevel,
          segments,
          distSq,
          needsCollider,
        });
      }
    }

    // Unload out-of-range chunks and their colliders without allocating Array.from
    this.unloadKeysScratch.length = 0;
    for (const key of this.activeChunks.keys()) {
      if (!this.desiredKeysScratch.has(key)) {
        this.unloadKeysScratch.push(key);
      }
    }
    for (let i = 0; i < this.unloadKeysScratch.length; i++) {
      const key = this.unloadKeysScratch[i]!;
      const chunk = this.activeChunks.get(key);
      if (chunk) {
        chunk.dispose();
        this.activeChunks.delete(key);
        this.collision.removeChunkCollider(key);
      }
    }
    this.collision.pruneOutsideRadius(centerCX, centerCZ, colliderRadius);
    this.generator.cancelQueuedExcept(this.desiredKeysScratch);

    // Sort closest chunks first for worker priority
    this.desiredListScratch.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < this.desiredListScratch.length; i++) {
      const entry = this.desiredListScratch[i]!;
      const existing = this.activeChunks.get(entry.key);

      if (existing) {
        if (existing.mesh.geometry.boundingBox) {
          this.tempBox.copy(existing.mesh.geometry.boundingBox).translate(existing.mesh.position);
          existing.mesh.visible = this.frustum.intersectsBox(this.tempBox);
        }

        if (entry.needsCollider && !this.collision.hasCollider(entry.key)) {
          this.collision.ensureChunkCollider(
            entry.key,
            entry.chunkX,
            entry.chunkZ,
            this.quality.collisionSegments,
          );
        }

        if (existing.getSegments() === entry.segments) {
          continue;
        }
      }

      const jobKey = `${entry.key}:${entry.segments}:${this.quality.collisionSegments}`;
      if (this.generator.hasJob(jobKey)) {
        continue;
      }

      const cached = this.getCached(jobKey);
      if (cached) {
        this.mountChunkMesh(entry.key, entry.chunkX, entry.chunkZ, cached);
        if (entry.needsCollider) {
          this.collision.ensureChunkCollider(
            entry.key,
            entry.chunkX,
            entry.chunkZ,
            cached.collisionSegments,
            cached.collisionHeights,
          );
        }
        continue;
      }

      // Queue off-thread generation
      void this.generator
        .generateChunk(
          jobKey,
          {
            chunkX: entry.chunkX,
            chunkZ: entry.chunkZ,
            lodLevel: entry.lodLevel,
            segments: entry.segments,
            skirtDepth: this.quality.skirtDepth,
            collisionSegments: this.quality.collisionSegments,
          },
          entry.distSq,
        )
        .then((data) => {
          if (this.disposed || !this.desiredKeysScratch.has(entry.key)) return;
          this.putCached(jobKey, data);
          this.mountChunkMesh(entry.key, entry.chunkX, entry.chunkZ, data);
          if (entry.needsCollider) {
            this.collision.ensureChunkCollider(
              entry.key,
              entry.chunkX,
              entry.chunkZ,
              data.collisionSegments,
              data.collisionHeights,
            );
          }
        })
        .catch(() => {
          // Cancelled out-of-range jobs are expected during fast camera sweeps
        });
    }
  }

  private async loadOrGenerateChunkData(
    chunkKey: string,
    chunkX: number,
    chunkZ: number,
    lodLevel: number,
    segments: number,
    priority: number,
  ): Promise<TerrainChunkGeometryData> {
    const cacheKey = `${chunkKey}:${segments}:${this.quality.collisionSegments}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const data = await this.generator.generateChunk(
      cacheKey,
      {
        chunkX,
        chunkZ,
        lodLevel,
        segments,
        skirtDepth: this.quality.skirtDepth,
        collisionSegments: this.quality.collisionSegments,
      },
      priority,
    );
    this.putCached(cacheKey, data);
    return data;
  }

  private mountChunkMesh(
    key: string,
    chunkX: number,
    chunkZ: number,
    data: TerrainChunkGeometryData,
  ): void {
    let chunk = this.activeChunks.get(key);
    if (!chunk) {
      chunk = new TerrainChunk(key, chunkX, chunkZ, this.config.chunkSize, this.material);
      chunk.setShowBounds(this.showChunkBounds);
      this.activeChunks.set(key, chunk);
      this.group.add(chunk.mesh);
    }
    chunk.applyGeometry(data);
  }

  private getCached(cacheKey: string): TerrainChunkGeometryData | undefined {
    const entry = this.lruCache.get(cacheKey);
    if (!entry) return undefined;
    this.lruCache.delete(cacheKey);
    this.lruCache.set(cacheKey, entry);
    return entry;
  }

  private putCached(cacheKey: string, data: TerrainChunkGeometryData): void {
    if (this.lruCache.has(cacheKey)) {
      this.lruCache.delete(cacheKey);
    }
    this.lruCache.set(cacheKey, data);
    while (this.lruCache.size > this.maxCacheEntries) {
      const oldestKey = this.lruCache.keys().next().value;
      if (oldestKey) {
        this.lruCache.delete(oldestKey);
      } else {
        break;
      }
    }
  }

  private worldToChunkCoord(worldCoord: number): number {
    return Math.round(worldCoord / this.config.chunkSize);
  }

  private isChunkInWorld(chunkX: number, chunkZ: number): boolean {
    return (
      chunkX >= this.halfWorldChunksMin &&
      chunkX <= this.halfWorldChunksMax &&
      chunkZ >= this.halfWorldChunksMin &&
      chunkZ <= this.halfWorldChunksMax
    );
  }

  public dispose(): void {
    this.disposed = true;
    for (const chunk of this.activeChunks.values()) {
      chunk.dispose();
    }
    this.activeChunks.clear();
    this.lruCache.clear();
    this.group.removeFromParent();
  }
}
