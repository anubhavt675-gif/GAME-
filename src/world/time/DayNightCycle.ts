import * as THREE from 'three';
import { clamp } from '@utils/math';
import type { TimeAtmosphereState } from './TimeOfDayTypes';

interface SkyKeyframe {
  hour: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  ambientHex: number;
  ambientIntensity: number;
  zenithHex: number;
  horizonHex: number;
  fogHex: number;
  cloudTintHex: number;
  exposure: number;
  envIntensity: number;
  tempBaseC: number;
}

// Smoothly sampled 24h Himalayan atmospheric lighting lookup keyframes
const KEYFRAMES: readonly SkyKeyframe[] = [
  {
    hour: 0,
    sunHex: 0x9ab8e4,
    sunIntensity: 0.0,
    hemiSkyHex: 0x223656,
    hemiGroundHex: 0x131922,
    hemiIntensity: 0.42,
    ambientHex: 0x3b5278,
    ambientIntensity: 0.24,
    zenithHex: 0x060d1c,
    horizonHex: 0x14223a,
    fogHex: 0x152338,
    cloudTintHex: 0x26354d,
    exposure: 0.78,
    envIntensity: 0.14,
    tempBaseC: 4.5,
  },
  {
    hour: 5.0,
    sunHex: 0xd99b72,
    sunIntensity: 0.12,
    hemiSkyHex: 0x384d72,
    hemiGroundHex: 0x1e242c,
    hemiIntensity: 0.44,
    ambientHex: 0x4b5f82,
    ambientIntensity: 0.22,
    zenithHex: 0x11203d,
    horizonHex: 0x42516e,
    fogHex: 0x47566e,
    cloudTintHex: 0x6c6878,
    exposure: 0.82,
    envIntensity: 0.18,
    tempBaseC: 4.0,
  },
  {
    hour: 6.5,
    sunHex: 0xffa45b,
    sunIntensity: 1.55,
    hemiSkyHex: 0x89aad8,
    hemiGroundHex: 0x4b4238,
    hemiIntensity: 0.52,
    ambientHex: 0x99a9c2,
    ambientIntensity: 0.14,
    zenithHex: 0x28568f,
    horizonHex: 0xebb182,
    fogHex: 0xd9b392,
    cloudTintHex: 0xf7cbb0,
    exposure: 0.92,
    envIntensity: 0.34,
    tempBaseC: 7.5,
  },
  {
    hour: 8.5,
    sunHex: 0xffecc8,
    sunIntensity: 3.35,
    hemiSkyHex: 0x80b8f0,
    hemiGroundHex: 0x3b4832,
    hemiIntensity: 0.48,
    ambientHex: 0xaac4e2,
    ambientIntensity: 0.06,
    zenithHex: 0x1450a6,
    horizonHex: 0x9ecbf0,
    fogHex: 0xaad0ec,
    cloudTintHex: 0xffffff,
    exposure: 1.02,
    envIntensity: 0.52,
    tempBaseC: 13.0,
  },
  {
    hour: 12.5,
    sunHex: 0xfff5e2,
    sunIntensity: 3.55,
    hemiSkyHex: 0x88c2f8,
    hemiGroundHex: 0x3f4e36,
    hemiIntensity: 0.52,
    ambientHex: 0xb4cde8,
    ambientIntensity: 0.06,
    zenithHex: 0x1252b2,
    horizonHex: 0xa6d2f4,
    fogHex: 0xb2d4ee,
    cloudTintHex: 0xffffff,
    exposure: 1.04,
    envIntensity: 0.56,
    tempBaseC: 19.0,
  },
  {
    hour: 16.0,
    sunHex: 0xffebd0,
    sunIntensity: 3.35,
    hemiSkyHex: 0x84b8eb,
    hemiGroundHex: 0x3e4b34,
    hemiIntensity: 0.5,
    ambientHex: 0xb0c8e4,
    ambientIntensity: 0.06,
    zenithHex: 0x144ea2,
    horizonHex: 0xa8d0ee,
    fogHex: 0xb4d2ea,
    cloudTintHex: 0xfff9f0,
    exposure: 1.08,
    envIntensity: 0.65,
    tempBaseC: 17.5,
  },
  {
    hour: 18.0,
    sunHex: 0xff823a,
    sunIntensity: 2.1,
    hemiSkyHex: 0x7b92c4,
    hemiGroundHex: 0x4a3830,
    hemiIntensity: 0.58,
    ambientHex: 0x948dad,
    ambientIntensity: 0.15,
    zenithHex: 0x1a346b,
    horizonHex: 0xf69856,
    fogHex: 0xd89268,
    cloudTintHex: 0xffb37c,
    exposure: 1.02,
    envIntensity: 0.48,
    tempBaseC: 12.5,
  },
  {
    hour: 19.5,
    sunHex: 0xc07268,
    sunIntensity: 0.14,
    hemiSkyHex: 0x32476e,
    hemiGroundHex: 0x192028,
    hemiIntensity: 0.44,
    ambientHex: 0x485c80,
    ambientIntensity: 0.22,
    zenithHex: 0x0d1933,
    horizonHex: 0x354463,
    fogHex: 0x293750,
    cloudTintHex: 0x4e526b,
    exposure: 0.82,
    envIntensity: 0.18,
    tempBaseC: 8.5,
  },
  {
    hour: 21.5,
    sunHex: 0x9ab8e4,
    sunIntensity: 0.0,
    hemiSkyHex: 0x223656,
    hemiGroundHex: 0x131922,
    hemiIntensity: 0.42,
    ambientHex: 0x3b5278,
    ambientIntensity: 0.24,
    zenithHex: 0x060d1c,
    horizonHex: 0x14223a,
    fogHex: 0x152338,
    cloudTintHex: 0x26354d,
    exposure: 0.78,
    envIntensity: 0.14,
    tempBaseC: 6.0,
  },
  {
    hour: 24.0,
    sunHex: 0x9ab8e4,
    sunIntensity: 0.0,
    hemiSkyHex: 0x223656,
    hemiGroundHex: 0x131922,
    hemiIntensity: 0.42,
    ambientHex: 0x3b5278,
    ambientIntensity: 0.24,
    zenithHex: 0x060d1c,
    horizonHex: 0x14223a,
    fogHex: 0x152338,
    cloudTintHex: 0x26354d,
    exposure: 0.78,
    envIntensity: 0.14,
    tempBaseC: 4.5,
  },
];

const cA = new THREE.Color();
const cB = new THREE.Color();
const dirScratch = new THREE.Vector3();
const moonDirScratch = new THREE.Vector3();

function lerpHex(hexA: number, hexB: number, t: number): number {
  cA.setHex(hexA);
  cB.setHex(hexB);
  cA.lerp(cB, t);
  return cA.getHex();
}

export function formatHour24(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function resolvePhaseLabel(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h >= 4.5 && h < 6.25) return 'Early Morning';
  if (h >= 6.25 && h < 8.0) return 'Sunrise';
  if (h >= 8.0 && h < 11.5) return 'Morning';
  if (h >= 11.5 && h < 15.0) return 'Midday';
  if (h >= 15.0 && h < 17.5) return 'Afternoon';
  if (h >= 17.5 && h < 19.0) return 'Sunset';
  if (h >= 19.0 && h < 20.5) return 'Dusk';
  return 'Night';
}

/**
 * Evaluates astronomical sun/moon positions & interpolated Himalayan sky/lighting parameters
 * for any continuous virtual hour [0, 24).
 */
export function evaluateDayNightAtmosphere(hour24: number): TimeAtmosphereState {
  const h = ((hour24 % 24) + 24) % 24;

  let k0 = KEYFRAMES[0]!;
  let k1 = KEYFRAMES[KEYFRAMES.length - 1]!;
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i]!;
    const b = KEYFRAMES[i + 1]!;
    if (h >= a.hour && h <= b.hour) {
      k0 = a;
      k1 = b;
      break;
    }
  }
  const span = Math.max(0.001, k1.hour - k0.hour);
  const rawT = clamp((h - k0.hour) / span, 0, 1);
  // Smoothstep easing prevents velocity kinks across keyframe boundaries
  const t = rawT * rawT * (3 - 2 * rawT);

  // Sun rises at ~06:00 East (+X,+Z valley side), zenith ~12:30, sets at ~18:30 West
  const solarPhase = ((h - 6.0) / 24.0) * Math.PI * 2;
  const sinElev = Math.sin(solarPhase);
  const sunElevationDeg = sinElev * 56.0;
  const elevRad = (Math.max(-25, sunElevationDeg) * Math.PI) / 180;
  const azimDeg = ((h - 6.0) / 12.5) * 180;
  const azimRad = (azimDeg * Math.PI) / 180;

  // Map azimuth onto Himalayan road compass so late afternoon mirrors Phase 08 (0.62, 0.46, 0.64)
  dirScratch
    .set(
      Math.cos(elevRad) * Math.cos(azimRad - 0.65),
      Math.sin(elevRad),
      Math.cos(elevRad) * Math.sin(azimRad - 0.65) + 0.25,
    )
    .normalize();

  // Moon travels counter-arc across upper Himalayan ridges at night
  const moonPhase = solarPhase + Math.PI;
  const moonElevRad = (Math.max(12, Math.sin(moonPhase) * 44.0) * Math.PI) / 180;
  moonDirScratch
    .set(-Math.cos(moonElevRad) * 0.65, Math.sin(moonElevRad), Math.cos(moonElevRad) * 0.55)
    .normalize();

  const daylightFactor = clamp(sinElev * 1.45, 0, 1);
  const nightFactor = clamp(-sinElev * 1.85 + 0.15, 0, 1);
  const twilightFactor = clamp(1.0 - Math.abs(sinElev) * 3.2, 0, 1);

  const starVisibility = clamp((nightFactor - 0.25) / 0.65, 0, 1);
  const moonVisibility = clamp((nightFactor - 0.1) / 0.55, 0, 1);
  const moonIntensity = moonVisibility * 0.58;

  return {
    hour24: h,
    formattedTime: formatHour24(h),
    phaseLabel: resolvePhaseLabel(h),
    sunElevationDeg: Number(sunElevationDeg.toFixed(1)),
    sunAzimuthDeg: Number((((azimDeg % 360) + 360) % 360).toFixed(1)),
    sunDirection: [dirScratch.x, dirScratch.y, dirScratch.z],
    moonDirection: [moonDirScratch.x, moonDirScratch.y, moonDirScratch.z],
    daylightFactor,
    twilightFactor,
    nightFactor,
    sunColorHex: lerpHex(k0.sunHex, k1.sunHex, t),
    sunIntensity: k0.sunIntensity + (k1.sunIntensity - k0.sunIntensity) * t,
    moonIntensity,
    hemiSkyHex: lerpHex(k0.hemiSkyHex, k1.hemiSkyHex, t),
    hemiGroundHex: lerpHex(k0.hemiGroundHex, k1.hemiGroundHex, t),
    hemiIntensity: k0.hemiIntensity + (k1.hemiIntensity - k0.hemiIntensity) * t,
    ambientHex: lerpHex(k0.ambientHex, k1.ambientHex, t),
    ambientIntensity: k0.ambientIntensity + (k1.ambientIntensity - k0.ambientIntensity) * t,
    zenithColorHex: lerpHex(k0.zenithHex, k1.zenithHex, t),
    horizonColorHex: lerpHex(k0.horizonHex, k1.horizonHex, t),
    fogColorHex: lerpHex(k0.fogHex, k1.fogHex, t),
    cloudTintHex: lerpHex(k0.cloudTintHex, k1.cloudTintHex, t),
    starVisibility,
    moonVisibility,
    exposure: k0.exposure + (k1.exposure - k0.exposure) * t,
    envIntensity: k0.envIntensity + (k1.envIntensity - k0.envIntensity) * t,
    ambientTemperatureC: k0.tempBaseC + (k1.tempBaseC - k0.tempBaseC) * t,
  };
}
