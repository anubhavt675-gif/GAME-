import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TurnSignalState } from '@vehicles/TruckConfig';
import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import { AUDIO_COOLDOWNS_MS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

/**
 * Synchronizes crisp cockpit/dashboard sounds: indicator relay flash ticks,
 * wiper blade sweeps, ignition switch click, and fuel/condition warning chimes.
 */
export class InteriorAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;

  private indicatorTimerS = 0;
  private prevIndicatorActive = false;
  private wiperTimerS = 0;
  private prevRunning = false;
  private prevFuelLow = false;
  private lastLowFuelWarnMs = -Infinity;
  private lastDamageWarnMs = -Infinity;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public update(
    dt: number,
    vehicle: VehicleTelemetrySnapshot,
    turnSignal: TurnSignalState,
    hazardLightsOn: boolean,
    wiperMode: WiperSpeedMode,
    isCockpitCamera: boolean,
    paused: boolean,
  ): void {
    if (paused || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) return;

    const cabinGain = isCockpitCamera ? 1.0 : 0.32;

    // Ignition switch click
    if (vehicle.engineRunning !== this.prevRunning) {
      this.prevRunning = vehicle.engineRunning;
      const vol = this.mixer.getEffectiveVolume('effects', 0.48 * cabinGain);
      this.pool.playPooled('ignition_switch', this.loader.getHowls('ignition_switch'), vol, {
        cooldownMs: 140,
      });
    }

    // Indicator / hazard relay clicking (~1.9 Hz alternating tick/tock pitch)
    const indActive = turnSignal !== 'off' || hazardLightsOn;
    if (indActive) {
      if (!this.prevIndicatorActive) {
        this.indicatorTimerS = 0;
      }
      this.indicatorTimerS -= dt;
      if (this.indicatorTimerS <= 0) {
        this.indicatorTimerS = 0.42;
        const vol = this.mixer.getEffectiveVolume('effects', 0.42 * cabinGain);
        this.pool.playPooled('indicator_tick', this.loader.getHowls('indicator_tick'), vol, {
          cooldownMs: 260,
          rate: hazardLightsOn ? 1.06 : 0.98,
        });
      }
    } else {
      this.indicatorTimerS = 0;
    }
    this.prevIndicatorActive = indActive;

    // Windshield wiper blade sweep cadence synchronized to mode
    if (wiperMode !== 'off') {
      const periodS = wiperMode === 'fast' ? 0.62 : wiperMode === 'slow' ? 1.12 : 2.35;
      this.wiperTimerS -= dt;
      if (this.wiperTimerS <= 0) {
        this.wiperTimerS = periodS;
        const vol = this.mixer.getEffectiveVolume('effects', 0.34 * (isCockpitCamera ? 1.0 : 0.25));
        this.pool.playPooled('wiper_sweep', this.loader.getHowls('wiper_sweep'), vol, {
          cooldownMs: AUDIO_COOLDOWNS_MS.wiperSweep,
          rate: wiperMode === 'fast' ? 1.18 : 0.96,
        });
      }
    } else {
      this.wiperTimerS = 0.05;
    }

    // Gentle low-fuel / severe damage alert chime with long cooldown
    const nowMs = performance.now();
    if (
      vehicle.fuelLow &&
      (!this.prevFuelLow || nowMs - this.lastLowFuelWarnMs > AUDIO_COOLDOWNS_MS.lowFuelWarning)
    ) {
      this.lastLowFuelWarnMs = nowMs;
      const vol = this.mixer.getEffectiveVolume('effects', 0.38 * cabinGain);
      this.pool.playPooled('warning_chime', this.loader.getHowls('warning_chime'), vol, {
        cooldownMs: AUDIO_COOLDOWNS_MS.lowFuelWarning,
      });
    }
    this.prevFuelLow = vehicle.fuelLow;

    if (
      vehicle.engineConditionPct < 35 &&
      nowMs - this.lastDamageWarnMs > AUDIO_COOLDOWNS_MS.damageWarning
    ) {
      this.lastDamageWarnMs = nowMs;
      const vol = this.mixer.getEffectiveVolume('effects', 0.4 * cabinGain);
      this.pool.playPooled('warning_chime', this.loader.getHowls('warning_chime'), vol, {
        rate: 0.85,
        cooldownMs: AUDIO_COOLDOWNS_MS.damageWarning,
      });
    }
  }

  public reset(engineRunning = false): void {
    this.prevRunning = engineRunning;
    this.prevIndicatorActive = false;
    this.indicatorTimerS = 0;
    this.wiperTimerS = 0.05;
    this.prevFuelLow = false;
  }
}
