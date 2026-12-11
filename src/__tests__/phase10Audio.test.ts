import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AudioManager } from '@audio/AudioManager';
import { DEFAULT_AUDIO_SETTINGS, PHASE10_AUDIO_MANIFEST } from '@audio/AudioConfig';
import { normalizeAudioSettings } from '@audio/AudioSettings';
import { computeDieselBandBlend } from '@audio/EngineAudio';
import { computeEnvironmentMix } from '@audio/EnvironmentAudio';
import { computeSpatialAttenuation } from '@audio/SpatialAudio';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import { useGameStore } from '@stores/useGameStore';

const ROOT = resolve(__dirname, '..', '..');

describe('Phase 10: Realistic Vehicle Audio & Immersive Sound System', () => {
  it('stores all 46 local audio assets within the compact 5 MB browser payload budget', () => {
    const audioRoot = resolve(ROOT, 'public', 'assets', 'audio');
    expect(existsSync(audioRoot)).toBe(true);

    let totalBytes = 0;
    for (const entry of PHASE10_AUDIO_MANIFEST) {
      const rel = entry.src[0]!.replace(/^\//, '');
      const fullPath = resolve(ROOT, 'public', rel);
      expect(existsSync(fullPath)).toBe(true);
      totalBytes += statSync(fullPath).size;
    }

    expect(PHASE10_AUDIO_MANIFEST.length).toBeGreaterThanOrEqual(40);
    // Strict browser payload budget check (< 5 MB)
    expect(totalBytes).toBeLessThan(5 * 1024 * 1024);

    // Ensure subdirectory structure matches modular architecture
    for (const sub of [
      'engine',
      'transmission',
      'brakes',
      'horn',
      'tyres',
      'suspension',
      'collision',
      'interior',
      'environment',
      'weather',
      'music',
      'ui',
    ]) {
      expect(readdirSync(resolve(audioRoot, sub)).length).toBeGreaterThan(0);
    }
  });

  it('computes smooth bounded multi-RPM diesel blending without abrupt jumps or excessive pitch warp', () => {
    const idleBands = computeDieselBandBlend(750, 0.05, 0);
    const climbBands = computeDieselBandBlend(1950, 0.92, 28);

    const idleGain = idleBands.find((b) => b.id === 'engine_idle')!.gain;
    const highIdleGain = idleBands.find((b) => b.id === 'engine_high')!.gain;
    expect(idleGain).toBeGreaterThan(highIdleGain);

    const medClimbGain = climbBands.find((b) => b.id === 'engine_med')!.gain;
    const highClimbGain = climbBands.find((b) => b.id === 'engine_high')!.gain;
    expect(medClimbGain + highClimbGain).toBeGreaterThan(0.7);
    expect(medClimbGain).toBeGreaterThan(0.25);
    expect(highClimbGain).toBeGreaterThan(0.25);

    for (const b of [...idleBands, ...climbBands]) {
      expect(b.rate).toBeGreaterThanOrEqual(0.68);
      expect(b.rate).toBeLessThanOrEqual(1.42);
      expect(Number.isFinite(b.gain)).toBe(true);
    }
  });

  it('differentiates daytime bird forest ambience from quiet nocturnal crickets and storm suppression', () => {
    const dayClear = computeEnvironmentMix({
      altitudeM: 180,
      windSpeedKmh: 8,
      vehicleSpeedKmh: 20,
      rainIntensity: 0,
      snowIntensity: 0,
      daylightFactor: 1,
      nightFactor: 0,
      forestDensity01: 0.9,
      nearVillage01: 0.5,
    });
    const nightClear = computeEnvironmentMix({
      altitudeM: 180,
      windSpeedKmh: 8,
      vehicleSpeedKmh: 20,
      rainIntensity: 0,
      snowIntensity: 0,
      daylightFactor: 0,
      nightFactor: 1,
      forestDensity01: 0.9,
      nearVillage01: 0.5,
    });
    const storm = computeEnvironmentMix({
      altitudeM: 380,
      windSpeedKmh: 58,
      vehicleSpeedKmh: 20,
      rainIntensity: 0.95,
      snowIntensity: 0,
      daylightFactor: 0.4,
      nightFactor: 0.2,
      forestDensity01: 0.9,
      nearVillage01: 0.2,
    });

    expect(dayClear.env_forest_day).toBeGreaterThan(0.5);
    expect(dayClear.env_night_crickets).toBe(0);
    expect(nightClear.env_night_crickets).toBeGreaterThan(0.5);
    expect(nightClear.env_forest_day).toBe(0);
    expect(storm.env_wind).toBeGreaterThan(dayClear.env_wind);
    expect(storm.env_forest_day).toBeLessThan(dayClear.env_forest_day);
  });

  it('handles mixer categories, cockpit filtering, CrazyGames ad mute, spatial attenuation, and pause/resume cleanly', () => {
    const mgr = new AudioManager();
    mgr.applySettings(DEFAULT_AUDIO_SETTINGS);
    mgr.unlock();

    const veh = createEmptyVehicleTelemetry();
    veh.engineRunning = true;
    veh.rpm = 1650;
    veh.speedKmh = 42;
    veh.groundedWheels = 6;
    veh.surface = 'gravel';

    // Cockpit mode engages acoustic lowpass attenuation vs exterior mode
    mgr.update({
      dt: 0.05,
      paused: false,
      cameraMode: 'cockpit',
      cameraPosition: new THREE.Vector3(0, 78, 18),
      cameraForward: new THREE.Vector3(0, 0, -1),
      cameraUp: new THREE.Vector3(0, 1, 0),
      vehiclePosition: new THREE.Vector3(0, 77, 18),
      vehicleSpeedKmh: 42,
      vehicle: veh,
      wiperMode: 'slow',
      turnSignal: 'left',
      hazardLightsOn: false,
      hornHeld: false,
      weather: {
        mode: 'HEAVY_RAIN',
        modeLabel: 'HVY RAIN',
        targetMode: 'HEAVY_RAIN',
        autoWeather: false,
        transitionProgress: 1,
        rainIntensity: 0.7,
        snowIntensity: 0,
        fogDensity: 1.4,
        windSpeedKmh: 28,
        surfaceWetness: 0.8,
        surfaceSnow: 0,
        lightningFlash: 0,
        temperatureC: 12,
        formattedTime: '14:30',
        hour24: 14.5,
        timePhaseLabel: 'Afternoon',
        daylightFactor: 0.65,
        nightFactor: 0.1,
      },
      altitudeM: 120,
      forestDensity01: 0.8,
      nearVillage01: 0.4,
    });
    for (let i = 0; i < 10; i++) {
      mgr.mixer.updateCockpitAcousticFilter(0.05, true);
    }
    expect(mgr.mixer.getInteriorFilterInfo().active).toBe(true);
    expect(mgr.mixer.getInteriorFilterInfo().lowpassHz).toBeLessThan(3500);

    // CrazyGames mute preserves user preference sliders
    mgr.setMasterVolume(0.75);
    mgr.muteAll();
    expect(mgr.mixer.getEffectiveVolume('engine', 1.0)).toBe(0);
    mgr.unmuteAll();
    expect(mgr.mixer.getEffectiveVolume('engine', 1.0)).toBeGreaterThan(0.5);

    mgr.pauseGameplayAudio();
    expect(mgr.mixer.isGameplayAudioPaused()).toBe(true);
    expect(mgr.mixer.getEffectiveVolume('engine', 1.0)).toBe(0);
    mgr.resumeGameplayAudio();
    expect(mgr.mixer.isGameplayAudioPaused()).toBe(false);

    // Spatial distance attenuation curves monotonically from 1 -> 0
    expect(computeSpatialAttenuation(2, 100)).toBe(1);
    expect(computeSpatialAttenuation(50, 100)).toBeGreaterThan(0.1);
    expect(computeSpatialAttenuation(105, 100)).toBe(0);

    // Phase 10 settings normalization & Zustand store updates
    const upgraded = normalizeAudioSettings({ master: 0.9, ambient: 0.4 });
    expect(upgraded.environment).toBe(0.4);
    expect(upgraded.weather).toBe(0.4);
    useGameStore.getState().setAudioSettings({ traffic: 0.45, hornStyle: 'city' });
    expect(useGameStore.getState().audio.traffic).toBe(0.45);
    expect(useGameStore.getState().audio.hornStyle).toBe('city');

    mgr.dispose();
  });
});
