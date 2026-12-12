import type * as THREE from 'three';
import type { TrafficVehicleModelLoader } from '@vehicles/traffic/TrafficVehicleModelLoader';
import { TRAFFIC_CATEGORY_SPECS } from './TrafficConfig';
import type { TrafficCollision } from './TrafficCollision';
import type { TrafficVehicleCategory } from './TrafficTypes';
import { TrafficVehicle } from './TrafficVehicle';

/**
 * Pools AI vehicle rigs & kinematic colliders by vehicle category so dynamic spawning
 * and despawning during long mountain drives incurs zero GC allocation or WebGL churn.
 */
export class TrafficPool {
  private readonly modelLoader: TrafficVehicleModelLoader;
  private readonly collision: TrafficCollision;
  private readonly scene: THREE.Scene;
  private readonly allVehicles: TrafficVehicle[] = [];
  private nextId = 1;

  constructor(
    modelLoader: TrafficVehicleModelLoader,
    collision: TrafficCollision,
    scene: THREE.Scene,
  ) {
    this.modelLoader = modelLoader;
    this.collision = collision;
    this.scene = scene;
  }

  public acquire(category: TrafficVehicleCategory, paintIndexSeed: number): TrafficVehicle {
    const existing = this.allVehicles.find((v) => !v.active && v.category === category);
    if (existing) return existing;

    const spec = TRAFFIC_CATEGORY_SPECS[category];
    const paint = spec.paints[Math.abs(paintIndexSeed) % spec.paints.length] ?? 0x9ca3af;
    const id = `${category}_${this.nextId++}`;
    const rig = this.modelLoader.instantiateRig(category, paint);
    this.scene.add(rig.root);

    const col = this.collision.createColliderForVehicle(id, spec);
    const vehicle = new TrafficVehicle(id, category, rig, col);
    this.allVehicles.push(vehicle);
    return vehicle;
  }

  public release(vehicle: TrafficVehicle): void {
    vehicle.deactivate();
    this.collision.syncTransform(vehicle.collider, false, vehicle.position, vehicle.quaternion);
  }

  public getAllVehicles(): readonly TrafficVehicle[] {
    return this.allVehicles;
  }

  public getPooledCount(): number {
    let count = 0;
    for (const v of this.allVehicles) {
      if (!v.active) count++;
    }
    return count;
  }

  public dispose(): void {
    for (const v of this.allVehicles) {
      v.deactivate();
      v.rig.root.removeFromParent();
      this.collision.destroyCollider(v.collider);
    }
    this.allVehicles.length = 0;
  }
}
