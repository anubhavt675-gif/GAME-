import { clamp, damp } from '@utils/math';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';

type EnvKey = 'env_wind' | 'env_forest_day' | 'env_night_crickets' | 'env_village';

/**
 * Computes normalized diurnal/altitude mix weights for pure unit testing and smooth crossfades.
 */
export function computeEnvironmentMix(params: {
  altitudeM: number;
  windSpeedKmh: number;
  vehicleSpeedKmh: number;
  rainIntensity: number;
  snowIntensity: number;
  daylightFactor: number;
  nightFactor: number;
  forestDensity01: number;
  nearVillage01: number;
}): Record<EnvKey, number> {
  const stormSuppress =
    1.0 - clamp(params.rainIntensity * 0.85 + params.snowIntensity * 0.7, 0, 0.9);
  const altWind = clamp((params.altitudeM - 60) / 420, 0.15, 0.7);
  const speedWind = clamp(params.vehicleSpeedKmh / 85, 0, 0.55);
  const weatherWind = clamp(params.windSpeedKmh / 65, 0.1, 0.85);

  return {
    env_wind: clamp(altWind * 0.35 + weatherWind * 0.48 + speedWind * 0.25, 0.08, 0.95),
    env_forest_day: clamp(
      params.daylightFactor * stormSuppress * (0.28 + 0.72 * params.forestDensity01),
      0,
      0.85,
    ),
    env_night_crickets: clamp(
      params.nightFactor * stormSuppress * (0.45 + 0.55 * params.forestDensity01),
      0,
      0.8,
    ),
    env_village: clamp(
      params.nearVillage01 * (0.45 + 0.55 * params.daylightFactor) * stormSuppress,
      0,
      0.7,
    ),
  };
}

/**
 * Manages the living Himalayan ambient soundscape: alpine wind, daytime pine forest birds,
 * quiet nocturnal crickets, and distant roadside village activity.
 */
export class EnvironmentAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly levels: Record<EnvKey, number> = {
    env_wind: 0,
    env_forest_day: 0,
    env_night_crickets: 0,
    env_village: 0,
  };
  private readonly playingIds = new Map<EnvKey, number>();

  constructor(loader: AudioAssetLoader, mixer: AudioMixer) {
    this.loader = loader;
    this.mixer = mixer;
  }

  public update(params: {
    dt: number;
    paused: boolean;
    isCockpitCamera: boolean;
    altitudeM: number;
    vehicleSpeedKmh: number;
    forestDensity01: number;
    nearVillage01: number;
    weather: WeatherTelemetrySnapshot;
  }): void {
    const safeDt = Math.min(Math.max(params.dt, 0.001), 0.1);
    if (params.paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) {
      this.silenceAll();
      return;
    }

    const targets = computeEnvironmentMix({
      altitudeM: params.altitudeM,
      windSpeedKmh: params.weather.windSpeedKmh,
      vehicleSpeedKmh: params.vehicleSpeedKmh,
      rainIntensity: params.weather.rainIntensity,
      snowIntensity: params.weather.snowIntensity,
      daylightFactor: params.weather.daylightFactor,
      nightFactor: params.weather.nightFactor,
      forestDensity01: params.forestDensity01,
      nearVillage01: params.nearVillage01,
    });

    const exteriorScale = params.isCockpitCamera ? 0.42 : 1.0;
    const keys: EnvKey[] = ['env_wind', 'env_forest_day', 'env_night_crickets', 'env_village'];

    for (const key of keys) {
      this.levels[key] = damp(this.levels[key], targets[key], 2.5, safeDt);
      const vol = this.mixer.getEffectiveVolume('environment', this.levels[key] * exteriorScale, {
        isExteriorSource: true,
      });
      this.updateLoop(key, vol);
    }
  }

  public syncPaused(): void {
    this.silenceAll();
  }

  public dispose(): void {
    this.silenceAll();
  }

  private updateLoop(key: EnvKey, vol: number): void {
    const howl = this.loader.getPrimaryHowl(key);
    if (!howl || howl.state() !== 'loaded') return;

    if (vol <= 0.004) {
      const sid = this.playingIds.get(key);
      if (sid !== undefined) {
        try {
          if (howl.playing(sid)) howl.stop(sid);
        } catch {
          // safe cleanup
        }
        this.playingIds.delete(key);
      }
      return;
    }

    try {
      let sid = this.playingIds.get(key);
      if (sid === undefined || !howl.playing(sid)) {
        sid = howl.play();
        this.playingIds.set(key, sid);
      }
      howl.volume(vol, sid);
    } catch {
      // safe no-op
    }
  }

  private silenceAll(): void {
    for (const key of [
      'env_wind',
      'env_forest_day',
      'env_night_crickets',
      'env_village',
    ] as EnvKey[]) {
      this.levels[key] = 0;
      const howl = this.loader.getPrimaryHowl(key);
      const sid = this.playingIds.get(key);
      if (howl && sid !== undefined) {
        try {
          if (howl.playing(sid)) howl.stop(sid);
        } catch {
          // safe cleanup
        }
      }
      this.playingIds.delete(key);
    }
  }
}
