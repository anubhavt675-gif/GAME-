import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { EventBus } from '@core/EventBus';
import type { EngineError } from '@/types/engine';
import { CollisionGroup, type PhysicsStatus } from '@/types/physics';
import { CollisionManager, packCollisionGroups } from './CollisionManager';

export interface RigidBodySpec {
  tag: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  rotationEuler?: [number, number, number];
  massKg?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  membershipGroup?: number;
  filterMask?: number;
  enableCollisionEvents?: boolean;
  mesh?: THREE.Object3D;
}

export interface HeightfieldColliderSpec {
  tag: string;
  position: [number, number, number];
  nrows: number;
  ncols: number;
  heights: Float32Array;
  scale: [number, number, number];
  friction?: number;
  restitution?: number;
  membershipGroup?: number;
  filterMask?: number;
  enableCollisionEvents?: boolean;
}

export interface TrimeshColliderSpec {
  tag: string;
  vertices: Float32Array;
  indices: Uint32Array;
  position?: [number, number, number];
  friction?: number;
  restitution?: number;
  membershipGroup?: number;
  filterMask?: number;
  enableCollisionEvents?: boolean;
}

interface SyncedBodySlot {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mesh?: THREE.Object3D;
  prevPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currPos: THREE.Vector3;
  currQuat: THREE.Quaternion;
}

let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().catch((err) => {
      rapierInitPromise = null;
      throw err;
    });
  }
  return rapierInitPromise;
}

export class PhysicsWorld {
  public static readonly GRAVITY_Y = -9.81;
  public static readonly FIXED_TIMESTEP = 1 / 60;

  public readonly collisionManager: CollisionManager;

  private world: RAPIER.World | null = null;
  private status: PhysicsStatus = 'uninitialized';
  private readonly syncedBodies: SyncedBodySlot[] = [];

  private debugEnabled = false;
  private debugLines: THREE.LineSegments | null = null;
  private debugScene: THREE.Scene | null = null;

  private readonly eulerScratch = new THREE.Euler();
  private readonly quatScratch = new THREE.Quaternion();
  private readonly interpPos = new THREE.Vector3();
  private readonly interpQuat = new THREE.Quaternion();

  constructor(eventBus: EventBus | null = null) {
    this.collisionManager = new CollisionManager(eventBus);
  }

  public async init(): Promise<void> {
    if (this.world) return;
    this.status = 'initializing';

    try {
      await ensureRapierInitialized();
      this.world = new RAPIER.World({ x: 0, y: PhysicsWorld.GRAVITY_Y, z: 0 });
      this.world.timestep = PhysicsWorld.FIXED_TIMESTEP;
      this.collisionManager.init();
      this.status = 'ready';
    } catch (err) {
      this.status = 'error';
      const error: EngineError = {
        code: 'WASM_INIT_FAILED',
        title: 'Physics Engine Initialization Failed',
        message:
          err instanceof Error
            ? `Failed to initialize Rapier WebAssembly physics: ${err.message}`
            : 'Failed to initialize Rapier WebAssembly physics.',
        recoverable: true,
      };
      throw error;
    }
  }

  public getStatus(): PhysicsStatus {
    return this.status;
  }

  public setPaused(paused: boolean): void {
    if (this.status === 'error' || this.status === 'uninitialized') return;
    this.status = paused ? 'paused' : 'ready';
  }

  public getRawWorld(): RAPIER.World {
    if (!this.world) {
      throw new Error('PhysicsWorld has not been initialized.');
    }
    return this.world;
  }

  public getActiveDynamicBodyCount(): number {
    return this.syncedBodies.length;
  }

  public createStaticBox(spec: RigidBodySpec): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
  } {
    const world = this.getRawWorld();
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
      spec.position[0],
      spec.position[1],
      spec.position[2],
    );

    if (spec.rotationEuler) {
      this.eulerScratch.set(spec.rotationEuler[0], spec.rotationEuler[1], spec.rotationEuler[2]);
      this.quatScratch.setFromEuler(this.eulerScratch);
      bodyDesc.setRotation({
        x: this.quatScratch.x,
        y: this.quatScratch.y,
        z: this.quatScratch.z,
        w: this.quatScratch.w,
      });
    }

    const body = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(
      spec.halfExtents[0],
      spec.halfExtents[1],
      spec.halfExtents[2],
    )
      .setFriction(spec.friction ?? 0.85)
      .setRestitution(spec.restitution ?? 0.05);

    const groups = packCollisionGroups(
      spec.membershipGroup ?? CollisionGroup.GROUND,
      spec.filterMask ?? CollisionGroup.ALL,
    );
    colliderDesc.setCollisionGroups(groups);

    if (spec.enableCollisionEvents) {
      colliderDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }

    const collider = world.createCollider(colliderDesc, body);
    this.collisionManager.registerCollider(collider.handle, spec.tag);
    return { body, collider };
  }

  public createDynamicBox(spec: RigidBodySpec): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
  } {
    const world = this.getRawWorld();
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spec.position[0], spec.position[1], spec.position[2])
      .setLinearDamping(spec.linearDamping ?? 0.2)
      .setAngularDamping(spec.angularDamping ?? 0.5)
      .setCanSleep(true);

    if (spec.rotationEuler) {
      this.eulerScratch.set(spec.rotationEuler[0], spec.rotationEuler[1], spec.rotationEuler[2]);
      this.quatScratch.setFromEuler(this.eulerScratch);
      bodyDesc.setRotation({
        x: this.quatScratch.x,
        y: this.quatScratch.y,
        z: this.quatScratch.z,
        w: this.quatScratch.w,
      });
    }

    const body = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(
      spec.halfExtents[0],
      spec.halfExtents[1],
      spec.halfExtents[2],
    )
      .setFriction(spec.friction ?? 0.65)
      .setRestitution(spec.restitution ?? 0.08);

    if (typeof spec.massKg === 'number' && spec.massKg > 0) {
      colliderDesc.setMass(spec.massKg);
    }

    const groups = packCollisionGroups(
      spec.membershipGroup ?? CollisionGroup.DYNAMIC_PROP,
      spec.filterMask ?? CollisionGroup.ALL,
    );
    colliderDesc.setCollisionGroups(groups);

    if (spec.enableCollisionEvents ?? true) {
      colliderDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }

    const collider = world.createCollider(colliderDesc, body);
    this.collisionManager.registerCollider(collider.handle, spec.tag);

    const t = body.translation();
    const r = body.rotation();
    this.syncedBodies.push({
      body,
      collider,
      mesh: spec.mesh,
      prevPos: new THREE.Vector3(t.x, t.y, t.z),
      prevQuat: new THREE.Quaternion(r.x, r.y, r.z, r.w),
      currPos: new THREE.Vector3(t.x, t.y, t.z),
      currQuat: new THREE.Quaternion(r.x, r.y, r.z, r.w),
    });

    return { body, collider };
  }

  public snapSyncedBody(body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    for (const slot of this.syncedBodies) {
      if (slot.body.handle === body.handle) {
        slot.prevPos.set(t.x, t.y, t.z);
        slot.currPos.set(t.x, t.y, t.z);
        slot.prevQuat.set(r.x, r.y, r.z, r.w);
        slot.currQuat.set(r.x, r.y, r.z, r.w);
        if (slot.mesh) {
          slot.mesh.position.set(t.x, t.y, t.z);
          slot.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        }
        break;
      }
    }
  }

  public createHeightfieldCollider(spec: HeightfieldColliderSpec): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
  } {
    const world = this.getRawWorld();
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
      spec.position[0],
      spec.position[1],
      spec.position[2],
    );

    const body = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.heightfield(spec.nrows, spec.ncols, spec.heights, {
      x: spec.scale[0],
      y: spec.scale[1],
      z: spec.scale[2],
    })
      .setFriction(spec.friction ?? 0.9)
      .setRestitution(spec.restitution ?? 0.02);

    const groups = packCollisionGroups(
      spec.membershipGroup ?? CollisionGroup.GROUND,
      spec.filterMask ?? CollisionGroup.ALL,
    );
    colliderDesc.setCollisionGroups(groups);

    if (spec.enableCollisionEvents) {
      colliderDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }

    const collider = world.createCollider(colliderDesc, body);
    this.collisionManager.registerCollider(collider.handle, spec.tag);
    return { body, collider };
  }

  public createTrimeshCollider(spec: TrimeshColliderSpec): {
    body: RAPIER.RigidBody;
    collider: RAPIER.Collider;
  } {
    const world = this.getRawWorld();
    const pos = spec.position ?? [0, 0, 0];
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(pos[0], pos[1], pos[2]);
    const body = world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.trimesh(
      spec.vertices,
      spec.indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
    )
      .setFriction(spec.friction ?? 0.95)
      .setRestitution(spec.restitution ?? 0.01);

    const groups = packCollisionGroups(
      spec.membershipGroup ?? CollisionGroup.GROUND,
      spec.filterMask ?? CollisionGroup.ALL,
    );
    colliderDesc.setCollisionGroups(groups);

    if (spec.enableCollisionEvents) {
      colliderDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }

    const collider = world.createCollider(colliderDesc, body);
    this.collisionManager.registerCollider(collider.handle, spec.tag);
    return { body, collider };
  }

  public removeStaticBody(body: RAPIER.RigidBody, collider: RAPIER.Collider): void {
    if (!this.world) return;
    this.collisionManager.unregisterCollider(collider.handle);
    this.world.removeRigidBody(body);
  }

  public removeBody(body: RAPIER.RigidBody): void {
    if (!this.world) return;
    for (let i = this.syncedBodies.length - 1; i >= 0; i--) {
      const slot = this.syncedBodies[i];
      if (slot && slot.body.handle === body.handle) {
        this.collisionManager.unregisterCollider(slot.collider.handle);
        this.syncedBodies.splice(i, 1);
      }
    }
    this.world.removeRigidBody(body);
  }

  public step(capturePrevious = true): void {
    if (!this.world || this.status !== 'ready') return;

    if (capturePrevious) {
      for (let i = 0; i < this.syncedBodies.length; i++) {
        const slot = this.syncedBodies[i];
        if (!slot) continue;
        slot.prevPos.copy(slot.currPos);
        slot.prevQuat.copy(slot.currQuat);
      }
    }

    const queue = this.collisionManager.getEventQueue();
    if (queue) {
      this.world.step(queue);
      this.collisionManager.drainEvents();
    } else {
      this.world.step();
    }

    for (let i = 0; i < this.syncedBodies.length; i++) {
      const slot = this.syncedBodies[i];
      if (!slot) continue;
      const t = slot.body.translation();
      const r = slot.body.rotation();
      slot.currPos.set(t.x, t.y, t.z);
      slot.currQuat.set(r.x, r.y, r.z, r.w);
    }
  }

  public syncInterpolatedVisuals(alpha: number): void {
    for (let i = 0; i < this.syncedBodies.length; i++) {
      const slot = this.syncedBodies[i];
      if (!slot || !slot.mesh) continue;
      this.interpPos.lerpVectors(slot.prevPos, slot.currPos, alpha);
      this.interpQuat.slerpQuaternions(slot.prevQuat, slot.currQuat, alpha);
      slot.mesh.position.copy(this.interpPos);
      slot.mesh.quaternion.copy(this.interpQuat);
    }
  }

  public setDebugEnabled(enabled: boolean, scene?: THREE.Scene): void {
    this.debugEnabled = enabled;
    if (scene) {
      this.debugScene = scene;
    }

    if (!enabled && this.debugLines) {
      this.debugLines.visible = false;
    } else if (enabled && this.debugLines) {
      this.debugLines.visible = true;
    }
  }

  public isDebugEnabled(): boolean {
    return this.debugEnabled;
  }

  public updateDebugVisuals(): void {
    if (!this.debugEnabled || !this.world || !this.debugScene) return;

    const buffers = this.world.debugRender();
    if (!this.debugLines) {
      const geometry = new THREE.BufferGeometry();
      const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
      });
      this.debugLines = new THREE.LineSegments(geometry, material);
      this.debugLines.name = 'RapierDebugWireframe';
      this.debugLines.frustumCulled = false;
      this.debugScene.add(this.debugLines);
    }

    this.debugLines.visible = true;
    const geometry = this.debugLines.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(buffers.vertices, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 4));
  }

  public dispose(): void {
    if (this.debugLines) {
      this.debugLines.removeFromParent();
      this.debugLines.geometry.dispose();
      if (this.debugLines.material instanceof THREE.Material) {
        this.debugLines.material.dispose();
      }
      this.debugLines = null;
    }
    this.debugScene = null;
    this.syncedBodies.length = 0;
    this.collisionManager.dispose();

    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.status = 'uninitialized';
  }
}
