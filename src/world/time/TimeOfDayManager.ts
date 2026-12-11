import {
  DEFAULT_DAY_DURATION_SECONDS,
  DEFAULT_START_HOUR,
  TIME_OF_DAY_PRESETS,
} from './TimeOfDayConfig';
import { evaluateDayNightAtmosphere } from './DayNightCycle';
import type { TimeAtmosphereState, TimeOfDayPresetId } from './TimeOfDayTypes';

export class TimeOfDayManager {
  private hour24 = DEFAULT_START_HOUR;
  private cycleEnabled = true;
  private speedMultiplier = 1;
  private dayDurationSeconds = DEFAULT_DAY_DURATION_SECONDS;

  constructor(initialHour24 = DEFAULT_START_HOUR) {
    this.hour24 = ((initialHour24 % 24) + 24) % 24;
  }

  public setHour24(hour24: number): void {
    this.hour24 = ((hour24 % 24) + 24) % 24;
  }

  public getHour24(): number {
    return this.hour24;
  }

  public setPreset(presetId: TimeOfDayPresetId): number {
    const preset = TIME_OF_DAY_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      this.setHour24(preset.hour24);
    }
    return this.hour24;
  }

  public setCycleEnabled(enabled: boolean): void {
    this.cycleEnabled = enabled;
  }

  public isCycleEnabled(): boolean {
    return this.cycleEnabled;
  }

  public setSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = Math.max(0, Math.min(120, multiplier));
  }

  public getSpeedMultiplier(): number {
    return this.speedMultiplier;
  }

  public setDayDurationSeconds(seconds: number): void {
    this.dayDurationSeconds = Math.max(60, seconds);
  }

  public update(dt: number): TimeAtmosphereState {
    if (this.cycleEnabled && this.speedMultiplier > 0 && dt > 0) {
      const hoursPerSecond = (24 / this.dayDurationSeconds) * this.speedMultiplier;
      this.hour24 = (this.hour24 + dt * hoursPerSecond) % 24;
    }
    return this.evaluate();
  }

  public evaluate(): TimeAtmosphereState {
    return evaluateDayNightAtmosphere(this.hour24);
  }
}
