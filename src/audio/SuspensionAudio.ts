import { clamp } from '@utils/math';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import { AUDIO_COOLDOWNS_MS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

/**
 * Generates rate-limited leaf-spring suspension thuds and subtle cargo-bed shifts
 * proportional to rapid wheel compression deltas and loaded cargo weight.
 */
export class SuspensionAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;
  private readonly prevCompression = [0, 0, 0, 0, 0, 0];
  private initialized = false;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public update(
    vehicle: VehicleTelemetrySnapshot,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    if (paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) return;

    if (!this.initialized) {
      for (let i = 0; i < 6; i++) {
        this.prevCompression[i] = vehicle.suspension[i] ?? 0;
      }
      this.initialized = true;
      return;
    }

    let maxDelta = 0;
    for (let i = 0; i < 6; i++) {
      const cur = vehicle.suspension[i] ?? 0;
      const prev = this.prevCompression[i] ?? cur;
      const d = Math.abs(cur - prev);
      if (d > maxDelta) maxDelta = d;
      this.prevCompression[i] = cur;
    }

    if (maxDelta > 0.11 && vehicle.speedKmh > 2.5) {
      const bumpStrength = clamp((maxDelta - 0.11) * 4.2, 0.25, 1);
      const vol = this.mixer.getEffectiveVolume(
        'effects',
        bumpStrength * (isCockpitCamera ? 0.56 : 0.44),
      );
      this.pool.playPooled('suspension_bump', this.loader.getHowls('suspension_bump'), vol, {
        rate: clamp(0.86 + (1 - bumpStrength) * 0.26, 0.82, 1.15),
        cooldownMs: AUDIO_COOLDOWNS_MS.suspensionBump,
      });

      if (vehicle.cargoKg > 500 && maxDelta > 0.17) {
        const cargoScale = clamp(vehicle.cargoKg / 10000, 0.3, 1);
        const cVol = this.mixer.getEffectiveVolume('effects', bumpStrength * cargoScale * 0.34);
        this.pool.playPooled('cargo_shift', this.loader.getHowls('cargo_shift'), cVol, {
          cooldownMs: AUDIO_COOLDOWNS_MS.cargoShift,
        });
      }
    }
  }

  public reset(): void {
    this.initialized = false;
    this.prevCompression.fill(0);
  }
}
