import { clamp } from '@utils/math';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';

export interface TrafficWeatherModifiers {
  speedScale: number;
  followingGapScale: number;
  headlightsRequired: boolean;
}

/**
 * Adapts AI traffic cruising speeds, safe following gaps, and automatic headlights
 * to Phase 09 weather and day-night atmospheric state.
 */
export class TrafficWeatherIntegration {
  public static computeModifiers(
    weather: WeatherTelemetrySnapshot,
    missionCautionScale = 1.0,
  ): TrafficWeatherModifiers {
    const rainSlow = clamp(weather.rainIntensity * 0.24, 0, 0.26);
    const snowSlow = clamp(weather.snowIntensity * 0.32, 0, 0.34);
    const fogSlow =
      weather.fogDensity > 1.3 ? clamp((weather.fogDensity - 1.3) * 0.16, 0, 0.28) : 0;
    const nightSlow = weather.nightFactor * 0.12;

    const totalReduction = Math.max(rainSlow, snowSlow, fogSlow) + nightSlow * 0.5;
    const speedScale = clamp((1 - totalReduction) * missionCautionScale, 0.52, 1.0);
    const followingGapScale = clamp(
      1 + weather.surfaceWetness * 0.35 + weather.surfaceSnow * 0.55 + (fogSlow > 0 ? 0.3 : 0),
      1.0,
      1.85,
    );

    const headlightsRequired =
      weather.daylightFactor < 0.65 ||
      weather.rainIntensity > 0.12 ||
      weather.snowIntensity > 0.12 ||
      weather.fogDensity > 1.25;

    return { speedScale, followingGapScale, headlightsRequired };
  }
}
