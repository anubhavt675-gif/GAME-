export type TimeOfDayPresetId =
  'earlyMorning' | 'sunrise' | 'midday' | 'afternoon' | 'sunset' | 'night' | 'midnight';

export interface TimeOfDayPreset {
  id: TimeOfDayPresetId;
  label: string;
  hour24: number;
  formattedTime: string;
}

export interface TimeAtmosphereState {
  hour24: number;
  formattedTime: string;
  phaseLabel: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunDirection: [number, number, number];
  moonDirection: [number, number, number];
  daylightFactor: number;
  twilightFactor: number;
  nightFactor: number;
  sunColorHex: number;
  sunIntensity: number;
  moonIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  ambientHex: number;
  ambientIntensity: number;
  zenithColorHex: number;
  horizonColorHex: number;
  fogColorHex: number;
  cloudTintHex: number;
  starVisibility: number;
  moonVisibility: number;
  exposure: number;
  envIntensity: number;
  ambientTemperatureC: number;
}
