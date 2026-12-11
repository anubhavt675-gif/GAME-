import type * as THREE from 'three';
import type { TruckVisualController } from '@vehicles/TruckVisualController';
import type { HimalayanStructuresManager } from '@world/buildings/HimalayanStructuresManager';
import type { RoadManager } from '@world/roads/RoadManager';
import type { TerrainManager } from '@world/terrain/TerrainManager';
import type { RouteFoliageManager } from '@world/vegetation/RouteFoliageManager';
import type { VisualTestZoneManager } from '@world/vegetation/VisualTestZoneManager';
import type { WeatherQualityBudget } from './WeatherConfig';

export interface WetSurfaceTargets {
  terrainManager: TerrainManager;
  roadManager: RoadManager;
  structures: HimalayanStructuresManager;
  visualTestZone: VisualTestZoneManager;
  routeFoliage: RouteFoliageManager;
}

/**
 * Propagates interpolated rain wetness, snow accumulation, and atmospheric haze tinting
 * across terrain, asphalt, gravel shoulders, barriers, foliage, buildings, and truck materials
 * with zero mesh rebuilds or runtime allocations.
 */
export class WetSurfaceManager {
  private lastWetness = -1;
  private lastSnow = -1;
  private lastHazeHex = -1;
  private lastNightFactor = -1;

  public apply(
    targets: WetSurfaceTargets,
    truckVisuals: TruckVisualController | null,
    budget: WeatherQualityBudget,
    params: {
      wetness: number;
      snow: number;
      windStrength: number;
      windTimeS: number;
      hazeHex: number;
      sunDirection: THREE.Vector3;
      sunColorHex: number;
      daylightFactor: number;
      nightFactor: number;
      cameraPos: THREE.Vector3;
    },
  ): void {
    const wetChanged = Math.abs(params.wetness - this.lastWetness) >= 0.004;
    const snowChanged = Math.abs(params.snow - this.lastSnow) >= 0.004;
    const hazeChanged = params.hazeHex !== this.lastHazeHex;

    if (wetChanged || snowChanged || hazeChanged) {
      targets.terrainManager.material?.setWeatherUniforms(
        params.wetness,
        params.snow,
        params.hazeHex,
      );
      targets.roadManager.setWeatherConditions(params.wetness, params.snow, budget.wetPuddleDetail);
      truckVisuals?.materials.setWeatherConditions(params.wetness, params.snow);
      this.lastWetness = params.wetness;
      this.lastSnow = params.snow;
      this.lastHazeHex = params.hazeHex;
    }

    targets.terrainManager.distantRing?.setWeatherAtmosphere({
      sunDirection: params.sunDirection,
      horizonHex: params.hazeHex,
      sunColorHex: params.sunColorHex,
      daylightFactor: params.daylightFactor,
      snow01: params.snow,
    });

    const effWind = budget.foliageWindEnabled ? params.windStrength : 0.05;
    targets.visualTestZone.setWeatherConditions(params.windTimeS, effWind, params.snow);
    targets.routeFoliage.setWeatherConditions(params.windTimeS, effWind, params.snow);

    if (Math.abs(params.nightFactor - this.lastNightFactor) >= 0.015) {
      this.lastNightFactor = params.nightFactor;
    }
    targets.structures.setNightIllumination(
      params.nightFactor,
      params.cameraPos,
      budget.dynamicNightPointLights,
    );
  }
}
