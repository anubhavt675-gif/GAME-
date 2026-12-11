import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import { CollisionGroup } from '@/types/physics';
import type { BarrierColliderSpec } from './RoadBarrierManager';
import type { RoadChunkColliderMeshData } from './RoadMesh';
import type { RoadChunkDescriptor } from './RoadTypes';

interface ActiveStaticHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

export class RoadCollision {
  private readonly physicsWorld: PhysicsWorld;
  private readonly activeChunkColliders = new Map<number, ActiveStaticHandle>();
  private readonly activeBarrierColliders = new Map<string, ActiveStaticHandle>();

  private readonly chunkMeta = new Map<
    number,
    { descriptor: RoadChunkDescriptor; data: RoadChunkColliderMeshData }
  >();
  private barrierSpecs: BarrierColliderSpec[] = [];

  constructor(physicsWorld: PhysicsWorld) {
    this.physicsWorld = physicsWorld;
  }

  public registerGeometry(
    chunks: Array<{ chunk: RoadChunkDescriptor; colliderData: RoadChunkColliderMeshData }>,
    barrierSpecs: BarrierColliderSpec[],
  ): void {
    this.chunkMeta.clear();
    for (const entry of chunks) {
      this.chunkMeta.set(entry.chunk.index, {
        descriptor: entry.chunk,
        data: entry.colliderData,
      });
    }
    this.barrierSpecs = barrierSpecs;
  }

  public ensureChunkCollider(chunkIndex: number): void {
    if (this.activeChunkColliders.has(chunkIndex)) return;
    const meta = this.chunkMeta.get(chunkIndex);
    if (!meta) return;

    const created = this.physicsWorld.createTrimeshCollider({
      tag: `road-chunk-${chunkIndex}`,
      vertices: meta.data.vertices,
      indices: meta.data.indices,
      friction: 0.95,
      restitution: 0.01,
      membershipGroup: CollisionGroup.GROUND,
      filterMask: CollisionGroup.ALL,
    });
    this.activeChunkColliders.set(chunkIndex, created);
  }

  public updateAroundPosition(focusPos: THREE.Vector3, radiusM: number): void {
    // 1. Stream road deck trimesh colliders
    for (const [chunkIndex, meta] of this.chunkMeta.entries()) {
      const [cx, , cz] = meta.descriptor.center;
      const dist = Math.hypot(cx - focusPos.x, cz - focusPos.z);
      const withinRange = dist <= radiusM + meta.descriptor.radius;

      if (withinRange) {
        this.ensureChunkCollider(chunkIndex);
      } else {
        const existing = this.activeChunkColliders.get(chunkIndex);
        if (existing) {
          this.physicsWorld.removeStaticBody(existing.body, existing.collider);
          this.activeChunkColliders.delete(chunkIndex);
        }
      }
    }

    // 2. Stream batched roadside safety barrier cuboids within compact range
    const barrierRadiusSq = (radiusM * 0.75) ** 2;
    for (let i = 0; i < this.barrierSpecs.length; i++) {
      const spec = this.barrierSpecs[i]!;
      const dx = spec.center[0] - focusPos.x;
      const dz = spec.center[2] - focusPos.z;
      const distSq = dx * dx + dz * dz;
      const active = this.activeBarrierColliders.get(spec.id);

      if (distSq <= barrierRadiusSq) {
        if (!active) {
          const created = this.physicsWorld.createStaticBox({
            tag: spec.id,
            position: spec.center,
            halfExtents: spec.halfExtents,
            rotationEuler: spec.rotationEuler,
            friction: 0.4,
            restitution: 0.05,
            membershipGroup: CollisionGroup.STATIC_PROP,
            filterMask: CollisionGroup.ALL,
          });
          this.activeBarrierColliders.set(spec.id, created);
        }
      } else if (active) {
        this.physicsWorld.removeStaticBody(active.body, active.collider);
        this.activeBarrierColliders.delete(spec.id);
      }
    }
  }

  public getActiveRoadColliderCount(): number {
    return this.activeChunkColliders.size;
  }

  public getActiveBarrierColliderCount(): number {
    return this.activeBarrierColliders.size;
  }

  public dispose(): void {
    for (const handle of this.activeChunkColliders.values()) {
      this.physicsWorld.removeStaticBody(handle.body, handle.collider);
    }
    this.activeChunkColliders.clear();

    for (const handle of this.activeBarrierColliders.values()) {
      this.physicsWorld.removeStaticBody(handle.body, handle.collider);
    }
    this.activeBarrierColliders.clear();

    this.chunkMeta.clear();
    this.barrierSpecs = [];
  }
}
