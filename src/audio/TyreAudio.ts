import { clamp, damp } from '@utils/math';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';

type TyreSoundKey =
  'tyre_asphalt' | 'tyre_wet' | 'tyre_gravel' | 'tyre_dirt' | 'tyre_grass' | 'tyre_snow';

const TYRE_KEYS: readonly TyreSoundKey[] = [
  'tyre_asphalt',
  'tyre_wet',
  'tyre_gravel',
  'tyre_dirt',
  'tyre_grass',
  'tyre_snow',
];

/**
 * Continuously blends surface-specific tyre rolling sounds (asphalt, wet asphalt, gravel,
 * dirt, grass, snow) driven strictly by ground contact, vehicle speed, and road weather state.
 */
export class TyreAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly weights: Record<TyreSoundKey, number> = {
    tyre_asphalt: 0,
    tyre_wet: 0,
    tyre_gravel: 0,
    tyre_dirt: 0,
    tyre_grass: 0,
    tyre_snow: 0,
  };
  private readonly playingIds = new Map<TyreSoundKey, number>();

  constructor(loader: AudioAssetLoader, mixer: AudioMixer) {
    this.loader = loader;
    this.mixer = mixer;
  }

  public update(
    dt: number,
    vehicle: VehicleTelemetrySnapshot,
    weather: WeatherTelemetrySnapshot,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    if (
      paused ||
      this.mixer.isGameplayAudioPaused() ||
      !this.mixer.isUnlocked() ||
      vehicle.groundedWheels === 0 ||
      vehicle.speedKmh < 1.2
    ) {
      this.silenceAll();
      return;
    }

    const groundFactor = clamp(vehicle.groundedWheels / 6, 0.25, 1);
    const speedNorm = clamp((vehicle.speedKmh - 1.2) / 58, 0, 1);
    const slipLift = Math.abs(vehicle.steerInput) * speedNorm * 0.18;
    const speedIntensity = clamp(speedNorm * 0.85 + slipLift, 0, 1) * groundFactor;

    const snowMix =
      weather.surfaceSnow > 0.35 ? clamp((weather.surfaceSnow - 0.35) / 0.5, 0, 1) : 0;
    const wetMix = snowMix < 0.5 ? clamp(weather.surfaceWetness * 1.15, 0, 1) * (1 - snowMix) : 0;

    let tAsphalt = 0;
    let tWet = 0;
    let tGravel = 0;
    let tDirt = 0;
    let tGrass = 0;
    const tSnow = snowMix * 0.85;

    switch (vehicle.surface) {
      case 'asphalt':
        tAsphalt = (1 - wetMix) * (1 - snowMix);
        tWet = wetMix;
        break;
      case 'gravel':
      case 'rock':
        tGravel = 1 - snowMix * 0.7;
        tWet = wetMix * 0.35;
        break;
      case 'dirt':
        tDirt = 1 - snowMix * 0.7;
        tWet = wetMix * 0.3;
        break;
      case 'grass':
        tGrass = 1 - snowMix * 0.7;
        break;
    }

    const targetMap: Record<TyreSoundKey, number> = {
      tyre_asphalt: tAsphalt * speedIntensity,
      tyre_wet: tWet * speedIntensity,
      tyre_gravel: tGravel * speedIntensity,
      tyre_dirt: tDirt * speedIntensity,
      tyre_grass: tGrass * speedIntensity,
      tyre_snow: tSnow * speedIntensity,
    };

    const cockpitAttenuation = isCockpitCamera ? 0.62 : 0.92;
    const rate = clamp(0.74 + speedNorm * 0.55, 0.72, 1.35);

    for (const key of TYRE_KEYS) {
      this.weights[key] = damp(this.weights[key], targetMap[key], 8.5, safeDt);
      const vol = this.mixer.getEffectiveVolume('effects', this.weights[key] * cockpitAttenuation, {
        isExteriorSource: !isCockpitCamera,
      });
      this.updateLoop(key, vol, rate);
    }
  }

  public syncPaused(): void {
    this.silenceAll();
  }

  public dispose(): void {
    this.silenceAll();
  }

  private updateLoop(key: TyreSoundKey, vol: number, rate: number): void {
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
      howl.rate(rate, sid);
    } catch {
      // safe no-op
    }
  }

  private silenceAll(): void {
    for (const key of TYRE_KEYS) {
      this.weights[key] = 0;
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
