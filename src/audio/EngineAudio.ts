import type { Howl } from 'howler';
import { clamp, damp } from '@utils/math';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import { AUDIO_LIMITS, DIESEL_RPM_BANDS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';

export interface DieselBandState {
  id: 'engine_idle' | 'engine_low' | 'engine_med' | 'engine_high';
  gain: number;
  rate: number;
}

/**
 * Pure deterministic multi-RPM diesel crossfade solver.
 * Smoothly overlaps 4 distinct diesel recordings across idle -> low -> mid -> high RPM
 * using normalized triangular weights + bounded playback rate so transitions have zero clicks.
 */
export function computeDieselBandBlend(
  rpm: number,
  load01: number,
  speedKmh: number,
): DieselBandState[] {
  const safeRpm = clamp(rpm, 520, 2650);
  const stationaryScalar = speedKmh < 1.5 ? 0.56 + 0.44 * clamp(load01, 0, 1) : 1.0;

  return DIESEL_RPM_BANDS.map((band) => {
    let w: number;
    if (safeRpm <= band.centerRpm) {
      w =
        band.centerRpm === DIESEL_RPM_BANDS[0]?.centerRpm
          ? 1.0 - clamp((safeRpm - band.centerRpm) / 380, 0, 1)
          : clamp((safeRpm - band.minRpm) / Math.max(1, band.centerRpm - band.minRpm), 0, 1);
    } else {
      w =
        band.centerRpm === DIESEL_RPM_BANDS[DIESEL_RPM_BANDS.length - 1]?.centerRpm
          ? 1.0
          : clamp((band.maxRpm - safeRpm) / Math.max(1, band.maxRpm - band.centerRpm), 0, 1);
    }

    // Equal-power smoothstep shaping for seam-free acoustic crossfade
    const shaped = w * w * (3 - 2 * w);
    const loadLift = 0.72 + 0.42 * clamp(load01, 0, 1);
    const rate = clamp(
      safeRpm / band.referencePitchRpm,
      AUDIO_LIMITS.minLoopRate,
      AUDIO_LIMITS.maxLoopRate,
    );

    return {
      id: band.id,
      gain: clamp(shaped * band.baseWeight * loadLift * stationaryScalar, 0, 1),
      rate,
    };
  });
}

/**
 * Manages heavy 6-cylinder diesel startup, shutdown, multi-RPM blended loops,
 * load-sensitive turbocharger spool, and exhaust engine-braking sound.
 */
export class EngineAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private prevRunning = false;
  private smoothedRpm = 0;
  private smoothedLoad = 0;
  private startBlendOutS = 0;

  private readonly playingLoopIds = new Map<string, number>();

  constructor(loader: AudioAssetLoader, mixer: AudioMixer) {
    this.loader = loader;
    this.mixer = mixer;
  }

  public update(
    dt: number,
    vehicle: VehicleTelemetrySnapshot,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    // Ignition edge handling: prevent duplicate starter sounds
    if (vehicle.engineRunning && !this.prevRunning) {
      this.startBlendOutS = 0.75;
      this.playOneShot('engine_start', 0.85, 1.0);
    } else if (!vehicle.engineRunning && this.prevRunning) {
      this.playOneShot('engine_stop', 0.8, vehicle.engineStalled ? 0.86 : 1.0);
    }
    this.prevRunning = vehicle.engineRunning;

    if (!vehicle.engineRunning || paused || this.mixer.isGameplayAudioPaused()) {
      this.smoothedRpm = damp(this.smoothedRpm, 0, 8, safeDt);
      this.silenceLoops();
      return;
    }

    this.startBlendOutS = Math.max(0, this.startBlendOutS - safeDt);
    const starterRamp = 1.0 - Math.min(1, this.startBlendOutS * 1.1) * 0.6;

    this.smoothedRpm = damp(this.smoothedRpm, Math.max(680, vehicle.rpm), 10, safeDt);
    const loadNorm = clamp(
      Math.max(vehicle.engineLoad, vehicle.throttle * 0.75 + (vehicle.cargoKg / 12000) * 0.25),
      0,
      1,
    );
    this.smoothedLoad = damp(this.smoothedLoad, loadNorm, 7, safeDt);

    const cockpitPresence = isCockpitCamera ? 0.88 : 1.04;
    const bands = computeDieselBandBlend(this.smoothedRpm, this.smoothedLoad, vehicle.speedKmh);

    for (const band of bands) {
      const targetVol = this.mixer.getEffectiveVolume(
        'engine',
        band.gain * cockpitPresence * starterRamp,
      );
      this.updateLoop(band.id, targetVol, band.rate);
    }

    // Turbo spool under heavy uphill load > 1200 RPM
    const turboStrength =
      clamp((this.smoothedRpm - 1150) / 1100, 0, 1) * clamp(this.smoothedLoad * 1.15, 0, 1);
    const turboVol = this.mixer.getEffectiveVolume(
      'engine',
      turboStrength * (isCockpitCamera ? 0.18 : 0.28),
    );
    const turboRate = clamp(0.75 + turboStrength * 0.58, 0.72, 1.38);
    this.updateLoop('engine_turbo', turboVol, turboRate);

    // Exhaust / Jake engine brake during zero-throttle downhill overrun
    const engineBrakeActive =
      vehicle.speedKmh > 14 && vehicle.throttle < 0.06 && vehicle.rpm > 1350 && !vehicle.shifting;
    const ebLevel = engineBrakeActive
      ? clamp((vehicle.rpm - 1300) / 950, 0, 1) * (vehicle.braking ? 0.52 : 0.28)
      : 0;
    const ebVol = this.mixer.getEffectiveVolume('engine', ebLevel * (isCockpitCamera ? 0.72 : 1.0));
    this.updateLoop('engine_brake', ebVol, clamp(0.82 + (vehicle.rpm / 2400) * 0.42, 0.78, 1.3));
  }

  public syncPaused(): void {
    this.silenceLoops();
  }

  public reset(engineRunning: boolean): void {
    this.prevRunning = engineRunning;
    this.startBlendOutS = 0;
    this.smoothedRpm = engineRunning ? 750 : 0;
    this.smoothedLoad = 0;
    this.silenceLoops();
  }

  public dispose(): void {
    for (const band of DIESEL_RPM_BANDS) {
      this.stopLoop(band.id);
    }
    this.stopLoop('engine_turbo');
    this.stopLoop('engine_brake');
    this.playingLoopIds.clear();
  }

  private playOneShot(id: string, baseGain: number, rate: number): void {
    if (!this.mixer.isUnlocked()) return;
    const vol = this.mixer.getEffectiveVolume('engine', baseGain);
    if (vol <= 0.002) return;
    const howl = this.loader.getPrimaryHowl(id);
    if (!howl || howl.state() !== 'loaded') return;
    try {
      howl.volume(vol);
      howl.rate(rate);
      howl.play();
    } catch {
      // safe no-op
    }
  }

  private updateLoop(id: string, volume: number, rate: number): void {
    const howl = this.loader.getPrimaryHowl(id);
    if (!howl || howl.state() !== 'loaded') return;

    if (volume <= 0.004 || !this.mixer.isUnlocked()) {
      this.stopLoopInstance(id, howl);
      return;
    }

    try {
      let soundId = this.playingLoopIds.get(id);
      if (soundId === undefined || !howl.playing(soundId)) {
        soundId = howl.play();
        this.playingLoopIds.set(id, soundId);
      }
      howl.volume(volume, soundId);
      howl.rate(rate, soundId);
    } catch {
      // safe no-op
    }
  }

  private silenceLoops(): void {
    for (const band of DIESEL_RPM_BANDS) {
      this.stopLoop(band.id);
    }
    this.stopLoop('engine_turbo');
    this.stopLoop('engine_brake');
  }

  private stopLoop(id: string): void {
    const howl = this.loader.getPrimaryHowl(id);
    if (howl) {
      this.stopLoopInstance(id, howl);
    }
  }

  private stopLoopInstance(id: string, howl: Howl): void {
    const sid = this.playingLoopIds.get(id);
    if (sid !== undefined) {
      try {
        if (howl.playing(sid)) {
          howl.stop(sid);
        }
      } catch {
        // safe cleanup
      }
      this.playingLoopIds.delete(id);
    }
  }
}
