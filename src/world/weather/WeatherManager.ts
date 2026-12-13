import * as THREE from 'three';
import type { EventBus } from '@core/EventBus';
import type { LightingManager } from '@rendering/LightingManager';
import type { Renderer } from '@rendering/Renderer';
import type { SceneManager } from '@rendering/SceneManager';
import type { QualityProfile } from '@/types/graphics';
import type { TruckController } from '@vehicles/TruckController';
import { TimeOfDayManager } from '@world/time/TimeOfDayManager';
import type { TimeAtmosphereState, TimeOfDayPresetId } from '@world/time/TimeOfDayTypes';
import {
  DEFAULT_WEATHER_PREFERENCES,
  WEATHER_MODE_PROFILES,
  WEATHER_QUALITY_BUDGETS,
} from './WeatherConfig';
import { LightningSystem } from './LightningSystem';
import { RainSystem } from './RainSystem';
import { SnowSystem } from './SnowSystem';
import { WeatherTransitions } from './WeatherTransitions';
import type {
  WeatherAudioEvents,
  WeatherMode,
  WeatherPreferences,
  WeatherRuntimeState,
  WeatherTelemetrySnapshot,
} from './WeatherTypes';
import { WetSurfaceManager, type WetSurfaceTargets } from './WetSurfaceManager';
import { WindSystem } from './WindSystem';

export class WeatherManager {
  public readonly timeManager: TimeOfDayManager;
  public readonly transitions = new WeatherTransitions();
  public readonly wind = new WindSystem();
  public readonly lightning = new LightningSystem();
  public readonly rain = new RainSystem(3000);
  public readonly snow = new SnowSystem(2400);
  public readonly wetSurfaces = new WetSurfaceManager();

  private prefs: WeatherPreferences;
  private qualityProfile: QualityProfile;
  private lastAtmosphere: TimeAtmosphereState;
  private lastAudioEmitMs = 0;

  private readonly sunDirScratch = new THREE.Vector3(0.62, 0.46, 0.64).normalize();
  private readonly moonDirScratch = new THREE.Vector3(-0.6, 0.5, 0.5).normalize();

  private runtimeState: WeatherRuntimeState;

  constructor(profile: QualityProfile, initialPrefs: Partial<WeatherPreferences> = {}) {
    this.qualityProfile = profile;
    this.prefs = { ...DEFAULT_WEATHER_PREFERENCES, ...initialPrefs };
    this.timeManager = new TimeOfDayManager(this.prefs.timeOfDayHours);
    this.timeManager.setCycleEnabled(this.prefs.cycleTimeOfDay);
    this.timeManager.setSpeedMultiplier(this.prefs.timeSpeedMultiplier);
    if (!this.prefs.autoWeather) {
      this.transitions.setTargetMode(this.prefs.manualWeatherMode, 0.25, true);
    }
    this.lastAtmosphere = this.timeManager.evaluate();

    const p =
      WEATHER_MODE_PROFILES[this.prefs.autoWeather ? 'CLEAR' : this.prefs.manualWeatherMode];
    this.runtimeState = {
      currentMode: p.id,
      targetMode: p.id,
      transitionProgress: 1,
      cloudCoverage: p.cloudCoverage,
      cloudDarkness: p.cloudDarkness,
      fogDensity: p.fogDensityMultiplier,
      rainIntensity: p.rainIntensity,
      snowIntensity: p.snowIntensity,
      windStrength: p.windStrength,
      windAngleRad: 0.65,
      windVector: [1, 0],
      surfaceWetness: p.targetWetness,
      surfaceSnow: p.targetSnowAccumulation,
      sunAttenuation: p.sunAttenuation,
      ambientAttenuation: p.ambientAttenuation,
      exposureScale: p.exposureScale,
      lightningFlash: 0,
      temperatureC: this.lastAtmosphere.ambientTemperatureC + p.temperatureOffsetC,
    };
  }

  public attachToScene(scene: THREE.Scene): void {
    scene.add(this.rain.mesh);
    scene.add(this.snow.mesh);
    this.applyQuality(this.qualityProfile);
  }

  public applyQuality(profile: QualityProfile): void {
    this.qualityProfile = profile;
    const budget = WEATHER_QUALITY_BUDGETS[profile.preset];
    this.rain.setParticleBudget(budget.rainParticleCount);
    this.snow.setParticleBudget(budget.snowParticleCount);
  }

  public applyPreferences(patch: Partial<WeatherPreferences>, immediate = false): void {
    const prevManualMode = this.prefs.manualWeatherMode;
    this.prefs = { ...this.prefs, ...patch };

    if (patch.cycleTimeOfDay !== undefined) {
      this.timeManager.setCycleEnabled(this.prefs.cycleTimeOfDay);
    }
    if (patch.timeSpeedMultiplier !== undefined) {
      this.timeManager.setSpeedMultiplier(this.prefs.timeSpeedMultiplier);
    }
    if (patch.timeOfDayHours !== undefined) {
      this.timeManager.setHour24(this.prefs.timeOfDayHours);
    }

    if (
      patch.manualWeatherMode !== undefined &&
      (!this.prefs.autoWeather || patch.manualWeatherMode !== prevManualMode)
    ) {
      this.transitions.setTargetMode(
        this.prefs.manualWeatherMode,
        this.prefs.transitionDurationS,
        immediate,
      );
    }
  }

  public setTimePreset(presetId: TimeOfDayPresetId): number {
    const h = this.timeManager.setPreset(presetId);
    this.prefs.timeOfDayHours = h;
    return h;
  }

  public setWeatherModeImmediate(mode: WeatherMode): void {
    this.prefs.autoWeather = false;
    this.prefs.manualWeatherMode = mode;
    this.transitions.setTargetMode(mode, this.prefs.transitionDurationS, true);
  }

  public update(params: {
    dt: number;
    cameraPos: THREE.Vector3;
    altitudeM: number;
    renderer: Renderer | null;
    sceneManager: SceneManager | null;
    lightingManager: LightingManager | null;
    surfaceTargets: WetSurfaceTargets;
    activeTruck: TruckController | null;
    eventBus: EventBus;
  }): void {
    const dt = Math.max(0, Math.min(params.dt, 0.1));
    const budget = WEATHER_QUALITY_BUDGETS[this.qualityProfile.preset];

    const atmo = this.timeManager.update(dt);
    this.lastAtmosphere = atmo;
    this.prefs.timeOfDayHours = atmo.hour24;

    const scalars = this.transitions.update(dt, this.prefs);
    const windSample = this.wind.update(dt, scalars.windStrength);
    const lightningRes = this.lightning.update(
      dt,
      scalars.lightningActive,
      this.prefs.lightningEnabled,
    );

    this.sunDirScratch.set(...atmo.sunDirection).normalize();
    this.moonDirScratch.set(...atmo.moonDirection).normalize();

    const flashBoost = lightningRes.flashIntensity;
    if (params.lightingManager) {
      params.lightingManager.applyAtmosphereLighting({
        sunDirection: this.sunDirScratch,
        moonDirection: this.moonDirScratch,
        sunColorHex: atmo.sunColorHex,
        sunIntensity: atmo.sunIntensity * scalars.sunAttenuation,
        moonIntensity: atmo.moonIntensity * scalars.ambientAttenuation,
        hemiSkyHex: atmo.hemiSkyHex,
        hemiGroundHex: atmo.hemiGroundHex,
        hemiIntensity: atmo.hemiIntensity * scalars.ambientAttenuation,
        ambientHex: atmo.ambientHex,
        ambientIntensity: atmo.ambientIntensity * scalars.ambientAttenuation,
        envScale: atmo.envIntensity * (1 - scalars.cloudDarkness * 0.35),
        lightningFlash: flashBoost,
      });
    }

    if (params.renderer) {
      params.renderer.webgl.toneMappingExposure =
        atmo.exposure * scalars.exposureScale + flashBoost * 0.14;
    }

    if (params.sceneManager) {
      params.sceneManager.setAtmosphereState(this.sunDirScratch, scalars.fogDensityMultiplier, {
        moonDirection: this.moonDirScratch,
        zenithHex: atmo.zenithColorHex,
        horizonHex: atmo.horizonColorHex,
        fogHex: atmo.fogColorHex,
        cloudTintHex: atmo.cloudTintHex,
        sunHex: atmo.sunColorHex,
        cloudTime: windSample.timeS * (0.4 + windSample.strength * 0.9),
        cloudCoverage: scalars.cloudCoverage,
        cloudDarkness: scalars.cloudDarkness,
        starVisibility: atmo.starVisibility,
        moonVisibility: atmo.moonVisibility,
        daylightFactor: atmo.daylightFactor,
        lightningFlash: flashBoost,
      });
    }

    const truckMatrix = params.activeTruck ? params.activeTruck.rootGroup.matrixWorld : null;
    this.rain.update({
      timeS: windSample.timeS,
      intensity: scalars.rainIntensity,
      windStrength: windSample.strength,
      windDirX: windSample.dirX,
      windDirZ: windSample.dirZ,
      cameraPos: params.cameraPos,
      truckMatrixWorld: truckMatrix,
      lightColorHex: atmo.sunColorHex,
      daylightFactor: atmo.daylightFactor,
      lightningFlash: flashBoost,
    });

    this.snow.update({
      timeS: windSample.timeS,
      intensity: scalars.snowIntensity,
      windStrength: windSample.strength,
      windDirX: windSample.dirX,
      windDirZ: windSample.dirZ,
      cameraPos: params.cameraPos,
      truckMatrixWorld: truckMatrix,
      daylightFactor: Math.max(0.25, atmo.daylightFactor),
    });

    this.wetSurfaces.apply(params.surfaceTargets, params.activeTruck?.visuals ?? null, budget, {
      wetness: scalars.surfaceWetness,
      snow: scalars.surfaceSnow,
      windStrength: windSample.strength,
      windTimeS: windSample.timeS,
      hazeHex: atmo.fogColorHex,
      sunDirection: this.sunDirScratch,
      sunColorHex: atmo.sunColorHex,
      daylightFactor: atmo.daylightFactor,
      nightFactor: atmo.nightFactor,
      cameraPos: params.cameraPos,
    });

    if (params.activeTruck) {
      params.activeTruck.truckPhysics.setWeatherGripConditions(
        scalars.surfaceWetness,
        scalars.surfaceSnow,
      );
      params.activeTruck.visuals.cockpit.setWeatherState({
        rainIntensity: scalars.rainIntensity,
        moisture: Math.max(scalars.rainIntensity, scalars.surfaceWetness * 0.45),
        lightTintHex: atmo.daylightFactor > 0.3 ? atmo.sunColorHex : atmo.hemiSkyHex,
        windshieldEnabled: this.prefs.windshieldEffectsEnabled,
        nightFactor: atmo.nightFactor,
      });
    }

    // Virtual Himalayan temperature drops naturally with altitude (-6.5 C per 1000 m)
    const lapseOffset = -(Math.max(0, params.altitudeM - 76) / 1000) * 6.5;
    const tempC = Number(
      (atmo.ambientTemperatureC + scalars.temperatureOffsetC + lapseOffset).toFixed(1),
    );

    this.runtimeState = {
      currentMode: scalars.currentMode,
      targetMode: scalars.targetMode,
      transitionProgress: scalars.transitionProgress,
      cloudCoverage: scalars.cloudCoverage,
      cloudDarkness: scalars.cloudDarkness,
      fogDensity: scalars.fogDensityMultiplier,
      rainIntensity: scalars.rainIntensity,
      snowIntensity: scalars.snowIntensity,
      windStrength: windSample.strength,
      windAngleRad: windSample.angleRad,
      windVector: [windSample.dirX, windSample.dirZ],
      surfaceWetness: scalars.surfaceWetness,
      surfaceSnow: scalars.surfaceSnow,
      sunAttenuation: scalars.sunAttenuation,
      ambientAttenuation: scalars.ambientAttenuation,
      exposureScale: scalars.exposureScale,
      lightningFlash: flashBoost,
      temperatureC: tempC,
    };

    const now = performance.now();
    if (lightningRes.thunderTriggered || now - this.lastAudioEmitMs > 180) {
      this.lastAudioEmitMs = now;
      const wiperMoving = params.activeTruck?.visuals.cockpit.wipers.isMoving() ?? false;
      const audioPayload: WeatherAudioEvents = {
        rainIntensity: scalars.rainIntensity,
        snowIntensity: scalars.snowIntensity,
        windIntensity: windSample.strength,
        wetRoadIntensity: scalars.surfaceWetness,
        thunderTriggered: lightningRes.thunderTriggered,
        wiperActive: wiperMoving,
        transitioning: scalars.transitionProgress < 0.99,
      };
      params.eventBus.emit('weather:audio', audioPayload);
      if (lightningRes.thunderTriggered) {
        params.eventBus.emit('weather:thunder', { intensity: flashBoost });
      }
    }
  }

  public getTelemetrySnapshot(): WeatherTelemetrySnapshot {
    const prof = WEATHER_MODE_PROFILES[this.runtimeState.targetMode];
    return {
      mode: this.runtimeState.targetMode,
      modeLabel: prof.shortLabel,
      targetMode: this.runtimeState.targetMode,
      autoWeather: this.prefs.autoWeather,
      transitionProgress: Number(this.runtimeState.transitionProgress.toFixed(2)),
      rainIntensity: Number(this.runtimeState.rainIntensity.toFixed(2)),
      snowIntensity: Number(this.runtimeState.snowIntensity.toFixed(2)),
      fogDensity: Number(this.runtimeState.fogDensity.toFixed(2)),
      windSpeedKmh: Math.round(this.runtimeState.windStrength * 46),
      surfaceWetness: Number(this.runtimeState.surfaceWetness.toFixed(2)),
      surfaceSnow: Number(this.runtimeState.surfaceSnow.toFixed(2)),
      lightningFlash: Number(this.runtimeState.lightningFlash.toFixed(2)),
      temperatureC: this.runtimeState.temperatureC,
      formattedTime: this.lastAtmosphere.formattedTime,
      hour24: Number(this.lastAtmosphere.hour24.toFixed(2)),
      timePhaseLabel: this.lastAtmosphere.phaseLabel,
      daylightFactor: Number(this.lastAtmosphere.daylightFactor.toFixed(2)),
      nightFactor: Number(this.lastAtmosphere.nightFactor.toFixed(2)),
    };
  }

  public getRuntimeState(): WeatherRuntimeState {
    return this.runtimeState;
  }

  public getPreferences(): WeatherPreferences {
    return { ...this.prefs };
  }

  public dispose(): void {
    this.rain.dispose();
    this.snow.dispose();
  }
}
