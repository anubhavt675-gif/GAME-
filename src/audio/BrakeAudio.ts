import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import { AUDIO_COOLDOWNS_MS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

/**
 * Simulates heavy pneumatic truck braking audio: treadle application hiss,
 * classic high-pressure air-brake release dump on pedal lift, and parking brake valve feedback.
 */
export class BrakeAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;

  private prevBraking = false;
  private prevHandbrake = false;
  private brakingDurationS = 0;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public update(
    dt: number,
    vehicle: VehicleTelemetrySnapshot,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    if (paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) return;

    const activeServiceBrake = vehicle.braking && vehicle.brake > 0.12;
    if (activeServiceBrake) {
      this.brakingDurationS += dt;
      if (!this.prevBraking && vehicle.speedKmh > 3) {
        const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.28 : 0.36);
        this.pool.playPooled('brake_apply', this.loader.getHowls('brake_apply'), vol, {
          cooldownMs: AUDIO_COOLDOWNS_MS.brakeApply,
        });
      }
    } else if (this.prevBraking && this.brakingDurationS >= 0.16) {
      const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.34 : 0.56);
      this.pool.playPooled('brake_release', this.loader.getHowls('brake_release'), vol, {
        cooldownMs: AUDIO_COOLDOWNS_MS.brakeRelease,
        rate: 0.96 + Math.min(0.12, this.brakingDurationS * 0.04),
      });
      this.brakingDurationS = 0;
    } else {
      this.brakingDurationS = 0;
    }
    this.prevBraking = activeServiceBrake;

    if (vehicle.handbrake !== this.prevHandbrake) {
      const soundId = vehicle.handbrake ? 'park_brake_apply' : 'park_brake_release';
      const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.55 : 0.44);
      this.pool.playPooled(soundId, this.loader.getHowls(soundId), vol, {
        cooldownMs: AUDIO_COOLDOWNS_MS.parkBrake,
      });
      this.prevHandbrake = vehicle.handbrake;
    }
  }

  public reset(handbrake = false): void {
    this.prevBraking = false;
    this.prevHandbrake = handbrake;
    this.brakingDurationS = 0;
  }
}
