import RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import { packCollisionGroups } from '@physics/CollisionManager';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import { CollisionGroup } from '@/types/physics';
import type { TrafficCategorySpec } from './TrafficTypes';

export interface TrafficColliderHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  enabled: boolean;
}

/**
 * Manages lightweight Rapier kinematic-position box colliders strictly for nearby
 * AI vehicles so player collisions & braking avoidance trigger authentic physics impulses
 * without running expensive suspension physics on 30 distant AI cars.
 */
export class TrafficCollision {
  private readonly physicsWorld: PhysicsWorld;
  private readonly translationScratch = { x: 0, y: 0, z: 0 };
  private readonly rotationScratch = { x: 0, y: 0, z: 0, w: 1 };

  constructor(physicsWorld: PhysicsWorld) {
    this.physicsWorld = physicsWorld;
  }

  public createColliderForVehicle(
    id: string,
    spec: TrafficCategorySpec,
  ): TrafficColliderHandle | null {
    if (this.physicsWorld.getStatus() !== 'ready' && this.physicsWorld.getStatus() !== 'paused') {
      return null;
    }

    const rawWorld = this.physicsWorld.getRawWorld();
    const desc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0);
    const body = rawWorld.createRigidBody(desc);
    body.setEnabled(false);

    const colDesc = RAPIER.ColliderDesc.cuboid(
      spec.widthM * 0.46,
      spec.heightM * 0.42,
      spec.lengthM * 0.47,
    )
      .setTranslation(0, spec.heightM * 0.44, 0)
      .setFriction(0.65)
      .setRestitution(0.08)
      .setCollisionGroups(
        packCollisionGroups(
          CollisionGroup.TRAFFIC,
          CollisionGroup.VEHICLE | CollisionGroup.DYNAMIC_PROP,
        ),
      )
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = rawWorld.createCollider(colDesc, body);
    this.physicsWorld.collisionManager.registerCollider(collider.handle, `traffic-${id}`);
    return { body, collider, enabled: false };
  }

  public syncTransform(
    handle: TrafficColliderHandle | null,
    enabled: boolean,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
  ): void {
    if (!handle) return;
    if (enabled !== handle.enabled) {
      handle.body.setEnabled(enabled);
      handle.enabled = enabled;
    }
    if (!enabled) return;

    this.translationScratch.x = pos.x;
    this.translationScratch.y = pos.y;
    this.translationScratch.z = pos.z;
    this.rotationScratch.x = quat.x;
    this.rotationScratch.y = quat.y;
    this.rotationScratch.z = quat.z;
    this.rotationScratch.w = quat.w;

    handle.body.setNextKinematicTranslation(this.translationScratch);
    handle.body.setNextKinematicRotation(this.rotationScratch);
  }

  public destroyCollider(handle: TrafficColliderHandle | null): void {
    if (!handle) return;
    this.physicsWorld.collisionManager.unregisterCollider(handle.collider.handle);
    if (this.physicsWorld.getStatus() === 'ready' || this.physicsWorld.getStatus() === 'paused') {
      try {
        this.physicsWorld.getRawWorld().removeRigidBody(handle.body);
      } catch {
        // World may already be torn down on dispose
      }
    }
  }
}
