import { clamp } from '@utils/math';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import { AUDIO_COOLDOWNS_MS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

/**
 * Synchronizes gearbox mechanical shift clunks, bevel-axle drivetrain whine,
 * and reverse warning chirps strictly with actual gear state transitions.
 */
export class TransmissionAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;
  private lastGearLabel = 'N';
  private lastShiftPlayedLabel = 'N';
  private reverseBeepTimerS = 0;
  private whineSoundId: number | null = null;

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
    if (paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) {
      this.stopWhine();
      return;
    }

    // Play gate shift clunk only when the actual gear changed
    if (vehicle.gearLabel !== this.lastGearLabel) {
      if (vehicle.gearLabel !== this.lastShiftPlayedLabel) {
        const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.62 : 0.42);
        const pitch =
          vehicle.gearLabel === 'R' ? 0.88 : clamp(0.92 + vehicle.gear * 0.04, 0.88, 1.18);
        this.pool.playPooled('gear_shift', this.loader.getHowls('gear_shift'), vol, {
          rate: pitch,
          cooldownMs: AUDIO_COOLDOWNS_MS.gearShift,
        });
        this.lastShiftPlayedLabel = vehicle.gearLabel;
      }
      this.lastGearLabel = vehicle.gearLabel;
    }

    // Subtle differential/transmission whine above 12 km/h
    const whineHowl = this.loader.getPrimaryHowl('drivetrain_whine');
    if (whineHowl && whineHowl.state() === 'loaded') {
      const whineLevel =
        clamp((vehicle.speedKmh - 10) / 70, 0, 1) * (0.1 + vehicle.engineLoad * 0.14);
      const vol = this.mixer.getEffectiveVolume('effects', whineLevel, {
        isExteriorSource: !isCockpitCamera,
      });
      if (vol <= 0.004) {
        this.stopWhine();
      } else {
        try {
          if (this.whineSoundId === null || !whineHowl.playing(this.whineSoundId)) {
            this.whineSoundId = whineHowl.play();
          }
          whineHowl.volume(vol, this.whineSoundId);
          whineHowl.rate(clamp(0.75 + vehicle.speedKmh / 95, 0.72, 1.38), this.whineSoundId);
        } catch {
          // safe no-op
        }
      }
    }

    // Reverse warning chirp when in Reverse gear with engine running
    if (vehicle.engineRunning && vehicle.gearLabel === 'R') {
      this.reverseBeepTimerS -= dt;
      if (this.reverseBeepTimerS <= 0) {
        this.reverseBeepTimerS = 0.82;
        const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.24 : 0.46, {
          isExteriorSource: true,
        });
        this.pool.playPooled('reverse_beeper', this.loader.getHowls('reverse_beeper'), vol, {
          cooldownMs: 650,
        });
      }
    } else {
      this.reverseBeepTimerS = 0.05;
    }
  }

  public syncPaused(): void {
    this.stopWhine();
  }

  public reset(initialGearLabel = 'N'): void {
    this.lastGearLabel = initialGearLabel;
    this.lastShiftPlayedLabel = initialGearLabel;
    this.reverseBeepTimerS = 0.05;
    this.stopWhine();
  }

  public dispose(): void {
    this.stopWhine();
  }

  private stopWhine(): void {
    const whineHowl = this.loader.getPrimaryHowl('drivetrain_whine');
    if (whineHowl && this.whineSoundId !== null) {
      try {
        if (whineHowl.playing(this.whineSoundId)) {
          whineHowl.stop(this.whineSoundId);
        }
      } catch {
        // safe no-op
      }
    }
    this.whineSoundId = null;
  }
}
