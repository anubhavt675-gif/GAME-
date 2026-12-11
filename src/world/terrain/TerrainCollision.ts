import type RAPIER from '@dimforge/rapier3d-compat';
import { CollisionGroup } from '@/types/physics';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import type { HeightmapGenerator } from './HeightmapGenerator';

interface ChunkColliderHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  segments: number;
}

export class TerrainCollision {
  private readonly physicsWorld: PhysicsWorld;
  private readonly heightmap: HeightmapGenerator;
  private readonly chunkSize: number;
  private readonly activeColliders = new Map<string, ChunkColliderHandle>();

  constructor(physicsWorld: PhysicsWorld, heightmap: HeightmapGenerator, chunkSize: number) {
    this.physicsWorld = physicsWorld;
    this.heightmap = heightmap;
    this.chunkSize = chunkSize;
  }

  public hasCollider(key: string): boolean {
    return this.activeColliders.has(key);
  }

  public getActiveColliderCount(): number {
    return this.activeColliders.size;
  }

  public ensureChunkCollider(
    key: string,
    chunkX: number,
    chunkZ: number,
    collisionSegments: number,
    heights?: Float32Array,
  ): void {
    const existing = this.activeColliders.get(key);
    if (existing && existing.segments === collisionSegments) {
      return;
    }
    if (existing) {
      this.removeChunkCollider(key);
    }

    const collDim = collisionSegments + 1;
    let resolvedHeights = heights;
    if (!resolvedHeights || resolvedHeights.length !== collDim * collDim) {
      resolvedHeights = new Float32Array(collDim * collDim);
      const originX = chunkX * this.chunkSize;
      const originZ = chunkZ * this.chunkSize;
      for (let ix = 0; ix < collDim; ix++) {
        const worldX = originX + (ix / collisionSegments - 0.5) * this.chunkSize;
        for (let iz = 0; iz < collDim; iz++) {
          const worldZ = originZ + (iz / collisionSegments - 0.5) * this.chunkSize;
          resolvedHeights[ix * collDim + iz] = this.heightmap.sampleHeight(worldX, worldZ);
        }
      }
    }

    const created = this.physicsWorld.createHeightfieldCollider({
      tag: `terrain_${key}`,
      position: [chunkX * this.chunkSize, 0, chunkZ * this.chunkSize],
      nrows: collisionSegments,
      ncols: collisionSegments,
      heights: resolvedHeights,
      scale: [this.chunkSize, 1, this.chunkSize],
      friction: 0.9,
      restitution: 0.02,
      membershipGroup: CollisionGroup.GROUND,
      filterMask: CollisionGroup.ALL,
    });

    this.activeColliders.set(key, {
      body: created.body,
      collider: created.collider,
      segments: collisionSegments,
    });
  }

  public removeChunkCollider(key: string): void {
    const existing = this.activeColliders.get(key);
    if (!existing) return;
    this.physicsWorld.removeStaticBody(existing.body, existing.collider);
    this.activeColliders.delete(key);
  }

  public pruneOutsideRadius(
    centerChunkX: number,
    centerChunkZ: number,
    radiusChunks: number,
  ): void {
    for (const key of Array.from(this.activeColliders.keys())) {
      const [cxStr, czStr] = key.split(',');
      const cx = Number(cxStr);
      const cz = Number(czStr);
      if (
        Math.abs(cx - centerChunkX) > radiusChunks ||
        Math.abs(cz - centerChunkZ) > radiusChunks
      ) {
        this.removeChunkCollider(key);
      }
    }
  }

  public validateSpawnPoint(
    x: number,
    z: number,
    verticalClearanceMeters = 1.4,
  ): [number, number, number] {
    const groundY = this.heightmap.sampleHeight(x, z);
    return [x, groundY + verticalClearanceMeters, z];
  }

  public dispose(): void {
    for (const key of Array.from(this.activeColliders.keys())) {
      this.removeChunkCollider(key);
    }
  }
}
