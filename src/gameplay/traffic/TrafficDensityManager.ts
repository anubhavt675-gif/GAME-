import { TRAFFIC_DENSITY_BUDGETS, TRAFFIC_DENSITY_ORDER } from './TrafficConfig';
import type {
  TrafficDensityPreset,
  TrafficMissionOverrides,
  TrafficSettings,
} from './TrafficTypes';

/**
 * Resolves the effective active AI vehicle budget respecting player density selection,
 * global toggle, and future Phase 12 mission overrides.
 */
export class TrafficDensityManager {
  public static resolveBudget(
    settings: TrafficSettings,
    overrides?: TrafficMissionOverrides | null,
  ): {
    effectiveDensity: TrafficDensityPreset;
    maxActive: number;
    spawnRadiusM: number;
    despawnRadiusM: number;
    minSeparationM: number;
  } {
    if (!settings.enabled || settings.density === 'OFF') {
      return { effectiveDensity: 'OFF', ...TRAFFIC_DENSITY_BUDGETS.OFF };
    }

    let density: TrafficDensityPreset = settings.density;
    if (overrides?.maxDensity) {
      const idxCur = TRAFFIC_DENSITY_ORDER.indexOf(density);
      const idxCap = TRAFFIC_DENSITY_ORDER.indexOf(overrides.maxDensity);
      if (idxCap >= 0 && idxCur > idxCap) {
        density = overrides.maxDensity;
      }
    }

    return {
      effectiveDensity: density,
      ...TRAFFIC_DENSITY_BUDGETS[density],
    };
  }
}
