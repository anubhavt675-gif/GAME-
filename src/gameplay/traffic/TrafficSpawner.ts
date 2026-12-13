import type * as THREE from 'three';
import { clamp } from '@utils/math';
import type { RoadLaneSampler, TrafficLaneId } from '@world/roads/RoadLaneSampler';
import type { TrafficRouteGraph } from '@world/roads/TrafficRouteGraph';
import {
  ALL_SPAWNABLE_TRAFFIC_CATEGORIES,
  TRAFFIC_CATEGORY_SPECS,
} from './TrafficConfig';
import type { TrafficPool } from './TrafficPool';
import type { TrafficMissionOverrides, TrafficVehicleCategory } from './TrafficTypes';
import type { TrafficVehicle } from './TrafficVehicle';

/**
 * Deterministically selects, validates, and spawns AI traffic vehicles along active
 * road segments around the player without ever overlapping existing vehicles or loading bays.
 */
export class TrafficSpawner {
  private readonly laneSampler: RoadLaneSampler;
  private readonly routeGraph: TrafficRouteGraph;
  private readonly pool: TrafficPool;
  private rngState: number;
  private totalSpawned = 0;

  constructor(
    laneSampler: RoadLaneSampler,
    routeGraph: TrafficRouteGraph,
    pool: TrafficPool,
    seed = 20261111,
  ) {
    this.laneSampler = laneSampler;
    this.routeGraph = routeGraph;
    this.pool = pool;
    this.rngState = seed >>> 0;
  }

  public getTotalSpawned(): number {
    return this.totalSpawned;
  }

  public trySpawnAroundPlayer(params: {
    playerDistanceM: number;
    playerPos: THREE.Vector3;
    activeVehicles: readonly TrafficVehicle[];
    maxActive: number;
    spawnRadiusM: number;
    minSeparationM: number;
    weatherSpeedScale: number;
    preferVisibleInitial?: boolean;
    overrides?: TrafficMissionOverrides | null;
  }): TrafficVehicle | null {
    if (params.activeVehicles.length >= params.maxActive) return null;

    const totalLen = this.laneSampler.getTotalLengthM();
    for (let attempt = 0; attempt < 8; attempt++) {
      const lane: TrafficLaneId = this.rand() < 0.5 ? 'uphill' : 'downhill';
      const minOffset = params.preferVisibleInitial ? 68 : 115;
      const maxOffset = Math.max(minOffset + 35, params.spawnRadiusM);
      const sign = attempt % 2 === 0 ? 1 : -1;
      const offset = minOffset + this.rand() * (maxOffset - minOffset);
      const candDist = clamp(params.playerDistanceM + sign * offset, 65, totalLen - 65);

      if (!this.routeGraph.isValidTrafficDistance(candDist)) continue;
      if (this.isMissionExcluded(candDist, params.overrides)) continue;

      const category = this.pickWeightedCategory();
      const spec = TRAFFIC_CATEGORY_SPECS[category];
      if (!this.routeGraph.isVehicleCompatibleAt(candDist, spec.lengthM, this.laneSampler)) {
        continue;
      }

      const sample = this.laneSampler.sampleLane(candDist, lane);
      const distSqToPlayer =
        (sample.x - params.playerPos.x) ** 2 + (sample.z - params.playerPos.z) ** 2;
      if (distSqToPlayer < 48 * 48) continue;

      // Enforce safe separation from other vehicles in the same lane
      let blocked = false;
      for (const other of params.activeVehicles) {
        if (!other.active) continue;
        if (other.lane === lane && Math.abs(other.distanceM - candDist) < params.minSeparationM) {
          blocked = true;
          break;
        }
        const dSq = (other.position.x - sample.x) ** 2 + (other.position.z - sample.z) ** 2;
        if (dSq < 22 * 22) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const speedPref = 0.86 + this.rand() * 0.24;
      const startSpeed =
        Math.min((spec.maxSpeedKmh / 3.6) * speedPref, sample.advisedSpeedMs * spec.curveCaution) *
        params.weatherSpeedScale;

      const vehicle = this.pool.acquire(category, Math.floor(this.rand() * 100));
      vehicle.activate(sample, startSpeed, speedPref);
      this.totalSpawned++;
      return vehicle;
    }
    return null;
  }

  private pickWeightedCategory(): TrafficVehicleCategory {
    let totalW = 0;
    for (const c of ALL_SPAWNABLE_TRAFFIC_CATEGORIES) {
      totalW += TRAFFIC_CATEGORY_SPECS[c].spawnWeight;
    }
    let roll = this.rand() * totalW;
    for (const c of ALL_SPAWNABLE_TRAFFIC_CATEGORIES) {
      roll -= TRAFFIC_CATEGORY_SPECS[c].spawnWeight;
      if (roll <= 0) return c;
    }
    return 'hatchback';
  }

  private isMissionExcluded(distM: number, overrides?: TrafficMissionOverrides | null): boolean {
    if (!overrides?.excludedZones) return false;
    for (const z of overrides.excludedZones) {
      if (distM >= z.minM && distM <= z.maxM) return true;
    }
    return false;
  }

  private rand(): number {
    // Deterministic LCG
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }
}
