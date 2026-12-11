export * from './WeatherTypes';
export * from './WeatherConfig';
export * from './WeatherTransitions';
export * from './WindSystem';
export * from './LightningSystem';
export * from './RainSystem';
export * from './SnowSystem';
export * from './WetSurfaceManager';
export * from './WeatherManager';

// Preserved Phase 01 baseline weather interface types for backwards compatibility
export type WeatherCondition = 'clear' | 'mist' | 'rain' | 'snow' | 'storm';

export interface TimeOfDayState {
  hourNormalized: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
}

export interface WeatherState {
  condition: WeatherCondition;
  fogDensity: number;
  windSpeedMs: number;
  precipitationIntensity: number;
}

export interface IWeatherSystem {
  setWeather(state: WeatherState): void;
  setTimeOfDay(time: TimeOfDayState): void;
  update(dt: number): void;
  dispose(): void;
}
