import type { TimeOfDayPresetId } from '@world/time/TimeOfDayTypes';

export type WeatherMode =
  | 'CLEAR'
  | 'PARTLY_CLOUDY'
  | 'OVERCAST'
  | 'LIGHT_RAIN'
  | 'MODERATE_RAIN'
  | 'HEAVY_RAIN'
  | 'THUNDERSTORM'
  | 'LIGHT_FOG'
  | 'DENSE_FOG'
  | 'LIGHT_SNOW'
  | 'HEAVY_SNOW';

export interface WeatherModeProfile {
  id: WeatherMode;
  label: string;
  shortLabel: string;
  cloudCoverage: number;
  cloudDarkness: number;
  fogDensityMultiplier: number;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  targetWetness: number;
  targetSnowAccumulation: number;
  sunAttenuation: number;
  ambientAttenuation: number;
  exposureScale: number;
  temperatureOffsetC: number;
  lightningActive: boolean;
}

export interface WeatherPreferences {
  autoWeather: boolean;
  manualWeatherMode: WeatherMode;
  rainScale: number;
  snowScale: number;
  fogScale: number;
  windScale: number;
  lightningEnabled: boolean;
  windshieldEffectsEnabled: boolean;
  transitionDurationS: number;
  cycleTimeOfDay: boolean;
  timeOfDayHours: number;
  timeSpeedMultiplier: number;
}

export interface WeatherRuntimeState {
  currentMode: WeatherMode;
  targetMode: WeatherMode;
  transitionProgress: number;
  cloudCoverage: number;
  cloudDarkness: number;
  fogDensity: number;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  windAngleRad: number;
  windVector: [number, number];
  surfaceWetness: number;
  surfaceSnow: number;
  sunAttenuation: number;
  ambientAttenuation: number;
  exposureScale: number;
  lightningFlash: number;
  temperatureC: number;
}

export interface WeatherTelemetrySnapshot {
  mode: WeatherMode;
  modeLabel: string;
  targetMode: WeatherMode;
  autoWeather: boolean;
  transitionProgress: number;
  rainIntensity: number;
  snowIntensity: number;
  fogDensity: number;
  windSpeedKmh: number;
  surfaceWetness: number;
  surfaceSnow: number;
  lightningFlash: number;
  temperatureC: number;
  formattedTime: string;
  hour24: number;
  timePhaseLabel: string;
  daylightFactor: number;
  nightFactor: number;
  presetHint?: TimeOfDayPresetId;
}

export interface WeatherAudioEvents {
  rainIntensity: number;
  snowIntensity: number;
  windIntensity: number;
  wetRoadIntensity: number;
  thunderTriggered: boolean;
  wiperActive: boolean;
  transitioning: boolean;
}
