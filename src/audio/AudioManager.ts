import type { AudioSettings, HornStyle } from '@/types/engine';
import type { CollisionEventPayload } from '@/types/physics';
import type { WeatherAudioEvents } from '@world/weather/WeatherTypes';
import { AudioAssetLoader } from './AudioAssetLoader';
import { AudioMixer } from './AudioMixer';
import { AudioPool } from './AudioPool';
import { normalizeAudioSettings } from './AudioSettings';
import type {
  AudioDiagnostics,
  AudioFrameContext,
  CrazyGamesAudioBridge,
  ITrafficAudioEmitter,
  TrafficAudioVehicleKind,
} from './AudioTypes';
import { BrakeAudio } from './BrakeAudio';
import { CollisionAudio } from './CollisionAudio';
import { EngineAudio } from './EngineAudio';
import { EnvironmentAudio } from './EnvironmentAudio';
import { HornAudio } from './HornAudio';
import { InteriorAudio } from './InteriorAudio';
import { MusicManager } from './MusicManager';
import { SpatialAudio } from './SpatialAudio';
import { SuspensionAudio } from './SuspensionAudio';
import { TransmissionAudio } from './TransmissionAudio';
import { TyreAudio } from './TyreAudio';
import { UIAudio, type UiSoundType } from './UIAudio';
import { WeatherAudio } from './WeatherAudio';

/**
 * Unified Phase 10 Audio Orchestrator coordinating Howler + shared Web Audio master bus,
 * lazy asset loading, engine RPM crossfading, vehicle mechanics, cockpit filtering,
 * mountain ambience, weather audio, UI feedback, menu music, and future AI traffic emitters.
 */
export class AudioManager implements CrazyGamesAudioBridge {
  public readonly mixer = new AudioMixer();
  public readonly loader = new AudioAssetLoader();
  public readonly pool = new AudioPool();
  public readonly engine: EngineAudio;
  public readonly transmission: TransmissionAudio;
  public readonly brakes: BrakeAudio;
  public readonly horn: HornAudio;
  public readonly tyres: TyreAudio;
  public readonly suspension: SuspensionAudio;
  public readonly collision: CollisionAudio;
  public readonly interior: InteriorAudio;
  public readonly environment: EnvironmentAudio;
  public readonly weather: WeatherAudio;
  public readonly spatial: SpatialAudio;
  public readonly music: MusicManager;
  public readonly ui: UIAudio;

  private gameplayLoaded = false;
  private lastCpuMs = 0;
  private lastCameraMode = 'chase';
  private lastSpeedKmh = 0;

  constructor() {
    this.loader.registerManifest();
    this.engine = new EngineAudio(this.loader, this.mixer);
    this.transmission = new TransmissionAudio(this.loader, this.mixer, this.pool);
    this.brakes = new BrakeAudio(this.loader, this.mixer, this.pool);
    this.horn = new HornAudio(this.loader, this.mixer);
    this.tyres = new TyreAudio(this.loader, this.mixer);
    this.suspension = new SuspensionAudio(this.loader, this.mixer, this.pool);
    this.collision = new CollisionAudio(this.loader, this.mixer, this.pool);
    this.interior = new InteriorAudio(this.loader, this.mixer, this.pool);
    this.environment = new EnvironmentAudio(this.loader, this.mixer);
    this.weather = new WeatherAudio(this.loader, this.mixer, this.pool);
    this.spatial = new SpatialAudio(this.mixer);
    this.music = new MusicManager(this.loader, this.mixer);
    this.ui = new UIAudio(this.loader, this.mixer, this.pool);
  }

  public unlock(): void {
    this.mixer.unlock();
    this.music.syncSettings();
  }

  public preloadMenuAssets(): void {
    this.loader.preloadGroup('menu');
  }

  public preloadGameplayAssets(): void {
    if (this.gameplayLoaded) return;
    this.gameplayLoaded = true;
    this.loader.preloadGroup('vehicle');
    this.loader.preloadGroup('environment');
    this.loader.preloadGroup('weather');
  }

  public applySettings(next: AudioSettings): void {
    const normalized = normalizeAudioSettings(next);
    this.mixer.applySettings(normalized);
    this.horn.setStyle(normalized.hornStyle);
    this.music.syncSettings();
  }

  public setHornStyle(style: HornStyle): void {
    this.horn.setStyle(style);
  }

  public startMenuMusic(): void {
    this.preloadMenuAssets();
    this.music.startMenuMusic();
  }

  public fadeOutMenuMusic(): void {
    this.music.fadeOutForGameplay(850);
  }

  public playUi(type: UiSoundType): void {
    this.ui.play(type);
  }

  public playHorn(): void {
    this.preloadGameplayAssets();
    this.horn.triggerShortBurst(340);
  }

  public handleCollision(event: CollisionEventPayload): void {
    this.collision.handleCollision(event, this.lastSpeedKmh, this.lastCameraMode === 'cockpit');
  }

  public handleWeatherAudio(events: WeatherAudioEvents): void {
    this.weather.handleWeatherEvents(events, this.lastCameraMode === 'cockpit');
  }

  public triggerThunder(intensity = 0.85): void {
    this.weather.triggerThunder(intensity, this.lastCameraMode === 'cockpit');
  }

  public resetVehicleAudio(engineRunning: boolean, handbrake: boolean, gearLabel: string): void {
    this.pool.resetCooldowns();
    this.engine.reset(engineRunning);
    this.transmission.reset(gearLabel);
    this.brakes.reset(handbrake);
    this.suspension.reset();
    this.interior.reset(engineRunning);
    this.horn.stop();
  }

  public update(ctx: AudioFrameContext): void {
    const t0 = performance.now();
    this.lastCameraMode = ctx.cameraMode;
    this.lastSpeedKmh = ctx.vehicleSpeedKmh;

    const isCockpit = ctx.cameraMode === 'cockpit';
    this.mixer.updateCockpitAcousticFilter(ctx.dt, isCockpit);
    this.spatial.updateListener(ctx.cameraPosition, ctx.cameraForward, ctx.cameraUp);

    this.engine.update(ctx.dt, ctx.vehicle, isCockpit, ctx.paused);
    this.transmission.update(ctx.dt, ctx.vehicle, isCockpit, ctx.paused);
    this.brakes.update(ctx.dt, ctx.vehicle, isCockpit, ctx.paused);
    this.horn.update(ctx.hornHeld, isCockpit, ctx.paused);
    this.tyres.update(ctx.dt, ctx.vehicle, ctx.weather, isCockpit, ctx.paused);
    this.suspension.update(ctx.vehicle, isCockpit, ctx.paused);
    this.interior.update(
      ctx.dt,
      ctx.vehicle,
      ctx.turnSignal,
      ctx.hazardLightsOn,
      ctx.wiperMode,
      isCockpit,
      ctx.paused,
    );
    this.environment.update({
      dt: ctx.dt,
      paused: ctx.paused,
      isCockpitCamera: isCockpit,
      altitudeM: ctx.altitudeM,
      vehicleSpeedKmh: ctx.vehicleSpeedKmh,
      forestDensity01: ctx.forestDensity01,
      nearVillage01: ctx.nearVillage01,
      weather: ctx.weather,
    });
    this.weather.update(ctx.dt, ctx.weather, isCockpit, ctx.paused);

    this.lastCpuMs = performance.now() - t0;
  }

  public acquireTrafficEmitter(
    id: string,
    kind: TrafficAudioVehicleKind,
  ): ITrafficAudioEmitter | null {
    return this.spatial.acquireTrafficEmitter(id, kind);
  }

  public pauseAll(): void {
    this.pauseGameplayAudio();
  }

  // CrazyGames SDK compatible lifecycle methods
  public muteAll(): void {
    this.mixer.muteAll();
  }

  public unmuteAll(): void {
    this.mixer.unmuteAll();
  }

  public pauseGameplayAudio(): void {
    this.mixer.pauseGameplayAudio();
    this.engine.syncPaused();
    this.transmission.syncPaused();
    this.tyres.syncPaused();
    this.environment.syncPaused();
    this.weather.syncPaused();
    this.horn.stop();
  }

  public resumeGameplayAudio(): void {
    this.mixer.resumeGameplayAudio();
  }

  public setMasterVolume(value: number): void {
    this.mixer.setMasterVolume(value);
  }

  public getDiagnostics(): AudioDiagnostics {
    const stats = this.loader.getStats();
    const filter = this.mixer.getInteriorFilterInfo();
    const settings = this.mixer.getSettings();
    return {
      unlocked: this.mixer.isUnlocked(),
      loadedAssets: stats.loaded,
      failedAssets: stats.failed,
      activeVoices: this.pool.getActiveOneShotCount() + this.spatial.getActiveTrafficVoiceCount(),
      cpuMs: Number(this.lastCpuMs.toFixed(3)),
      interiorFilterActive: filter.active,
      lowpassHz: filter.lowpassHz,
      externalMuted: this.mixer.isExternallyMuted(),
      hornStyle: settings.hornStyle,
      settings,
    };
  }

  public dispose(): void {
    this.engine.dispose();
    this.transmission.dispose();
    this.tyres.dispose();
    this.horn.dispose();
    this.environment.dispose();
    this.weather.dispose();
    this.spatial.dispose();
    this.music.dispose();
    this.mixer.dispose();
    this.loader.dispose();
  }
}

let sharedAudioManager: AudioManager | null = null;

/**
 * Shared singleton accessor so Main Menu music, Settings sliders, Pause UI SFX,
 * and GameEngine reuse a single Howler/WebAudio pipeline without competing AudioContexts.
 */
export function getSharedAudioManager(): AudioManager {
  if (!sharedAudioManager) {
    sharedAudioManager = new AudioManager();
  }
  return sharedAudioManager;
}
