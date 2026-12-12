import type * as THREE from 'three';
import type { TrafficRouteGraph } from '@world/roads/TrafficRouteGraph';
import type { TrafficPool } from './TrafficPool';
import type { TrafficVehicle } from './TrafficVehicle';

/**
 * Reclaims distant AI vehicles and vehicles reaching route exit boundaries back into the pool.
 */
export class TrafficDespawnManager {
  private readonly routeGraph: TrafficRouteGraph;
  private readonly pool: TrafficPool;
  private totalDespawned = 0;

  constructor(routeGraph: TrafficRouteGraph, pool: TrafficPool) {
    this.routeGraph = routeGraph;
    this.pool = pool;
  }

  public getTotalDespawned(): number {
    return this.totalDespawned;
  }

  public process(params: {
    activeVehicles: TrafficVehicle[];
    playerPos: THREE.Vector3;
    despawnRadiusM: number;
    forceDespawnAll?: boolean;
  }): number {
    let removed = 0;
    const despawnSq = params.despawnRadiusM * params.despawnRadiusM;

    for (let i = params.activeVehicles.length - 1; i >= 0; i--) {
      const v = params.activeVehicles[i]!;
      const reachedEnd =
        (v.lane === 'uphill' && v.distanceM >= this.routeGraph.maxSpawnDistM) ||
        (v.lane === 'downhill' && v.distanceM <= this.routeGraph.minSpawnDistM);
      const distSq =
        (v.position.x - params.playerPos.x) ** 2 + (v.position.z - params.playerPos.z) ** 2;

      if (params.forceDespawnAll || reachedEnd || distSq > despawnSq) {
        this.pool.release(v);
        params.activeVehicles.splice(i, 1);
        this.totalDespawned++;
        removed++;
      }
    }
    return removed;
  }
}
