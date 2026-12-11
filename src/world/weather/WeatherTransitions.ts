import { clamp, lerp } from '@utils/math';
import { AUTO_WEATHER_SEQUENCE, WEATHER_MODE_PROFILES } from './WeatherConfig';
import type { WeatherMode, WeatherPreferences } from './WeatherTypes';

export interface InterpolatedWeatherScalars {
  currentMode: WeatherMode;
  targetMode: WeatherMode;
  transitionProgress: number;
  cloudCoverage: number;
  cloudDarkness: number;
  fogDensityMultiplier: number;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  surfaceWetness: number;
  surfaceSnow: number;
  sunAttenuation: number;
  ambientAttenuation: number;
  exposureScale: number;
  temperatureOffsetC: number;
  lightningActive: boolean;
}

/**
 * Smoothly blends between atmospheric states without abrupt single-frame jumps.
 * Wetness and snow coverage have realistic asymmetric accumulation/drying lag.
 */
export class WeatherTransitions {
  private currentMode: WeatherMode = 'CLEAR';
  private targetMode: WeatherMode = 'CLEAR';
  private transitionProgress = 1;
  private transitionDurationS = 10;

  private cloudCoverage = WEATHER_MODE_PROFILES.CLEAR.cloudCoverage;
  private cloudDarkness = WEATHER_MODE_PROFILES.CLEAR.cloudDarkness;
  private fogDensityMultiplier = WEATHER_MODE_PROFILES.CLEAR.fogDensityMultiplier;
  private rainIntensity = 0;
  private snowIntensity = 0;
  private windStrength = WEATHER_MODE_PROFILES.CLEAR.windStrength;
  private surfaceWetness = 0;
  private surfaceSnow = 0;
  private sunAttenuation = 1;
  private ambientAttenuation = 1;
  private exposureScale = 1;
  private temperatureOffsetC = 0;

  private autoIndex = 0;
  private autoTimerS = 0;

  public setTargetMode(mode: WeatherMode, transitionDurationS = 10, immediate = false): void {
    this.transitionDurationS = Math.max(0.25, transitionDurationS);
    if (immediate) {
      const p = WEATHER_MODE_PROFILES[mode];
      this.currentMode = mode;
      this.targetMode = mode;
      this.transitionProgress = 1;
      this.cloudCoverage = p.cloudCoverage;
      this.cloudDarkness = p.cloudDarkness;
      this.fogDensityMultiplier = p.fogDensityMultiplier;
      this.rainIntensity = p.rainIntensity;
      this.snowIntensity = p.snowIntensity;
      this.windStrength = p.windStrength;
      this.surfaceWetness = p.targetWetness;
      this.surfaceSnow = p.targetSnowAccumulation;
      this.sunAttenuation = p.sunAttenuation;
      this.ambientAttenuation = p.ambientAttenuation;
      this.exposureScale = p.exposureScale;
      this.temperatureOffsetC = p.temperatureOffsetC;
      return;
    }

    if (this.targetMode !== mode) {
      this.currentMode = this.targetMode;
      this.targetMode = mode;
      this.transitionProgress = 0;
    }
  }

  public advanceAutoSchedule(dt: number, transitionDurationS: number): void {
    const slot = AUTO_WEATHER_SEQUENCE[this.autoIndex % AUTO_WEATHER_SEQUENCE.length]!;
    if (this.targetMode !== slot.mode) {
      this.setTargetMode(slot.mode, transitionDurationS, false);
    }
    this.autoTimerS += dt;
    if (this.autoTimerS >= slot.durationS) {
      this.autoTimerS = 0;
      this.autoIndex = (this.autoIndex + 1) % AUTO_WEATHER_SEQUENCE.length;
      const nextSlot = AUTO_WEATHER_SEQUENCE[this.autoIndex]!;
      this.setTargetMode(nextSlot.mode, transitionDurationS, false);
    }
  }

  public update(dt: number, prefs: WeatherPreferences): InterpolatedWeatherScalars {
    const clampedDt = clamp(dt, 0, 0.25);
    this.transitionDurationS = Math.max(0.5, prefs.transitionDurationS);

    if (prefs.autoWeather) {
      this.advanceAutoSchedule(clampedDt, this.transitionDurationS);
    } else if (this.targetMode !== prefs.manualWeatherMode) {
      this.setTargetMode(prefs.manualWeatherMode, this.transitionDurationS, false);
    }

    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(
        1,
        this.transitionProgress + clampedDt / this.transitionDurationS,
      );
      if (this.transitionProgress >= 1) {
        this.currentMode = this.targetMode;
      }
    }

    const dst = WEATHER_MODE_PROFILES[this.targetMode];
    const blendAlpha =
      1 - Math.exp((-2.8 * clampedDt) / Math.max(1, this.transitionDurationS * 0.25));

    const targetRain = dst.rainIntensity * clamp(prefs.rainScale, 0, 1.5);
    const targetSnow = dst.snowIntensity * clamp(prefs.snowScale, 0, 1.5);
    const targetFogMult = 1 + (dst.fogDensityMultiplier - 1) * clamp(prefs.fogScale, 0, 1.5);
    const targetWind = dst.windStrength * clamp(prefs.windScale, 0, 1.5);

    this.cloudCoverage = lerp(this.cloudCoverage, dst.cloudCoverage, blendAlpha);
    this.cloudDarkness = lerp(this.cloudDarkness, dst.cloudDarkness, blendAlpha);
    this.fogDensityMultiplier = lerp(this.fogDensityMultiplier, targetFogMult, blendAlpha);
    this.rainIntensity = lerp(this.rainIntensity, targetRain, blendAlpha);
    this.snowIntensity = lerp(this.snowIntensity, targetSnow, blendAlpha);
    this.windStrength = lerp(this.windStrength, targetWind, blendAlpha);
    this.sunAttenuation = lerp(this.sunAttenuation, dst.sunAttenuation, blendAlpha);
    this.ambientAttenuation = lerp(this.ambientAttenuation, dst.ambientAttenuation, blendAlpha);
    this.exposureScale = lerp(this.exposureScale, dst.exposureScale, blendAlpha);
    this.temperatureOffsetC = lerp(this.temperatureOffsetC, dst.temperatureOffsetC, blendAlpha);

    // Surface wetness accumulates during rainfall/fog and dries smoothly after rain ceases
    const targetWet = clamp(
      dst.targetWetness * (dst.rainIntensity > 0 ? clamp(prefs.rainScale, 0.2, 1.2) : 1),
      0,
      1,
    );
    const wetRate = targetWet > this.surfaceWetness ? 0.14 : 0.045;
    this.surfaceWetness = lerp(
      this.surfaceWetness,
      targetWet,
      1 - Math.exp(-wetRate * clampedDt * 2.5),
    );

    // Snow accumulates steadily during snowfall and melts gently afterward
    const targetSnowCover = clamp(
      dst.targetSnowAccumulation * clamp(prefs.snowScale, 0.2, 1.2),
      0,
      1,
    );
    const snowRate = targetSnowCover > this.surfaceSnow ? 0.08 : 0.04;
    this.surfaceSnow = lerp(
      this.surfaceSnow,
      targetSnowCover,
      1 - Math.exp(-snowRate * clampedDt * 2.5),
    );

    return {
      currentMode: this.currentMode,
      targetMode: this.targetMode,
      transitionProgress: this.transitionProgress,
      cloudCoverage: this.cloudCoverage,
      cloudDarkness: this.cloudDarkness,
      fogDensityMultiplier: this.fogDensityMultiplier,
      rainIntensity: this.rainIntensity,
      snowIntensity: this.snowIntensity,
      windStrength: this.windStrength,
      surfaceWetness: this.surfaceWetness,
      surfaceSnow: this.surfaceSnow,
      sunAttenuation: this.sunAttenuation,
      ambientAttenuation: this.ambientAttenuation,
      exposureScale: this.exposureScale,
      temperatureOffsetC: this.temperatureOffsetC,
      lightningActive: dst.lightningActive && this.transitionProgress > 0.35,
    };
  }
}
