import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES } from '@optimization/QualityManager';
import { WindshieldRainSystem } from '@vehicles/interior/WindshieldRainSystem';
import { WiperAnimator } from '@vehicles/interior/WiperAnimator';
import { TruckLighting } from '@vehicles/TruckLighting';
import { evaluateDayNightAtmosphere } from '@world/time/DayNightCycle';
import { TIME_OF_DAY_PRESETS } from '@world/time/TimeOfDayConfig';
import { TimeOfDayManager } from '@world/time/TimeOfDayManager';
import { LightningSystem } from '@world/weather/LightningSystem';
import { RainSystem } from '@world/weather/RainSystem';
import { SnowSystem } from '@world/weather/SnowSystem';
import {
  DEFAULT_WEATHER_PREFERENCES,
  WEATHER_MODE_ORDER,
  WEATHER_MODE_PROFILES,
  WEATHER_QUALITY_BUDGETS,
} from '@world/weather/WeatherConfig';
import { WeatherManager } from '@world/weather/WeatherManager';
import { WeatherTransitions } from '@world/weather/WeatherTransitions';

describe('Phase 09: Dynamic Weather, Atmospheric Simulation & Day-Night Cycle', () => {
  it('defines all 11 weather modes with monotonic quality scaling budgets', () => {
    expect(WEATHER_MODE_ORDER).toHaveLength(11);
    for (const mode of WEATHER_MODE_ORDER) {
      expect(WEATHER_MODE_PROFILES[mode]).toBeDefined();
    }

    expect(WEATHER_QUALITY_BUDGETS.LOW.rainParticleCount).toBeLessThan(
      WEATHER_QUALITY_BUDGETS.MEDIUM.rainParticleCount,
    );
    expect(WEATHER_QUALITY_BUDGETS.MEDIUM.rainParticleCount).toBeLessThan(
      WEATHER_QUALITY_BUDGETS.HIGH.rainParticleCount,
    );
    expect(WEATHER_QUALITY_BUDGETS.HIGH.rainParticleCount).toBeLessThan(
      WEATHER_QUALITY_BUDGETS.ULTRA.rainParticleCount,
    );
  });

  it('interpolates weather transitions smoothly over prolonged cycles without abrupt jumps or NaNs', () => {
    const transitions = new WeatherTransitions();
    const prefs = { ...DEFAULT_WEATHER_PREFERENCES, autoWeather: true, transitionDurationS: 8 };

    let prevRain = 0;
    for (let step = 0; step < 3000; step++) {
      const s = transitions.update(0.25, prefs);
      expect(Number.isFinite(s.cloudCoverage)).toBe(true);
      expect(Number.isFinite(s.rainIntensity)).toBe(true);
      expect(Number.isFinite(s.snowIntensity)).toBe(true);
      expect(Number.isFinite(s.fogDensityMultiplier)).toBe(true);
      expect(Number.isFinite(s.surfaceWetness)).toBe(true);
      expect(Number.isFinite(s.surfaceSnow)).toBe(true);
      if (step === 1) {
        expect(Math.abs(s.rainIntensity - prevRain)).toBeLessThan(0.2);
      }
      prevRain = s.rainIntensity;
    }

    // Immediate jump to HEAVY_RAIN wets surfaces, then switching to CLEAR gradually dries
    transitions.setTargetMode('HEAVY_RAIN', 6, true);
    let wetState = transitions.update(0.1, {
      ...DEFAULT_WEATHER_PREFERENCES,
      autoWeather: false,
      manualWeatherMode: 'HEAVY_RAIN',
    });
    expect(wetState.surfaceWetness).toBeGreaterThan(0.9);

    wetState = transitions.update(0.2, {
      ...DEFAULT_WEATHER_PREFERENCES,
      autoWeather: false,
      manualWeatherMode: 'CLEAR',
      transitionDurationS: 10,
    });
    // Still damp right after switch (gradual drying hysteresis)
    expect(wetState.surfaceWetness).toBeGreaterThan(0.6);
  });

  it('simulates continuous 24h day-night cycle, sunrise/sunset warmth, and readable night lighting', () => {
    const mgr = new TimeOfDayManager(12);
    mgr.setCycleEnabled(true);
    mgr.setSpeedMultiplier(10);
    mgr.update(18);
    expect(mgr.getHour24()).toBeGreaterThan(12);

    expect(TIME_OF_DAY_PRESETS.length).toBeGreaterThanOrEqual(7);
    const midday = evaluateDayNightAtmosphere(12.0);
    const sunrise = evaluateDayNightAtmosphere(7.0);
    const sunset = evaluateDayNightAtmosphere(18.0);
    const midnight = evaluateDayNightAtmosphere(0.0);

    expect(midday.daylightFactor).toBeGreaterThan(0.9);
    expect(midday.starVisibility).toBe(0);
    expect(sunrise.twilightFactor).toBeGreaterThan(0.15);
    expect(sunset.sunElevationDeg).toBeLessThan(20);

    // Night keeps sky star/moon active and ambient floor non-zero (never pitch black)
    expect(midnight.nightFactor).toBeGreaterThan(0.75);
    expect(midnight.starVisibility).toBeGreaterThan(0.5);
    expect(midnight.moonVisibility).toBeGreaterThan(0.5);
    expect(midnight.hemiIntensity).toBeGreaterThan(0.35);
    expect(midnight.exposure).toBeGreaterThanOrEqual(0.7);
  });

  it('drives GPU rain/snow particles with cab exclusion, lightning accessibility, and clean disposal', () => {
    const rain = new RainSystem(1500);
    const snow = new SnowSystem(1200);
    rain.setParticleBudget(1100);
    snow.setParticleBudget(900);

    const camPos = new THREE.Vector3(0, 78, 18);
    const truckMat = new THREE.Matrix4().makeTranslation(0, 77.2, 18);

    rain.update({
      timeS: 2.5,
      intensity: 0.85,
      windStrength: 0.6,
      windDirX: 0.8,
      windDirZ: 0.6,
      cameraPos: camPos,
      truckMatrixWorld: truckMat,
      lightColorHex: 0xffffff,
      daylightFactor: 0.7,
      lightningFlash: 0.2,
    });
    expect(rain.mesh.visible).toBe(true);
    expect(rain.mesh.geometry.instanceCount).toBe(1100);

    snow.update({
      timeS: 2.5,
      intensity: 0.75,
      windStrength: 0.5,
      windDirX: 0.7,
      windDirZ: 0.7,
      cameraPos: camPos,
      truckMatrixWorld: truckMat,
      daylightFactor: 0.8,
    });
    expect(snow.mesh.visible).toBe(true);
    expect(snow.mesh.geometry.instanceCount).toBe(900);

    // Respect lightning accessibility toggle
    const lightning = new LightningSystem();
    const disabledStep = lightning.update(10, true, false);
    expect(disabledStep.thunderTriggered).toBe(false);
    expect(disabledStep.flashIntensity).toBe(0);

    const wm = new WeatherManager(QUALITY_PROFILES.MEDIUM);
    const scene = new THREE.Scene();
    wm.attachToScene(scene);
    expect(scene.children.length).toBe(2);
    wm.dispose();
    rain.dispose();
    snow.dispose();
  });

  it('operates 4-mode wipers, windshield rain clearing, and 3-stage truck headlights', () => {
    const wipers = new WiperAnimator();
    const left = new THREE.Object3D();
    const right = new THREE.Object3D();
    wipers.bind(left, right);

    expect(wipers.cycleMode()).toBe('intermittent');
    expect(wipers.cycleMode()).toBe('slow');
    expect(wipers.cycleMode()).toBe('fast');
    expect(wipers.cycleMode()).toBe('off');

    const windshieldRain = new WindshieldRainSystem();
    for (let i = 0; i < 20; i++) {
      windshieldRain.update({
        dt: 0.1,
        cockpitActive: true,
        rainIntensity: 1.0,
        wiperNorm01: 0,
        wiperMoving: false,
        lightTintHex: 0xdce8f5,
      });
    }
    expect(windshieldRain.mesh.visible).toBe(true);
    const beforeWipe = windshieldRain.getSurfaceDropletLoad();
    expect(beforeWipe).toBeGreaterThan(0.5);

    for (let i = 0; i < 4; i++) {
      windshieldRain.update({
        dt: 0.1,
        cockpitActive: true,
        rainIntensity: 1.0,
        wiperNorm01: 0.25 * (i + 1),
        wiperMoving: true,
        lightTintHex: 0xdce8f5,
      });
    }
    expect(windshieldRain.getWipedCleanFactor()).toBeGreaterThan(0.5);
    expect(windshieldRain.getSurfaceDropletLoad()).toBeLessThan(beforeWipe);
    windshieldRain.dispose();

    const lighting = new TruckLighting();
    expect(lighting.getHeadlightMode()).toBe('low');
    expect(lighting.cycleHeadlightMode()).toBe('high');
    expect(lighting.cycleHeadlightMode()).toBe('off');
    expect(lighting.cycleHeadlightMode()).toBe('low');
    lighting.dispose();
  });
});
