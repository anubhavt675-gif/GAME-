import type { RoadLaneSampler, TrafficLaneId } from './RoadLaneSampler';

export interface RouteExclusionZone {
  id: string;
  minDistanceM: number;
  maxDistanceM: number;
  label: string;
}

/**
 * Defines valid continuous entry/exit bounds and future Phase 12 cargo loading/delivery
 * bay exclusion zones across the 7.94 km mountain highway.
 */
export class TrafficRouteGraph {
  public readonly minSpawnDistM: number;
  public readonly maxSpawnDistM: number;
  public readonly exclusionZones: readonly RouteExclusionZone[];

  constructor(laneSampler: RoadLaneSampler) {
    const total = laneSampler.getTotalLengthM();
    this.minSpawnDistM = 75;
    this.maxSpawnDistM = Math.max(120, total - 75);
    this.exclusionZones = [
      { id: 'base_camp_bay', minDistanceM: 0, maxDistanceM: 52, label: 'Base Camp Loading Bay' },
      {
        id: 'summit_depot_bay',
        minDistanceM: Math.max(0, total - 58),
        maxDistanceM: total,
        label: 'Summit Cargo Terminal',
      },
    ];
  }

  public isValidTrafficDistance(distanceM: number): boolean {
    if (distanceM < this.minSpawnDistM || distanceM > this.maxSpawnDistM) {
      return false;
    }
    for (const z of this.exclusionZones) {
      if (distanceM >= z.minDistanceM && distanceM <= z.maxDistanceM) {
        return false;
      }
    }
    return true;
  }

  public getEntryExitPoint(lane: TrafficLaneId): { entryM: number; exitM: number } {
    return lane === 'uphill'
      ? { entryM: this.minSpawnDistM, exitM: this.maxSpawnDistM }
      : { entryM: this.maxSpawnDistM, exitM: this.minSpawnDistM };
  }

  public isVehicleCompatibleAt(
    distanceM: number,
    vehicleLengthM: number,
    laneSampler: RoadLaneSampler,
  ): boolean {
    const s = laneSampler.sampleLane(distanceM, 'uphill');
    // Extreme switchbacks keep full 7.4 m road width which accommodates 9.5 m buses & 8.4 m trucks,
    // but require safe slower cornering speed
    return vehicleLengthM <= 10.5 && s.curvatureRadPerM < 0.085;
  }
}
