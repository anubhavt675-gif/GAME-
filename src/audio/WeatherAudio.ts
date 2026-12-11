import { clamp, damp } from '@utils/math';
import type { WeatherAudioEvents, WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

type WeatherLoopKey =
  'weather_rain_light' | 'weather_rain_heavy' | 'weather_rain_cabin' | 'weather_snowstorm';

/**
 * Integrates rain, heavy storm downpours, blizzard wind, interior cabin windshield/roof rain,
 * and thunder claps directly with Phase 09 WeatherManager state and lightning flashes.
 */
export class WeatherAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;

  private readonly levels: Record<WeatherLoopKey, number> = {
    weather_rain_light: 0,
    weather_rain_heavy: 0,
    weather_rain_cabin: 0,
    weather_snowstorm: 0,
  };
  private readonly playingIds = new Map<WeatherLoopKey, number>();

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public handleWeatherEvents(events: WeatherAudioEvents, isCockpitCamera: boolean): void {
    if (
      !events.thunderTriggered ||
      this.mixer.isGameplayAudioPaused() ||
      !this.mixer.isUnlocked()
    ) {
      return;
    }
    this.triggerThunder(0.85, isCockpitCamera);
  }

  public triggerThunder(intensity = 0.85, isCockpitCamera = false): void {
    if (this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) return;
    const vol = this.mixer.getEffectiveVolume(
      'weather',
      clamp(intensity, 0.3, 1.0) * (isCockpitCamera ? 0.72 : 1.0),
      { isExteriorSource: isCockpitCamera },
    );
    this.pool.playPooled('weather_thunder', this.loader.getHowls('weather_thunder'), vol, {
      rate: 0.92 + Math.random() * 0.14,
      cooldownMs: 1200,
    });
  }

  public update(
    dt: number,
    weather: WeatherTelemetrySnapshot,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    if (paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) {
      this.silenceAll();
      return;
    }

    const r = clamp(weather.rainIntensity, 0, 1);
    const s = clamp(weather.snowIntensity, 0, 1);
    const windN = clamp(weather.windSpeedKmh / 75, 0, 1);

    const lightTarget =
      r > 0.02 ? clamp(1.0 - Math.max(0, r - 0.35) * 1.4, 0, 1) * clamp(r * 1.8, 0, 1) : 0;
    const heavyTarget = r > 0.3 ? clamp((r - 0.3) / 0.7, 0, 1) : 0;
    const cabinTarget = isCockpitCamera && r > 0.02 ? clamp(r * 0.92, 0, 0.95) : 0;
    const snowTarget = s > 0.02 ? clamp(s * 0.7 + windN * s * 0.3, 0, 0.9) : 0;

    const extFactor = isCockpitCamera ? 0.36 : 1.0;
    const targetMap: Record<WeatherLoopKey, number> = {
      weather_rain_light: lightTarget * extFactor,
      weather_rain_heavy: heavyTarget * extFactor,
      weather_rain_cabin: cabinTarget,
      weather_snowstorm: snowTarget * extFactor,
    };

    for (const key of [
      'weather_rain_light',
      'weather_rain_heavy',
      'weather_rain_cabin',
      'weather_snowstorm',
    ] as WeatherLoopKey[]) {
      this.levels[key] = damp(this.levels[key], targetMap[key], 3.2, safeDt);
      const vol = this.mixer.getEffectiveVolume('weather', this.levels[key], {
        isExteriorSource: key !== 'weather_rain_cabin',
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

  private updateLoop(key: WeatherLoopKey, vol: number): void {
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
      'weather_rain_light',
      'weather_rain_heavy',
      'weather_rain_cabin',
      'weather_snowstorm',
    ] as WeatherLoopKey[]) {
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
