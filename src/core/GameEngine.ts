import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { type AudioManager, getSharedAudioManager } from '@audio/AudioManager';
import { InputManager } from '@controls/InputManager';
import {
  MissionManager,
  type ActiveMissionSnapshot,
  type MissionCompletionSummary,
} from '@gameplay/missions';
import {
  PAINT_LIVERIES,
  getContractById,
  type TruckUpgrades,
} from '@gameplay/story/StoryData';
import { StoryEventManager, type DialogueEntry } from '@gameplay/story/StoryEventManager';
import { TrafficManager } from '@gameplay/traffic/TrafficManager';
import type { TrafficSettings } from '@gameplay/traffic/TrafficTypes';
import { LODManager } from '@optimization/LODManager';
import { PerformanceManager } from '@optimization/PerformanceManager';
import { QualityManager } from '@optimization/QualityManager';
import { packCollisionGroups } from '@physics/CollisionManager';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { PhysicsTestTrack, type PhysicsTestSectionId } from '@physics/vehicle/PhysicsTestTrack';
import {
  DEFAULT_DRIVING_OPTIONS,
  type CargoPresetId,
  type TruckDrivingOptions,
  type TruckSurface,
} from '@physics/vehicle/VehiclePhysicsConfig';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import {
  CameraManager,
  type CameraSettings,
  DEFAULT_CAMERA_SETTINGS,
} from '@rendering/CameraManager';
import { LightingManager } from '@rendering/LightingManager';
import { PostProcessing } from '@rendering/PostProcessing';
import { Renderer } from '@rendering/Renderer';
import { SceneManager } from '@rendering/SceneManager';
import {
  runWebGpuVsWebGl2Benchmark,
  type WebGpuBenchmarkResult,
} from '@rendering/WebGpuBenchmark';
import type {
  AudioSettings,
  CameraMode,
  EngineError,
  EngineTelemetry,
  InitStage,
  LoadingProgress,
} from '@/types/engine';
import type { GraphicsTier, QualityPreset } from '@/types/graphics';
import type { KeyBindings, TouchControlKey } from '@/types/input';
import { CollisionGroup } from '@/types/physics';
import { DEFAULT_MIRROR_SETTINGS, type MirrorSettings } from '@vehicles/interior/MirrorSystem';
import { INDIAN_CARGO_TRUCK_SPEC, type TurnSignalState } from '@vehicles/TruckConfig';
import { VehicleManager } from '@vehicles/VehicleManager';
import { RoadManager } from '@world/roads/RoadManager';
import type { RoadDebugFlags } from '@world/roads/RoadTypes';
import { TerrainManager } from '@world/terrain/TerrainManager';
import type { SurfaceType } from '@world/terrain/TerrainTypes';
import { HimalayanStructuresManager } from '@world/buildings/HimalayanStructuresManager';
import { RouteFoliageManager } from '@world/vegetation/RouteFoliageManager';
import { VisualTestZoneManager } from '@world/vegetation/VisualTestZoneManager';
import { DestinationLandmarks } from '@world/yard/DestinationLandmarks';
import { SharmaTransportYard } from '@world/yard/SharmaTransportYard';
import type { TimeOfDayPresetId } from '@world/time/TimeOfDayTypes';
import { WeatherManager } from '@world/weather/WeatherManager';
import type { WeatherMode, WeatherPreferences } from '@world/weather/WeatherTypes';
import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import type { HeadlightMode } from '@vehicles/TruckLighting';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { ResourceManager } from './ResourceManager';
import { TimeManager } from './TimeManager';

function mapTerrainSurfaceToTruckSurface(surface: SurfaceType): TruckSurface {
  switch (surface) {
    case 'grass':
    case 'dry_grass':
      return 'grass';
    case 'soil':
      return 'dirt';
    case 'dirt':
    case 'corridor':
      return 'gravel';
    case 'rock':
    case 'snow':
      return 'rock';
  }
}

export type InspectorTeleportPreset =
  'baseCamp' | 'testZone' | 'hairpin' | 'midRoute' | 'corridor' | 'summit' | 'aerial';

export interface RouteMinimapData {
  points: Array<{ x: number; z: number }>;
  start: { x: number; z: number };
  summit: { x: number; z: number };
  totalLengthM: number;
}

export interface GameEngineInitOptions {
  canvas: HTMLCanvasElement;
  initialQualityPreset: QualityPreset;
  initialGraphicsTier?: GraphicsTier;
  autoQuality: boolean;
  manualQualityOverride: boolean;
  audioSettings: AudioSettings;
  keyBindings: KeyBindings;
  showPhysicsDebug: boolean;
  drivingOptions?: TruckDrivingOptions;
  cargoPreset?: CargoPresetId;
  cameraSettings?: CameraSettings;
  mirrorSettings?: MirrorSettings;
  touchSensitivity?: number;
  weatherPreferences?: Partial<WeatherPreferences>;
  trafficSettings?: Partial<TrafficSettings>;
  initialContractId?: string;
  startWithIntro?: boolean;
  initialChapter?: number;
  initialUpgrades?: TruckUpgrades;
  initialFuelPct?: number;
  initialConditionPct?: number;
  showPerfPanel?: boolean;
  onProgress?: (progress: LoadingProgress) => void;
  onReady?: () => void;
  onTelemetry?: (telemetry: EngineTelemetry) => void;
  onMissionUpdate?: (mission: ActiveMissionSnapshot) => void;
  onMissionCompleted?: (summary: MissionCompletionSummary) => void;
  onStoryDialogue?: (dialogue: DialogueEntry | null) => void;
  onMissionNotification?: (notice: {
    title: string;
    body: string;
    tone?: 'info' | 'success' | 'warning';
  }) => void;
  onYardGarageRequested?: () => void;
  onPerfPanelToggle?: (enabled: boolean) => void;
  onPausedChange?: (paused: boolean, reason: 'user' | 'visibility' | 'context_lost') => void;
  onError?: (error: EngineError) => void;
  onContextLossChange?: (lost: boolean) => void;
  onQualityAutoChanged?: (preset: QualityPreset) => void;
  onPhysicsDebugToggle?: (enabled: boolean) => void;
}

export class GameEngine {
  public readonly eventBus = new EventBus();
  public readonly resourceManager: ResourceManager;
  public readonly audioManager: AudioManager = getSharedAudioManager();

  private readonly options: GameEngineInitOptions;
  private readonly qualityManager: QualityManager;
  private readonly performanceManager: PerformanceManager;
  private readonly lodManager = new LODManager();
  private readonly inputManager: InputManager;
  private readonly physicsWorld: PhysicsWorld;
  private readonly terrainManager = new TerrainManager();
  private readonly roadManager = new RoadManager(
    undefined,
    this.terrainManager.heightmap.getRoadPath() ?? undefined,
  );
  private readonly structures = new HimalayanStructuresManager();
  private readonly visualTestZone = new VisualTestZoneManager();
  private readonly routeFoliage = new RouteFoliageManager();
  private readonly transportYard = new SharmaTransportYard();
  private readonly destinationLandmarks = new DestinationLandmarks();
  private readonly missionManager: MissionManager;
  private readonly storyEventManager: StoryEventManager;
  private readonly weatherManager: WeatherManager;
  private readonly vehicleManager = new VehicleManager();
  private trafficManager: TrafficManager | null = null;
  private initialTrafficSettings: Partial<TrafficSettings> | undefined;
  private readonly physicsTestTrack = new PhysicsTestTrack();
  private drivingOptions: TruckDrivingOptions;
  private cameraSettings: CameraSettings;
  private mirrorSettings: MirrorSettings;
  private hdriActive = false;
  private webgpuBenchmark: WebGpuBenchmarkResult | null = null;

  private renderer: Renderer | null = null;
  private lightingManager: LightingManager | null = null;
  private sceneManager: SceneManager | null = null;
  private cameraManager: CameraManager | null = null;
  private postProcessing: PostProcessing | null = null;
  private gameLoop: GameLoop | null = null;

  private readonly targetPosScratch = new THREE.Vector3();
  private readonly targetQuatScratch = new THREE.Quaternion();
  private readonly streamFocusScratch = new THREE.Vector3();
  private readonly headingScratch = new THREE.Vector3();
  private readonly camFwdScratch = new THREE.Vector3();
  private readonly camUpScratch = new THREE.Vector3();
  private readonly cameraRayScratch = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  private readonly cameraRayGroups = packCollisionGroups(
    CollisionGroup.VEHICLE,
    CollisionGroup.GROUND | CollisionGroup.STATIC_PROP,
  );
  private readonly telemetrySnapshot: EngineTelemetry;

  private disposed = false;
  private ready = false;
  private paused = false;
  private contextLost = false;
  private perfDebugEnabled = false;
  private introActive = false;
  private introAngleRad = 0;
  private lastOdometerPos = new THREE.Vector3();
  private hasOdometerPos = false;
  private pendingDrivenKm = 0;
  private unsubscribers: Array<() => void> = [];
  private lastUpdateDt = 1 / 60;
  private hornUntilMs = 0;

  private readonly castObstacleRay = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
  ): number | null => {
    const status = this.physicsWorld.getStatus();
    if (status !== 'ready' && status !== 'paused') return null;
    const rawWorld = this.physicsWorld.getRawWorld();
    this.cameraRayScratch.origin.x = origin.x;
    this.cameraRayScratch.origin.y = origin.y;
    this.cameraRayScratch.origin.z = origin.z;
    this.cameraRayScratch.dir.x = dir.x;
    this.cameraRayScratch.dir.y = dir.y;
    this.cameraRayScratch.dir.z = dir.z;
    const truckBody = this.vehicleManager.getActiveVehicle()?.truckPhysics.getBody();
    const hit = rawWorld.castRay(
      this.cameraRayScratch,
      maxDist,
      true,
      undefined,
      this.cameraRayGroups,
      undefined,
      truckBody,
    );
    return hit ? hit.timeOfImpact : null;
  };
  private lastPhysicsStepMs = 0;
  private lastTerrainUpdateMs = 0;
  private lastRoadUpdateMs = 0;
  private lastVegUpdateMs = 0;
  private lastRenderPassMs = 0;

  constructor(options: GameEngineInitOptions) {
    this.options = options;
    this.resourceManager = new ResourceManager(this.eventBus);
    this.qualityManager = new QualityManager(
      options.initialQualityPreset,
      options.autoQuality,
      options.manualQualityOverride,
    );
    if (options.initialGraphicsTier && options.manualQualityOverride) {
      this.qualityManager.setTier(options.initialGraphicsTier, true);
    }
    this.performanceManager = new PerformanceManager(this.qualityManager);
    this.inputManager = new InputManager(this.eventBus, options.keyBindings);
    this.physicsWorld = new PhysicsWorld(this.eventBus);
    this.drivingOptions = options.drivingOptions ?? { ...DEFAULT_DRIVING_OPTIONS };
    this.cameraSettings = options.cameraSettings
      ? { ...options.cameraSettings }
      : { ...DEFAULT_CAMERA_SETTINGS };
    this.mirrorSettings = options.mirrorSettings
      ? { ...options.mirrorSettings }
      : { ...DEFAULT_MIRROR_SETTINGS };
    if (typeof options.touchSensitivity === 'number') {
      this.inputManager.setTouchSensitivity(options.touchSensitivity);
    }

    this.audioManager.applySettings(options.audioSettings);

    const profile = this.qualityManager.getProfile();
    this.weatherManager = new WeatherManager(profile, options.weatherPreferences);
    this.initialTrafficSettings = options.trafficSettings;
    this.perfDebugEnabled = Boolean(options.showPerfPanel);
    this.missionManager = new MissionManager(
      this.eventBus,
      options.initialContractId ?? 'ch1-first-delivery',
    );
    this.storyEventManager = new StoryEventManager(this.eventBus);
    this.storyEventManager.setChapter(options.initialChapter ?? 1);
    const hwCaps = this.qualityManager.getCapabilities();
    this.telemetrySnapshot = {
      fps: 60,
      avgFps: 60,
      onePercentLowFps: 60,
      frameTimeMs: 16.67,
      speedKmh: 0,
      qualityPreset: profile.preset,
      graphicsTier: this.qualityManager.getTier(),
      autoQuality: options.autoQuality,
      renderScale: profile.renderScale,
      rendererType: 'WebGL 2',
      gpuRendererName: hwCaps.rendererName,
      webgpuSupported: hwCaps.webgpuSupported,
      loadedTextures: 0,
      loadedGeometries: 0,
      physicsStatus: 'uninitialized',
      physicsStepHz: Math.round(1 / TimeManager.FIXED_TIMESTEP),
      cameraMode: this.cameraSettings.defaultMode ?? 'chase',
      handbrake: false,
      drawCalls: 0,
      triangles: 0,
      workerReady: false,
      activeDynamicBodies: 0,
      collisionCount: 0,
      elevationM: this.terrainManager.config.baseCamp.targetElevation,
      slopeDeg: 0,
      surfaceType: 'grass',
      loadedChunks: 0,
      activeColliders: 0,
      pendingTerrainJobs: 0,
      inspectorMode: false,
      inspectorSpeed: 85,
      terrainSeed: this.terrainManager.config.seed,
      vehicleX: 0,
      vehicleY: this.terrainManager.config.baseCamp.targetElevation,
      vehicleZ: 18,
      terrainHeightAtVehicle: this.terrainManager.config.baseCamp.targetElevation,
      routeLengthM: Math.round(this.roadManager.sampler.getRouteLength()),
      roadDistanceM: 24,
      roadElevationM: Math.round(this.roadManager.sampler.getRoadElevationAt(24)),
      roadSlopeDeg: 0,
      roadSegmentIndex: 0,
      hairpinCount: this.roadManager.getHairpins().length,
      activeRoadColliders: 0,
      onRoad: true,
      vegetationInstances: 0,
      vegDrawCalls: 0,
      hdriActive: false,
      postFxMode: 'off',
      physicsMs: 0,
      terrainMs: 0,
      roadMs: 0,
      vegetationMs: 0,
      renderMs: 0,
      trafficActiveCount: 0,
      memoryUsedMb: null,
      inGarageBay: false,
      nearCargoBay: false,
      physicsTestMode: false,
      headingDeg: 0,
      wiperMode: 'off',
      headlightsOn: true,
      headlightMode: 'low',
      turnSignal: 'off',
      hazardLightsOn: false,
      mirrorsActive: false,
      mirrorFpsHz: 0,
      hornActive: false,
      weather: this.weatherManager.getTelemetrySnapshot(),
      vehicle: createEmptyVehicleTelemetry(),
    };
  }

  public async init(): Promise<void> {
    try {
      this.reportProgress('capabilities', 1, 10, 'Checking WebGL 2 & hardware capabilities...');
      const profile = this.qualityManager.getProfile();

      this.reportProgress('renderer', 2, 10, 'Initializing Three.js WebGL 2 renderer...');
      this.renderer = new Renderer(this.options.canvas, profile, this.eventBus);
      this.resourceManager.attachKTX2(this.renderer.webgl);
      this.cameraManager = new CameraManager(this.renderer.getAspect());
      this.cameraManager.applySettings(this.cameraSettings);
      this.cameraManager.setCameraMode(this.cameraSettings.defaultMode);
      this.cameraManager.attachCanvas(this.options.canvas);
      this.lightingManager = new LightingManager(new THREE.Scene(), profile);
      this.sceneManager = new SceneManager(this.lightingManager.sunDirection, profile);
      this.weatherManager.attachToScene(this.sceneManager.scene);

      try {
        const envMap = await this.resourceManager.loadEnvironmentMap(
          '/environments/himalayan_daylight_1k.hdr',
          this.renderer.webgl,
        );
        this.lightingManager.applyEnvironmentMap(this.sceneManager.scene, envMap, profile);
        this.hdriActive = true;
      } catch (err) {
        console.warn('[GameEngine] HDRI load failed; using procedural sky IBL:', err);
        const procEnv = this.resourceManager.createProceduralEnvironmentMap(
          this.renderer.webgl,
          this.lightingManager.sunDirection,
        );
        this.lightingManager.applyEnvironmentMap(this.sceneManager.scene, procEnv, profile);
        this.hdriActive = false;
      }
      if (this.disposed) return;

      this.sceneManager.scene.add(
        this.lightingManager.sunLight,
        this.lightingManager.sunLight.target,
        this.lightingManager.hemiLight,
        this.lightingManager.ambientLight,
      );

      this.postProcessing = new PostProcessing(
        this.renderer,
        this.sceneManager.scene,
        this.cameraManager.camera,
        profile,
      );

      this.bindInternalEvents();
      this.inputManager.attach();
      this.audioManager.unlock();
      this.audioManager.fadeOutMenuMusic();
      this.audioManager.preloadGameplayAssets();
      this.audioManager.resumeGameplayAudio();

      this.reportProgress('physics', 3, 10, 'Loading Rapier WebAssembly physics engine...');
      await this.physicsWorld.init();
      if (this.disposed) return;

      this.reportProgress('worker', 4, 10, 'Initializing terrain generator & worker pool...');
      await this.terrainManager.init(
        this.sceneManager.scene,
        this.physicsWorld,
        profile,
        (terrainProgress) => {
          if (this.disposed) return;
          const mappedRatio = 0.35 + terrainProgress.ratio * 0.5;
          this.reportProgress(
            'environment',
            Math.round(mappedRatio * 10),
            10,
            terrainProgress.label,
          );
        },
        this.lightingManager.sunDirection,
        this.renderer.webgl.capabilities.maxTextures,
      );
      if (this.disposed) return;

      this.reportProgress('environment', 9, 10, 'Generating mountain road network & colliders...');
      await this.roadManager.init(
        this.sceneManager.scene,
        this.physicsWorld,
        this.terrainManager.sampler,
        profile,
      );
      if (this.disposed) return;

      this.reportProgress(
        'environment',
        9,
        10,
        'Placing Himalayan villages, dhabas & roadside architecture...',
      );
      await this.structures.init(
        this.sceneManager.scene,
        this.resourceManager,
        this.terrainManager.sampler,
        this.roadManager.sampler,
        profile,
      );
      if (this.disposed) return;

      const structureExclusions = [
        ...this.structures.getExclusionZones(),
        ...this.transportYard.getExclusionZones(),
      ];
      for (const sCol of this.structures.getColliderSpecs()) {
        this.physicsWorld.createStaticBox({
          tag: sCol.tag,
          position: sCol.position,
          halfExtents: sCol.halfExtents,
          rotationEuler: sCol.rotationEuler,
          membershipGroup: CollisionGroup.STATIC_PROP,
          filterMask: CollisionGroup.ALL,
        });
      }

      this.reportProgress('environment', 9, 10, 'Populating 500m Himalayan Visual Test Zone...');
      await this.visualTestZone.init(
        this.sceneManager.scene,
        this.resourceManager,
        this.terrainManager.sampler,
        this.roadManager.sampler,
        profile,
        structureExclusions,
      );
      if (this.disposed) return;

      const sharedAssets = this.visualTestZone.getLoadedAssets();
      if (sharedAssets) {
        this.routeFoliage.init(
          this.sceneManager.scene,
          sharedAssets,
          this.terrainManager.sampler,
          this.roadManager.sampler,
          profile,
          structureExclusions,
        );
      }

      this.reportProgress('environment', 9, 10, 'Building Sharma Transport Yard & Rampur Store...');
      this.transportYard.init(this.sceneManager.scene, profile, this.resourceManager);
      for (const box of this.transportYard.getColliderSpecs()) {
        this.physicsWorld.createStaticBox({
          tag: box.tag,
          position: box.position,
          halfExtents: box.halfExtents,
          rotationEuler: box.rotationEuler,
          membershipGroup: box.tag.startsWith('surface:')
            ? CollisionGroup.GROUND
            : CollisionGroup.STATIC_PROP,
          filterMask: CollisionGroup.ALL,
        });
      }

      this.destinationLandmarks.init(this.sceneManager.scene, this.roadManager.sampler);
      for (const box of this.destinationLandmarks.getColliderSpecs()) {
        this.physicsWorld.createStaticBox({
          tag: box.tag,
          position: box.position,
          halfExtents: box.halfExtents,
          rotationEuler: box.rotationEuler,
          membershipGroup: CollisionGroup.STATIC_PROP,
          filterMask: CollisionGroup.ALL,
        });
      }

      const layout = this.sceneManager.buildBaseCampProps(
        this.terrainManager.sampler,
        profile,
        this.lodManager,
      );

      for (const box of layout.staticColliders) {
        this.physicsWorld.createStaticBox({
          tag: box.tag,
          position: box.position,
          halfExtents: box.halfExtents,
          rotationEuler: box.rotationEuler,
          membershipGroup: CollisionGroup.GROUND,
          filterMask: CollisionGroup.ALL,
        });
      }

      for (const crate of layout.dynamicCrates) {
        this.physicsWorld.createDynamicBox({
          tag: crate.tag,
          position: crate.position,
          halfExtents: crate.halfExtents,
          massKg: crate.massKg,
          mesh: crate.mesh,
          membershipGroup: CollisionGroup.DYNAMIC_PROP,
          filterMask: CollisionGroup.ALL,
        });
      }

      this.reportProgress('vehicle', 9, 10, 'Parking truck inside Sharma Transport Yard...');
      const rideClearanceY = Math.abs(INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.02) + 0.08;
      const yardSpawn = this.transportYard.getTruckSpawnPose(rideClearanceY);

      await this.vehicleManager.spawnAndLoadVehicle(
        this.physicsWorld,
        this.sceneManager.scene,
        this.resourceManager,
        profile,
        {
          ...INDIAN_CARGO_TRUCK_SPEC,
          spawnPosition: yardSpawn.position,
          spawnYawRad: yardSpawn.yawRad,
        },
        (ratio) => {
          if (this.disposed) return;
          this.reportProgress(
            'vehicle',
            Math.round((9 + ratio) * 10) / 10,
            10,
            `Loading Indian cargo truck model (${Math.round(ratio * 100)}%)...`,
          );
        },
        {
          options: this.drivingOptions,
          autoStartEngine: false,
          surfaceResolver: (x, z) =>
            mapTerrainSurfaceToTruckSurface(this.terrainManager.sampler.getSurfaceTypeAt(x, z)),
        },
      );
      if (this.disposed) return;
      this.vehicleManager.setCargoPreset('empty');
      if (this.options.initialUpgrades) {
        this.applyTruckUpgrades(this.options.initialUpgrades);
      }
      if (typeof this.options.initialFuelPct === 'number') {
        this.vehicleManager.getActiveVehicle()?.truckPhysics.setFuelPercent(this.options.initialFuelPct);
      }
      if (typeof this.options.initialConditionPct === 'number') {
        this.vehicleManager
          .getActiveVehicle()
          ?.truckPhysics.setConditionPercent(this.options.initialConditionPct);
      }
      this.vehicleManager.applyMirrorSettings(this.mirrorSettings);
      this.vehicleManager.setCameraMode(this.cameraManager.getMode());
      this.vehicleManager
        .getActiveVehicle()
        ?.visuals.cockpit.setRoutePoints(this.roadManager.getMinimapPath(10));

      this.startContract(
        this.options.initialContractId ?? 'ch1-first-delivery',
        Boolean(this.options.startWithIntro),
      );

      this.reportProgress('environment', 9.5, 10, 'Spawning AI Himalayan highway traffic...');
      this.trafficManager = new TrafficManager({
        roadManager: this.roadManager,
        physicsWorld: this.physicsWorld,
        scene: this.sceneManager.scene,
        audioManager: this.audioManager,
        qualityProfile: profile,
        initialSettings: this.initialTrafficSettings,
      });
      await this.trafficManager.init();
      if (this.disposed) return;

      if (this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)) {
        this.cameraManager.snapToTarget(
          this.targetPosScratch,
          this.targetQuatScratch,
          (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
          (mode) => this.vehicleManager.getCameraAnchor(mode),
          this.castObstacleRay,
        );
        this.lightingManager.followTarget(this.targetPosScratch);
        this.sceneManager.updateSkyCenter(this.targetPosScratch);
      }

      this.physicsWorld.setDebugEnabled(this.options.showPhysicsDebug, this.sceneManager.scene);
      if (this.options.showPhysicsDebug) {
        this.physicsWorld.updateDebugVisuals();
      }

      this.setupAndStartLoop();

      this.ready = true;
      (globalThis as typeof globalThis & { __HTS_ENGINE__?: GameEngine }).__HTS_ENGINE__ = this;
      this.inputManager.setGameplayInputActive(true);
      this.pushTelemetry(60, 16.67);
      this.reportProgress('ready', 10, 10, 'Mountain environment ready');
      this.eventBus.emit('engine:ready');
      this.options.onReady?.();
    } catch (err) {
      if (this.disposed) return;
      const engineError = this.normalizeError(err);
      this.eventBus.emit('engine:error', engineError);
      this.options.onError?.(engineError);
    }
  }

  private bindInternalEvents(): void {
    this.unsubscribers.push(
      this.eventBus.on('input:action', ({ action }) => {
        if (action === 'pause') {
          if (this.paused) {
            this.resume();
          } else {
            this.pause('user');
          }
        } else if (action === 'cameraSwitch' && !this.paused) {
          this.cycleCamera();
        } else if (action === 'cameraReset' && !this.paused) {
          this.resetCameraLook();
        } else if (action === 'cameraPreset1' && !this.paused) {
          this.setCameraMode('cockpit');
        } else if (action === 'cameraPreset2' && !this.paused) {
          this.setCameraMode('chase');
        } else if (action === 'cameraPreset3' && !this.paused) {
          this.setCameraMode('hood');
        } else if (action === 'cameraPreset4' && !this.paused) {
          this.setCameraMode('front');
        } else if (action === 'cameraPreset5' && !this.paused) {
          this.setCameraMode('side');
        } else if (action === 'cameraPreset6' && !this.paused) {
          this.setCameraMode('reverse');
        } else if (action === 'resetVehicle' && !this.paused) {
          this.resetVehicle();
        } else if (action === 'toggleDebug') {
          const next = !this.physicsWorld.isDebugEnabled();
          this.setPhysicsDebug(next);
          this.options.onPhysicsDebugToggle?.(next);
        } else if (action === 'toggleInspector' && !this.paused) {
          this.setInspectorMode(!this.isInspectorMode());
        } else if (action === 'toggleIgnition' && !this.paused && !this.isInspectorMode()) {
          this.vehicleManager.toggleIgnition();
        } else if (action === 'gearUp' && !this.paused && !this.isInspectorMode()) {
          this.vehicleManager.shiftUp();
        } else if (action === 'gearDown' && !this.paused && !this.isInspectorMode()) {
          this.vehicleManager.shiftDown();
        } else if (action === 'horn' && !this.paused && !this.isInspectorMode()) {
          this.triggerHorn();
        } else if (action === 'toggleWipers' && !this.paused && !this.isInspectorMode()) {
          this.cycleWipers();
        } else if (action === 'toggleHeadlights' && !this.paused && !this.isInspectorMode()) {
          this.toggleHeadlights();
        } else if (action === 'indicatorLeft' && !this.paused && !this.isInspectorMode()) {
          this.toggleTurnSignal('left');
        } else if (action === 'indicatorRight' && !this.paused && !this.isInspectorMode()) {
          this.toggleTurnSignal('right');
        } else if (action === 'toggleHazards' && !this.paused && !this.isInspectorMode()) {
          this.toggleHazards();
        } else if (action === 'interact' && !this.paused && !this.isInspectorMode()) {
          this.triggerInteractAction();
        } else if (action === 'togglePerfPanel') {
          this.perfDebugEnabled = !this.perfDebugEnabled;
          this.options.onPerfPanelToggle?.(this.perfDebugEnabled);
        }
      }),

      this.eventBus.on('story:dialogue', (dlg) => {
        this.options.onStoryDialogue?.(dlg);
      }),

      this.eventBus.on('mission:notification', (notice) => {
        this.options.onMissionNotification?.(notice);
      }),

      this.eventBus.on('renderer:contextlost', () => {
        this.contextLost = true;
        this.pause('context_lost');
        this.options.onContextLossChange?.(true);
      }),

      this.eventBus.on('renderer:contextrestored', () => {
        this.contextLost = false;
        this.options.onContextLossChange?.(false);
        this.applyCurrentQuality();
      }),

      this.eventBus.on('physics:collision', (event) => {
        this.audioManager.handleCollision(event);
        if (event.started) {
          this.missionManager.applyCargoDamage(1.5);
        }
      }),

      this.eventBus.on('weather:audio', (events) => {
        this.audioManager.handleWeatherAudio(events);
      }),

      this.eventBus.on('weather:thunder', ({ intensity }) => {
        this.audioManager.triggerThunder(intensity);
      }),
    );
  }

  private setupAndStartLoop(): void {
    this.gameLoop = new GameLoop({
      onInput: (dt) => {
        this.inputManager.update(dt, !this.paused && !this.contextLost && !this.introActive);
      },

      onFixedUpdate: (fixedDt, isFinalSubstep) => {
        const t0 = performance.now();
        const input = this.inputManager.getState();
        this.vehicleManager.fixedUpdate(fixedDt, input);
        this.physicsWorld.step(isFinalSubstep);
        this.lastPhysicsStepMs = performance.now() - t0;
      },

      onUpdate: (dt, alpha) => {
        this.lastUpdateDt = dt;
        const inputState = this.inputManager.getState();
        this.physicsWorld.syncInterpolatedVisuals(alpha);
        this.vehicleManager.updateVisuals(dt, inputState);
        if (this.vehicleManager.consumeRecoveryRequest()) {
          this.recoverVehicleToNearestRoad();
        }

        if (this.cameraManager) {
          if (this.introActive && this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)) {
            this.introAngleRad += dt * 0.22;
            const radius = 15.5;
            const camX = this.targetPosScratch.x + Math.sin(this.introAngleRad) * radius;
            const camZ = this.targetPosScratch.z + Math.cos(this.introAngleRad) * radius;
            const camY = this.targetPosScratch.y + 5.2 + Math.sin(this.introAngleRad * 0.7) * 0.8;
            this.cameraManager.camera.position.set(camX, camY, camZ);
            this.cameraManager.camera.lookAt(
              this.targetPosScratch.x,
              this.targetPosScratch.y + 1.6,
              this.targetPosScratch.z - 2.0,
            );
            this.streamFocusScratch.copy(this.targetPosScratch);
          } else if (this.cameraManager.isInspectorMode()) {
            const camPos = this.cameraManager.camera.position;
            const groundY = this.terrainManager.sampler.getHeightAt(camPos.x, camPos.z);
            this.cameraManager.updateInspector(dt, this.inputManager.getInspectorMove(), groundY);
            this.streamFocusScratch.copy(camPos);
          } else if (
            this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
          ) {
            const vehTel = this.vehicleManager.getVehicleTelemetry();
            const frontSuspAvg =
              vehTel && vehTel.suspension.length >= 2
                ? (vehTel.suspension[0]! + vehTel.suspension[1]!) * 0.5 - 0.5
                : 0;
            this.cameraManager.update(
              dt,
              this.targetPosScratch,
              this.targetQuatScratch,
              (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
              this.vehicleManager.getSpeedKmh(),
              (mode) => this.vehicleManager.getCameraAnchor(mode),
              {
                steerInput: inputState.steer,
                accelLoad: inputState.throttle - inputState.brake,
                suspensionBump: frontSuspAvg,
                castObstacleRay: this.castObstacleRay,
              },
            );
            const activeVeh = this.vehicleManager.getActiveVehicle();
            if (activeVeh && this.cameraManager.getMode() === 'cockpit') {
              this.camFwdScratch.set(0, 0, -1).applyQuaternion(this.targetQuatScratch);
              const headingRad = Math.atan2(-this.camFwdScratch.x, -this.camFwdScratch.z);
              activeVeh.visuals.cockpit.setGpsPose(
                this.targetPosScratch.x,
                this.targetPosScratch.z,
                headingRad,
              );
            }
            this.streamFocusScratch.copy(this.targetPosScratch);
          }

          this.lightingManager?.followTarget(this.streamFocusScratch);
          this.sceneManager?.updateSkyCenter(this.streamFocusScratch);

          const tTerrain0 = performance.now();
          this.terrainManager.update(this.streamFocusScratch, this.cameraManager.camera);
          this.lastTerrainUpdateMs = performance.now() - tTerrain0;

          const tRoad0 = performance.now();
          this.roadManager.update(this.streamFocusScratch);
          this.lastRoadUpdateMs = performance.now() - tRoad0;

          const tVeg0 = performance.now();
          this.structures.update(this.cameraManager.camera.position);
          this.visualTestZone.update(dt, this.cameraManager.camera.position);
          this.routeFoliage.update(this.cameraManager.camera.position);
          this.lastVegUpdateMs = performance.now() - tVeg0;

          const altitudeM = this.terrainManager.sampler.getHeightAt(
            this.streamFocusScratch.x,
            this.streamFocusScratch.z,
          );

          this.weatherManager.update({
            dt,
            cameraPos: this.cameraManager.camera.position,
            altitudeM,
            renderer: this.renderer,
            sceneManager: this.sceneManager,
            lightingManager: this.lightingManager,
            surfaceTargets: {
              terrainManager: this.terrainManager,
              roadManager: this.roadManager,
              structures: this.structures,
              visualTestZone: this.visualTestZone,
              routeFoliage: this.routeFoliage,
            },
            activeTruck: this.vehicleManager.getActiveVehicle(),
            eventBus: this.eventBus,
          });

          this.lodManager.update(
            this.cameraManager.camera,
            this.qualityManager.getProfile().lodBias,
          );

          const vehicleTelemetry =
            this.vehicleManager.getVehicleTelemetry() ?? this.telemetrySnapshot.vehicle;
          const cockpitStatus = this.vehicleManager.getCockpitStatus();
          const lightState = this.vehicleManager.getLightingState();
          const forestDensity01 =
            altitudeM >= 70 && altitudeM <= 410 ? 1 - Math.abs(altitudeM - 220) / 220 : 0.15;
          const baseDistSq =
            this.streamFocusScratch.x * this.streamFocusScratch.x +
            (this.streamFocusScratch.z - 20) * (this.streamFocusScratch.z - 20);
          const nearVillage01 = Math.max(0, 1 - Math.sqrt(baseDistSq) / 240);

          this.camFwdScratch.set(0, 0, -1).applyQuaternion(this.cameraManager.camera.quaternion);
          this.camUpScratch.set(0, 1, 0).applyQuaternion(this.cameraManager.camera.quaternion);

          const curWeatherSnapshot = this.weatherManager.getTelemetrySnapshot();
          this.transportYard.update(this.cameraManager.camera.position, curWeatherSnapshot.nightFactor);
          this.destinationLandmarks.update(dt);

          // Update mission progress & story events
          if (this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)) {
            if (this.hasOdometerPos) {
              const stepDistM = this.targetPosScratch.distanceTo(this.lastOdometerPos);
              if (stepDistM > 0.02 && stepDistM < 30) {
                this.pendingDrivenKm += stepDistM / 1000;
              }
            }
            this.lastOdometerPos.copy(this.targetPosScratch);
            this.hasOdometerPos = true;

            this.headingScratch.set(0, 0, -1).applyQuaternion(this.targetQuatScratch);
            const rawDeg =
              (Math.atan2(this.headingScratch.x, -this.headingScratch.z) * 180) / Math.PI;
            const headingDeg = Math.round((rawDeg + 360) % 360);
            const nearestRoad = this.roadManager.sampler.getNearestRoadPoint(this.targetPosScratch);
            const lookDist = Math.min(
              this.roadManager.sampler.getRouteLength() - 10,
              nearestRoad.distance + 65,
            );
            const lookPt = this.roadManager.sampler.getRoadPositionAt(lookDist);

            const missionTick = this.missionManager.update({
              dt,
              truckPos: this.targetPosScratch,
              truckHeadingDeg: headingDeg,
              speedKmh: this.vehicleManager.getSpeedKmh(),
              engineRunning: vehicleTelemetry.engineRunning,
              fuelPct: vehicleTelemetry.fuelPct,
              roadDistanceM: nearestRoad.distance,
              lookAheadPoint: { x: lookPt.x, z: lookPt.z },
            });
            this.destinationLandmarks.setObjectiveBeacon(
              missionTick.beaconTarget,
              missionTick.beaconTone,
            );
            if (missionTick.cargoLoadedJustNow) {
              const contract = this.missionManager.getContract();
              this.vehicleManager.setCargoPreset(contract.cargoPreset);
              this.audioManager.playUi('confirm');
            }
            if (missionTick.completedJustNow) {
              this.audioManager.playUi('confirm');
              this.options.onMissionCompleted?.(missionTick.completedJustNow);
            }

            const prevDlg = this.storyEventManager.getActiveDialogue();
            this.storyEventManager.update(dt, nearestRoad.distance, curWeatherSnapshot.hour24);
            const currDlg = this.storyEventManager.getActiveDialogue();
            if (prevDlg && !currDlg) {
              this.options.onStoryDialogue?.(null);
            }
          }
          this.trafficManager?.update({
            dt,
            paused: this.paused,
            playerPos: this.targetPosScratch,
            playerSpeedKmh: this.vehicleManager.getSpeedKmh(),
            cameraPos: this.cameraManager.camera.position,
            weather: curWeatherSnapshot,
          });

          this.audioManager.update({
            dt,
            paused: this.paused,
            cameraMode: this.cameraManager.getMode(),
            cameraPosition: this.cameraManager.camera.position,
            cameraForward: this.camFwdScratch,
            cameraUp: this.camUpScratch,
            vehiclePosition: this.targetPosScratch,
            vehicleSpeedKmh: this.vehicleManager.getSpeedKmh(),
            vehicle: vehicleTelemetry,
            wiperMode: cockpitStatus.wiperMode,
            turnSignal: lightState.turnSignal,
            hazardLightsOn: lightState.hazardLightsOn,
            hornHeld: this.inputManager.isHornHeld(),
            weather: curWeatherSnapshot,
            altitudeM,
            forestDensity01: Math.max(0.1, Math.min(1, forestDensity01)),
            nearVillage01,
          });
        }

        if (this.physicsWorld.isDebugEnabled()) {
          this.physicsWorld.updateDebugVisuals();
        }

        const fps = this.gameLoop?.getFps() ?? 60;
        const adj = this.performanceManager.update(dt, fps);
        if (adj.presetChanged) {
          this.applyCurrentQuality();
          this.options.onQualityAutoChanged?.(adj.presetChanged);
        } else if (adj.renderScaleChanged && this.renderer) {
          this.renderer.setAdaptiveRenderScale(adj.newRenderScale);
          this.postProcessing?.syncRenderScale();
        }
      },

      onRender: () => {
        if (!this.renderer || !this.sceneManager || !this.cameraManager || this.contextLost) {
          return;
        }

        const { width, height } = this.renderer.getSize();
        const aspect = width / Math.max(1, height);
        if (Math.abs(this.cameraManager.camera.aspect - aspect) > 0.001) {
          this.cameraManager.setAspect(aspect);
          this.postProcessing?.resize(width, height);
        }

        const tRender0 = performance.now();
        // Render secondary wing/cabin mirrors strictly before main viewport pass so
        // Renderer.resetRenderStats() isolates main-frame draw calls and avoids recursion.
        if (this.cameraManager.getMode() === 'cockpit') {
          this.vehicleManager.renderCockpitMirrors(
            this.renderer.webgl,
            this.sceneManager.scene,
            this.lastUpdateDt,
            this.targetPosScratch,
            this.targetQuatScratch,
          );
        }
        if (this.postProcessing) {
          this.postProcessing.render(this.sceneManager.scene, this.cameraManager.camera);
        } else {
          this.renderer.render(this.sceneManager.scene, this.cameraManager.camera);
        }
        this.lastRenderPassMs = performance.now() - tRender0;

        const stats = this.renderer.getRenderStats();
        this.performanceManager.setRenderStats(stats.drawCalls, stats.triangles);
        this.performanceManager.recordSubsystemTimings(
          this.lastPhysicsStepMs,
          this.lastTerrainUpdateMs,
          this.lastRoadUpdateMs,
          this.lastVegUpdateMs,
          this.lastRenderPassMs,
        );
      },

      onTelemetryTick: (fps, frameTimeMs) => {
        this.pushTelemetry(fps, frameTimeMs);
      },

      onVisibilityPaused: () => {
        this.paused = true;
        this.physicsWorld.setPaused(true);
        this.inputManager.setGameplayInputActive(false);
        this.audioManager.pauseAll();
        this.eventBus.emit('engine:paused', { reason: 'visibility' });
        this.options.onPausedChange?.(true, 'visibility');
        this.pushTelemetry(this.gameLoop?.getFps() ?? 0, this.gameLoop?.getFrameTimeMs() ?? 0);
      },

      onError: (err) => {
        const engineError = this.normalizeError(err);
        this.eventBus.emit('engine:error', engineError);
        this.options.onError?.(engineError);
      },
    });

    this.gameLoop.start();

    // Expose on-demand WebGPURenderer vs WebGL2 benchmark (never competes with live gameplay boot)
    if (typeof globalThis !== 'undefined') {
      (
        globalThis as typeof globalThis & {
          __TLH_RUN_GPU_BENCHMARK__?: () => Promise<WebGpuBenchmarkResult>;
        }
      ).__TLH_RUN_GPU_BENCHMARK__ = () => this.runGpuBenchmark();
    }
  }

  public async runGpuBenchmark(): Promise<WebGpuBenchmarkResult> {
    const result = await runWebGpuVsWebGl2Benchmark();
    if (!this.disposed) {
      this.webgpuBenchmark = result;
    }
    return result;
  }

  public pause(reason: 'user' | 'visibility' | 'context_lost' = 'user'): void {
    if (!this.ready || this.paused) return;
    this.paused = true;
    this.gameLoop?.pause();
    this.physicsWorld.setPaused(true);
    this.inputManager.setGameplayInputActive(false);
    this.audioManager.pauseAll();
    this.eventBus.emit('engine:paused', { reason });
    this.options.onPausedChange?.(true, reason);
    this.pushTelemetry(this.gameLoop?.getFps() ?? 0, this.gameLoop?.getFrameTimeMs() ?? 0);
  }

  public resume(): void {
    if (!this.ready || !this.paused || this.contextLost) return;
    this.paused = false;
    this.physicsWorld.setPaused(false);
    this.inputManager.setGameplayInputActive(true);
    this.audioManager.resumeGameplayAudio();
    this.gameLoop?.resume();
    this.eventBus.emit('engine:resumed');
    this.options.onPausedChange?.(false, 'user');
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public resetVehicle(): void {
    if (!this.ready) return;
    if (this.physicsTestTrack.isMounted()) {
      const pose = this.physicsTestTrack.getSpawnPose('flat', 1.08);
      this.vehicleManager.getActiveVehicle()?.truckPhysics.reset(pose.position, pose.yawRad);
      this.vehicleManager.getActiveVehicle()?.visuals.reset();
    } else {
      this.vehicleManager.resetActiveVehicle();
    }
    if (
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
      );
    }
    const activeResetVt = this.vehicleManager.getVehicleTelemetry();
    this.audioManager.resetVehicleAudio(
      Boolean(activeResetVt?.engineRunning),
      Boolean(activeResetVt?.handbrake),
      activeResetVt?.gearLabel ?? 'N',
    );
    this.eventBus.emit('vehicle:reset');
  }

  public recoverVehicleToNearestRoad(): void {
    if (!this.ready) return;
    const active = this.vehicleManager.getActiveVehicle();
    if (!active) return;

    if (this.physicsTestTrack.isMounted()) {
      const pose = this.physicsTestTrack.getSpawnPose('flat', 1.12);
      active.truckPhysics.reset(pose.position, pose.yawRad);
      active.visuals.reset();
    } else {
      active.getPosition(this.targetPosScratch);
      const nearest = this.roadManager.sampler.getNearestRoadPoint(this.targetPosScratch);
      const pose = this.roadManager.getSpawnTransform(nearest.distance, 1.12);
      active.truckPhysics.reset(pose.position, pose.yawRad);
      active.visuals.reset();
    }
    if (
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
      );
    }
    this.eventBus.emit('vehicle:reset');
  }

  public isPhysicsTestMode(): boolean {
    return this.physicsTestTrack.isMounted();
  }

  public togglePhysicsTestMode(section: PhysicsTestSectionId = 'flat'): boolean {
    if (!this.ready || !this.sceneManager) return false;
    const active = this.vehicleManager.getActiveVehicle();
    if (!active) return false;

    if (this.physicsTestTrack.isMounted()) {
      this.physicsTestTrack.unmount(this.physicsWorld);
      this.vehicleManager.resetActiveVehicle();
    } else {
      this.physicsTestTrack.mount(this.sceneManager.scene, this.physicsWorld);
      const pose = this.physicsTestTrack.getSpawnPose(section, 1.08);
      active.truckPhysics.reset(pose.position, pose.yawRad);
      active.visuals.reset();
    }

    if (
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
      );
    }
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
    return this.physicsTestTrack.isMounted();
  }

  public teleportPhysicsTestSection(section: PhysicsTestSectionId): void {
    if (!this.ready || !this.sceneManager) return;
    const active = this.vehicleManager.getActiveVehicle();
    if (!active) return;

    if (!this.physicsTestTrack.isMounted()) {
      this.physicsTestTrack.mount(this.sceneManager.scene, this.physicsWorld);
    }
    if (this.isInspectorMode()) {
      this.setInspectorMode(false);
    }
    const pose = this.physicsTestTrack.getSpawnPose(section, 1.08);
    active.truckPhysics.reset(pose.position, pose.yawRad);
    active.visuals.reset();
    if (
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
      );
    }
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public setDrivingOptions(partial: Partial<TruckDrivingOptions>): void {
    this.drivingOptions = { ...this.drivingOptions, ...partial };
    this.vehicleManager.setDrivingOptions(partial);
  }

  public setCargoPreset(id: CargoPresetId): void {
    this.vehicleManager.setCargoPreset(id);
  }

  public refuelVehicle(): void {
    this.vehicleManager.getActiveVehicle()?.truckPhysics.refuel();
  }

  public repairVehicle(): void {
    this.vehicleManager.getActiveVehicle()?.truckPhysics.repair();
  }

  public cycleCamera(): CameraMode {
    if (!this.cameraManager) return 'chase';
    if (this.cameraManager.isInspectorMode()) {
      this.setInspectorMode(false);
      return this.cameraManager.getMode();
    }
    const next = this.cameraManager.cycleMode();
    this.vehicleManager.setCameraMode(next);
    if (next === 'cockpit') {
      void this.vehicleManager.ensureInteriorLoaded();
    }
    this.eventBus.emit('camera:changed', { mode: next });
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
    return next;
  }

  public setCameraMode(mode: Exclude<CameraMode, 'inspector'>): CameraMode {
    if (!this.cameraManager) return mode;
    const next = this.cameraManager.setCameraMode(mode);
    this.vehicleManager.setCameraMode(next);
    if (next === 'cockpit') {
      void this.vehicleManager.ensureInteriorLoaded();
    }
    if (this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (camMode) => this.vehicleManager.getCameraAnchor(camMode),
        this.castObstacleRay,
      );
    }
    this.eventBus.emit('camera:changed', { mode: next });
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
    return next;
  }

  public resetCameraLook(): void {
    this.cameraManager?.resetLook();
  }

  public setCameraSettings(partial: Partial<CameraSettings>): void {
    this.cameraSettings = { ...this.cameraSettings, ...partial };
    this.cameraManager?.applySettings(this.cameraSettings);
  }

  public setMirrorSettings(partial: Partial<MirrorSettings>): void {
    this.mirrorSettings = { ...this.mirrorSettings, ...partial };
    this.vehicleManager.applyMirrorSettings(this.mirrorSettings);
  }

  public triggerHorn(): void {
    this.hornUntilMs = performance.now() + 420;
    this.audioManager.playHorn();
    this.eventBus.emit('vehicle:horn');
  }

  public cycleWipers(): WiperSpeedMode {
    const mode = this.vehicleManager.cycleWipers();
    this.eventBus.emit('vehicle:wipers', { mode });
    return mode;
  }

  public toggleHeadlights(): boolean {
    return this.vehicleManager.toggleHeadlights();
  }

  public toggleTurnSignal(side: 'left' | 'right'): TurnSignalState {
    return this.vehicleManager.toggleTurnSignal(side);
  }

  public toggleHazards(): boolean {
    return this.vehicleManager.toggleHazards();
  }

  public getRouteMinimapData(): RouteMinimapData {
    const points = this.roadManager.getMinimapPath(8);
    const first = points[0] ?? { x: 0, z: 0 };
    const last = points[points.length - 1] ?? { x: 0, z: 0 };
    return {
      points,
      start: first,
      summit: last,
      totalLengthM: Math.round(this.roadManager.sampler.getRouteLength()),
    };
  }

  public isInspectorMode(): boolean {
    return Boolean(this.cameraManager?.isInspectorMode());
  }

  public setInspectorMode(enabled: boolean): void {
    if (!this.cameraManager) return;
    this.cameraManager.setInspectorMode(enabled);
    this.inputManager.setInspectorMode(enabled);
    this.vehicleManager.setCameraMode(this.cameraManager.getMode());
    if (
      !enabled &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
        this.castObstacleRay,
      );
    }
    this.eventBus.emit('inspector:changed', { enabled });
    this.eventBus.emit('camera:changed', { mode: this.cameraManager.getMode() });
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public setInspectorSpeed(speed: number): void {
    this.cameraManager?.setInspectorSpeed(speed);
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public setTerrainWireframe(enabled: boolean): void {
    this.terrainManager.setWireframe(enabled);
    this.roadManager.setWireframe(enabled);
  }

  public isTerrainWireframe(): boolean {
    return this.terrainManager.isWireframe();
  }

  public setShowChunkBounds(enabled: boolean): void {
    this.terrainManager.setShowChunkBounds(enabled);
  }

  public isShowChunkBounds(): boolean {
    return this.terrainManager.isShowChunkBounds();
  }

  public setRoadDebugFlags(partial: Partial<RoadDebugFlags>): RoadDebugFlags {
    return this.roadManager.setDebugFlags(partial);
  }

  public getRoadDebugFlags(): RoadDebugFlags {
    return this.roadManager.getDebugFlags();
  }

  public teleportInspector(preset: InspectorTeleportPreset): void {
    if (!this.cameraManager) return;
    if (!this.cameraManager.isInspectorMode()) {
      this.setInspectorMode(true);
    }

    const { summit } = this.terrainManager.config;
    if (preset === 'baseCamp') {
      const start = this.roadManager.sampler.getRoadPositionAt(24);
      const fwd = this.roadManager.sampler.getRoadDirectionAt(24);
      this.cameraManager.teleportInspector(
        start.x - fwd.x * 38,
        start.y + 18,
        start.z - fwd.z * 38,
        start.x + fwd.x * 40,
        start.y + 2,
        start.z + fwd.z * 40,
      );
    } else if (preset === 'testZone') {
      const midPos = this.roadManager.sampler.getRoadPositionAt(280);
      const midFwd = this.roadManager.sampler.getRoadDirectionAt(280);
      this.cameraManager.teleportInspector(
        midPos.x - midFwd.x * 58 + 26,
        midPos.y + 22,
        midPos.z - midFwd.z * 58 + 26,
        midPos.x + midFwd.x * 65,
        midPos.y + 4,
        midPos.z + midFwd.z * 65,
      );
    } else if (preset === 'hairpin') {
      const hairpins = this.roadManager.getHairpins();
      const targetHp = hairpins[2] ?? hairpins[0];
      if (targetHp) {
        // Sample 8 radial vantages 58m from the hairpin apex so adjacent ridge walls never clip the view
        let bestX = targetHp.x + 58;
        let bestZ = targetHp.z + 58;
        let lowestClearance = Number.POSITIVE_INFINITY;
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const cx = targetHp.x + Math.cos(ang) * 58;
          const cz = targetHp.z + Math.sin(ang) * 58;
          const hCam = this.terrainManager.sampler.getHeightAt(cx, cz);
          const hMid = this.terrainManager.sampler.getHeightAt(
            (cx + targetHp.x) * 0.5,
            (cz + targetHp.z) * 0.5,
          );
          const hNear = this.terrainManager.sampler.getHeightAt(
            targetHp.x + Math.cos(ang) * 28,
            targetHp.z + Math.sin(ang) * 28,
          );
          const score = Math.max(hCam, hMid, hNear);
          if (score < lowestClearance) {
            lowestClearance = score;
            bestX = cx;
            bestZ = cz;
          }
        }
        const camY = Math.max(targetHp.y + 68, lowestClearance + 32);
        this.cameraManager.teleportInspector(
          bestX,
          camY,
          bestZ,
          targetHp.x,
          targetHp.y - 2,
          targetHp.z,
        );
      }
    } else if (preset === 'corridor' || preset === 'midRoute') {
      const midDist = this.roadManager.sampler.getRouteLength() * 0.52;
      const mid = this.roadManager.sampler.getRoadPositionAt(midDist);
      const dir = this.roadManager.sampler.getRoadDirectionAt(midDist);
      this.cameraManager.teleportInspector(
        mid.x - dir.x * 75 + 45,
        mid.y + 52,
        mid.z - dir.z * 75 + 45,
        mid.x,
        mid.y,
        mid.z,
      );
    } else if (preset === 'aerial') {
      this.cameraManager.teleportInspector(-240, 480, 260, 140, 120, -240);
    } else if (preset === 'summit') {
      const y = this.roadManager.sampler.getRoadElevationAt(
        this.roadManager.sampler.getRouteLength() - 10,
      );
      this.cameraManager.teleportInspector(
        summit.x - 85,
        y + 42,
        summit.z + 85,
        summit.x,
        y,
        summit.z,
      );
    }
  }

  public startContract(contractId: string, withIntro = false): void {
    const contract = getContractById(contractId);
    const destZone = this.destinationLandmarks.getDestinationZone(contract.destinationId);
    const fallbackDest = this.roadManager.sampler.getRoadPositionAt(
      Math.min(contract.destinationRoadDistM, this.roadManager.sampler.getRouteLength() - 40),
    );
    const destinationPos = destZone?.deliveryCenter ?? fallbackDest;

    this.storyEventManager.setChapter(contract.chapter);
    this.storyEventManager.resetSession();

    if (contract.timeOfDayHours !== undefined) {
      this.weatherManager.applyPreferences({ timeOfDayHours: contract.timeOfDayHours }, true);
    }
    if (contract.weatherMode !== undefined) {
      this.weatherManager.setWeatherModeImmediate(contract.weatherMode);
    }

    const activeVeh = this.vehicleManager.getActiveVehicle();
    const rideClearanceY = Math.abs(INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.02) + 0.08;
    const yardSpawn = this.transportYard.getTruckSpawnPose(rideClearanceY);
    if (activeVeh) {
      activeVeh.truckPhysics.reset(yardSpawn.position, yardSpawn.yawRad);
      activeVeh.truckPhysics.engine.stop();
      activeVeh.visuals.reset();
      this.vehicleManager.setCargoPreset('empty');
    }

    const fuelPct = activeVeh?.getVehicleTelemetry().fuelPct ?? 92;
    this.introActive = withIntro;
    this.introAngleRad = 0.55;
    this.missionManager.startContract(
      contract.id,
      {
        cargoBayPos: this.transportYard.cargoBayPos,
        yardExitPos: this.transportYard.yardExitPos,
        destinationPos,
      },
      { withIntro, currentFuelPct: fuelPct },
    );

    if (
      !withIntro &&
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
        this.castObstacleRay,
      );
    }
    this.options.onMissionUpdate?.(this.missionManager.getSnapshot());
  }

  public finishCinematicIntro(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.missionManager.finishIntro();
    if (
      this.cameraManager &&
      this.vehicleManager.getTargetTransform(this.targetPosScratch, this.targetQuatScratch)
    ) {
      this.cameraManager.snapToTarget(
        this.targetPosScratch,
        this.targetQuatScratch,
        (x, z) => this.terrainManager.sampler.getHeightAt(x, z),
        (mode) => this.vehicleManager.getCameraAnchor(mode),
        this.castObstacleRay,
      );
    }
    this.options.onMissionUpdate?.(this.missionManager.getSnapshot());
  }

  public startEngine(): void {
    const started = this.vehicleManager.startEngine();
    if (started) {
      this.audioManager.playUi('confirm');
    }
  }

  public triggerInteractAction(): void {
    if (this.missionManager.getPhase() === 'start_engine') {
      this.startEngine();
      return;
    }
    if (this.missionManager.requestLoadCargo()) {
      return;
    }
    if (this.telemetrySnapshot.inGarageBay) {
      this.options.onYardGarageRequested?.();
    }
  }

  public applyTruckUpgrades(upgrades: TruckUpgrades): void {
    const livery = PAINT_LIVERIES.find((l) => l.id === upgrades.paintLivery);
    this.vehicleManager.applyUpgrades({
      engineLevel: upgrades.engineLevel,
      brakesLevel: upgrades.brakesLevel,
      suspensionLevel: upgrades.suspensionLevel,
      fuelTankLevel: upgrades.fuelTankLevel,
      paintHex: livery?.hex,
    });
  }

  public setPerfDebugEnabled(enabled: boolean): void {
    this.perfDebugEnabled = enabled;
  }

  public consumePendingDrivenKm(): number {
    const km = this.pendingDrivenKm;
    this.pendingDrivenKm = 0;
    return km;
  }

  public getMissionSnapshot(): ActiveMissionSnapshot {
    return this.missionManager.getSnapshot();
  }

  public setQualityPreset(preset: QualityPreset, manual = true): void {
    this.qualityManager.setPreset(preset, manual);
    this.performanceManager.syncFromProfile();
    this.applyCurrentQuality(manual);
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public setGraphicsTier(tier: GraphicsTier, manual = true): void {
    this.qualityManager.setTier(tier, manual);
    this.performanceManager.syncFromProfile();
    this.applyCurrentQuality(manual);
    this.pushTelemetry(this.gameLoop?.getFps() ?? 60, this.gameLoop?.getFrameTimeMs() ?? 16.67);
  }

  public setAutoQuality(enabled: boolean): void {
    this.qualityManager.setAutoAdaptive(enabled);
    if (enabled) {
      this.performanceManager.syncFromProfile();
      this.applyCurrentQuality(false);
    }
  }

  public setPhysicsDebug(enabled: boolean): void {
    this.physicsWorld.setDebugEnabled(enabled, this.sceneManager?.scene);
    if (enabled) {
      this.physicsWorld.updateDebugVisuals();
    }
  }

  public setKeyBindings(bindings: KeyBindings): void {
    this.inputManager.updateBindings(bindings);
  }

  public setAudioSettings(audio: AudioSettings): void {
    this.audioManager.applySettings(audio);
  }

  public setTouchControl(key: TouchControlKey, active: boolean): void {
    this.inputManager.setTouchControl(key, active);
  }

  public setTouchAnalogSteer(value: number | null): void {
    this.inputManager.setTouchAnalogSteer(value);
  }

  public setTouchSensitivity(sensitivity: number): void {
    this.inputManager.setTouchSensitivity(sensitivity);
  }

  public setWeatherPreferences(patch: Partial<WeatherPreferences>, immediate = false): void {
    this.weatherManager.applyPreferences(patch, immediate);
  }

  public setWeatherMode(mode: WeatherMode, immediate = false): void {
    if (immediate) {
      this.weatherManager.setWeatherModeImmediate(mode);
    } else {
      this.weatherManager.applyPreferences({ autoWeather: false, manualWeatherMode: mode }, false);
    }
  }

  public setTimePreset(presetId: TimeOfDayPresetId): number {
    return this.weatherManager.setTimePreset(presetId);
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.vehicleManager.setWiperMode(mode);
  }

  public setHeadlightMode(mode: HeadlightMode): HeadlightMode {
    return this.vehicleManager.setHeadlightMode(mode);
  }

  public getWeatherManager(): WeatherManager {
    return this.weatherManager;
  }

  public setTrafficSettings(patch: Partial<TrafficSettings>): void {
    this.initialTrafficSettings = { ...this.initialTrafficSettings, ...patch };
    this.trafficManager?.applySettings(patch);
  }

  public setTrafficDebugLanes(enabled: boolean): void {
    this.trafficManager?.setDebugLanesVisible(enabled, this.sceneManager?.scene);
  }

  public getTrafficManager(): TrafficManager | null {
    return this.trafficManager;
  }

  private applyCurrentQuality(manual = false): void {
    const profile = this.qualityManager.getProfile();
    this.renderer?.applyQuality(profile, this.performanceManager.getEffectiveRenderScale());
    this.lightingManager?.applyQuality(profile);
    this.sceneManager?.applyQuality(profile);
    this.terrainManager.applyQuality(profile);
    this.roadManager.applyQuality(profile);
    this.structures.applyQuality(profile);
    this.visualTestZone.applyQuality(profile);
    this.routeFoliage.applyQuality(profile);
    this.weatherManager.applyQuality(profile);
    this.trafficManager?.applyQuality(profile);
    this.vehicleManager.applyQuality(profile);
    if (this.sceneManager && this.cameraManager) {
      this.postProcessing?.applyQuality(
        profile,
        this.sceneManager.scene,
        this.cameraManager.camera,
      );
    }
    this.eventBus.emit('quality:changed', { preset: profile.preset, profile, manual });
  }

  private pushTelemetry(fps: number, frameTimeMs: number): void {
    const profile = this.qualityManager.getProfile();
    const hasVehicle = this.vehicleManager.getTargetTransform(
      this.targetPosScratch,
      this.targetQuatScratch,
    );
    const focusPos = this.cameraManager?.isInspectorMode()
      ? this.cameraManager.camera.position
      : hasVehicle
        ? this.targetPosScratch
        : this.streamFocusScratch;

    const terrainStats = this.terrainManager.getStats(focusPos);
    const roadStats = this.roadManager.getStats(focusPos);
    const groundAtVehicle = hasVehicle
      ? this.terrainManager.sampler.getHeightAt(this.targetPosScratch.x, this.targetPosScratch.z)
      : terrainStats.currentElevation;

    this.telemetrySnapshot.fps = Math.round(fps);
    this.telemetrySnapshot.avgFps = this.performanceManager.getAverageFps();
    this.telemetrySnapshot.onePercentLowFps = Math.round(
      this.gameLoop?.getOnePercentLowFps() ?? fps,
    );
    this.telemetrySnapshot.frameTimeMs = Number(frameTimeMs.toFixed(1));
    this.telemetrySnapshot.speedKmh = Math.round(this.vehicleManager.getSpeedKmh());
    this.telemetrySnapshot.qualityPreset = profile.preset;
    this.telemetrySnapshot.graphicsTier = this.qualityManager.getTier();
    this.telemetrySnapshot.autoQuality = this.performanceManager.isAutoAdaptive();
    this.telemetrySnapshot.renderScale = this.performanceManager.getEffectiveRenderScale();
    this.telemetrySnapshot.physicsStatus = this.physicsWorld.getStatus();
    this.telemetrySnapshot.cameraMode = this.cameraManager?.getMode() ?? 'chase';
    this.telemetrySnapshot.handbrake = this.inputManager.getState().handbrake;
    this.telemetrySnapshot.drawCalls = this.performanceManager.getDrawCalls();
    this.telemetrySnapshot.triangles = this.performanceManager.getTriangles();
    this.telemetrySnapshot.workerReady = this.terrainManager.generator.isWorkerReady();
    this.telemetrySnapshot.activeDynamicBodies = this.physicsWorld.getActiveDynamicBodyCount();
    this.telemetrySnapshot.collisionCount = this.physicsWorld.collisionManager.getTotalCollisions();
    this.telemetrySnapshot.elevationM = Math.round(terrainStats.currentElevation);
    this.telemetrySnapshot.slopeDeg = Number(terrainStats.currentSlopeDeg.toFixed(1));
    this.telemetrySnapshot.surfaceType = terrainStats.currentSurfaceType;
    this.telemetrySnapshot.loadedChunks = terrainStats.loadedChunks;
    this.telemetrySnapshot.activeColliders = terrainStats.activeColliders;
    this.telemetrySnapshot.pendingTerrainJobs = terrainStats.pendingJobs;
    this.telemetrySnapshot.inspectorMode = Boolean(this.cameraManager?.isInspectorMode());
    this.telemetrySnapshot.inspectorSpeed = this.cameraManager?.getInspectorSpeed() ?? 85;
    this.telemetrySnapshot.terrainSeed = terrainStats.seed;
    this.telemetrySnapshot.vehicleX = hasVehicle ? Number(this.targetPosScratch.x.toFixed(1)) : 0;
    this.telemetrySnapshot.vehicleY = hasVehicle ? Number(this.targetPosScratch.y.toFixed(2)) : 0;
    this.telemetrySnapshot.vehicleZ = hasVehicle ? Number(this.targetPosScratch.z.toFixed(1)) : 0;
    this.telemetrySnapshot.terrainHeightAtVehicle = Number(groundAtVehicle.toFixed(2));
    this.telemetrySnapshot.routeLengthM = roadStats.routeLengthM;
    this.telemetrySnapshot.roadDistanceM = roadStats.currentRoadDistanceM;
    this.telemetrySnapshot.roadElevationM = roadStats.currentRoadElevationM;
    this.telemetrySnapshot.roadSlopeDeg = roadStats.currentRoadSlopeDeg;
    this.telemetrySnapshot.roadSegmentIndex = roadStats.currentSegmentIndex;
    this.telemetrySnapshot.hairpinCount = roadStats.hairpinCount;
    this.telemetrySnapshot.activeRoadColliders = roadStats.activeRoadColliders;
    this.telemetrySnapshot.onRoad = roadStats.onRoad;
    const vegStats = this.visualTestZone.getStats();
    this.telemetrySnapshot.vegetationInstances = vegStats.totalInstances;
    this.telemetrySnapshot.vegDrawCalls = vegStats.drawCalls;
    this.telemetrySnapshot.hdriActive = this.hdriActive;
    this.telemetrySnapshot.postFxMode = this.postProcessing?.getActiveMode() ?? 'off';

    const timings = this.performanceManager.getSubsystemTimings();
    this.telemetrySnapshot.physicsMs = timings.physicsMs;
    this.telemetrySnapshot.terrainMs = timings.terrainMs;
    this.telemetrySnapshot.roadMs = timings.roadMs;
    this.telemetrySnapshot.vegetationMs = timings.vegetationMs;
    this.telemetrySnapshot.renderMs = timings.renderMs;
    if (this.renderer) {
      const sz = this.renderer.getSize();
      const dpr = this.renderer.webgl.getPixelRatio();
      this.telemetrySnapshot.renderWidth = Math.round(sz.width * dpr);
      this.telemetrySnapshot.renderHeight = Math.round(sz.height * dpr);
      const mem = this.renderer.getMemoryStats();
      this.telemetrySnapshot.loadedTextures = mem.textures;
      this.telemetrySnapshot.loadedGeometries = mem.geometries;
      const rInfo = this.renderer.getRendererInfo();
      this.telemetrySnapshot.rendererType = rInfo.api;
      this.telemetrySnapshot.gpuRendererName = rInfo.gpuName;
      this.telemetrySnapshot.webgpuSupported = rInfo.webgpuSupported;
      if (this.webgpuBenchmark) {
        this.telemetrySnapshot.webgpuBenchmarkSummary = this.webgpuBenchmark.summary;
        this.telemetrySnapshot.webgpuAvgMs = this.webgpuBenchmark.webgpuAvgMs;
        this.telemetrySnapshot.webgl2AvgMs = this.webgpuBenchmark.webgl2AvgMs;
      }
    }
    if (this.sceneManager && this.perfDebugEnabled) {
      let objCount = 0;
      this.sceneManager.scene.traverseVisible(() => {
        objCount++;
      });
      this.telemetrySnapshot.activeObjects = objCount;
    }
    const perfWithMem = performance as Performance & {
      memory?: { usedJSHeapSize: number };
    };
    this.telemetrySnapshot.memoryUsedMb = perfWithMem.memory
      ? Number((perfWithMem.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1))
      : null;
    this.telemetrySnapshot.trafficActiveCount =
      this.trafficManager?.getActiveVehicles().length ?? 0;
    if (hasVehicle) {
      const distGarage = Math.hypot(
        this.targetPosScratch.x - this.transportYard.garageBayPos.x,
        this.targetPosScratch.z - this.transportYard.garageBayPos.z,
      );
      const distCargo = Math.hypot(
        this.targetPosScratch.x - this.transportYard.cargoBayPos.x,
        this.targetPosScratch.z - this.transportYard.cargoBayPos.z,
      );
      this.telemetrySnapshot.inGarageBay = distGarage <= 11;
      this.telemetrySnapshot.nearCargoBay = distCargo <= 14;
    } else {
      this.telemetrySnapshot.inGarageBay = false;
      this.telemetrySnapshot.nearCargoBay = false;
    }
    this.telemetrySnapshot.physicsTestMode = this.physicsTestTrack.isMounted();
    if (hasVehicle) {
      this.headingScratch.set(0, 0, -1).applyQuaternion(this.targetQuatScratch);
      const rawDeg = (Math.atan2(this.headingScratch.x, -this.headingScratch.z) * 180) / Math.PI;
      this.telemetrySnapshot.headingDeg = Math.round((rawDeg + 360) % 360);
    } else {
      this.telemetrySnapshot.headingDeg = 0;
    }
    const cockpitStatus = this.vehicleManager.getCockpitStatus();
    const lightState = this.vehicleManager.getLightingState();
    this.telemetrySnapshot.wiperMode = cockpitStatus.wiperMode;
    this.telemetrySnapshot.headlightsOn = lightState.headlightsOn;
    this.telemetrySnapshot.headlightMode = this.vehicleManager.getHeadlightMode();
    this.telemetrySnapshot.turnSignal = lightState.turnSignal;
    this.telemetrySnapshot.hazardLightsOn = lightState.hazardLightsOn;
    this.telemetrySnapshot.mirrorsActive = cockpitStatus.mirrorsActive;
    this.telemetrySnapshot.mirrorFpsHz = cockpitStatus.mirrorFpsHz;
    this.telemetrySnapshot.hornActive = performance.now() < this.hornUntilMs;
    this.telemetrySnapshot.weather = this.weatherManager.getTelemetrySnapshot();
    this.telemetrySnapshot.traffic = this.trafficManager?.getDiagnostics();
    this.telemetrySnapshot.vehicle =
      this.vehicleManager.getVehicleTelemetry() ?? createEmptyVehicleTelemetry();

    const snapshotCopy = { ...this.telemetrySnapshot };
    (globalThis as typeof globalThis & { __HTS_METRICS__?: EngineTelemetry }).__HTS_METRICS__ =
      snapshotCopy;
    this.options.onTelemetry?.(snapshotCopy);
    this.options.onMissionUpdate?.(this.missionManager.getSnapshot());
  }

  private reportProgress(stage: InitStage, loaded: number, total: number, label: string): void {
    const progress: LoadingProgress = {
      stage,
      loaded,
      total,
      ratio: loaded / total,
      label,
    };
    this.eventBus.emit('loading:progress', progress);
    this.options.onProgress?.(progress);
  }

  private normalizeError(err: unknown): EngineError {
    if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
      return err as EngineError;
    }
    return {
      code: 'RUNTIME_ERROR',
      title: 'Simulation Engine Error',
      message: err instanceof Error ? err.message : String(err),
      recoverable: true,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;

    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];

    this.gameLoop?.stop();
    this.gameLoop = null;

    this.inputManager.detach();
    this.cameraManager?.dispose();
    this.cameraManager = null;
    this.vehicleManager.dispose();
    this.physicsTestTrack.unmount(this.physicsWorld);
    this.transportYard.dispose();
    this.destinationLandmarks.dispose();
    this.structures.dispose();
    this.routeFoliage.dispose();
    this.visualTestZone.dispose();
    this.roadManager.dispose();
    this.terrainManager.dispose();
    this.weatherManager.dispose();
    this.trafficManager?.dispose();
    this.trafficManager = null;
    this.lodManager.clear();
    this.postProcessing?.dispose();
    this.postProcessing = null;
    this.lightingManager?.dispose();
    this.lightingManager = null;
    this.sceneManager?.dispose();
    this.sceneManager = null;
    this.physicsWorld.dispose();
    this.resourceManager.disposeAll();
    this.audioManager.pauseGameplayAudio();
    this.audioManager.horn.stop();
    this.renderer?.dispose();
    this.renderer = null;
    this.eventBus.clear();
    const g = globalThis as typeof globalThis & {
      __HTS_ENGINE__?: GameEngine;
      __TLH_RUN_GPU_BENCHMARK__?: () => Promise<WebGpuBenchmarkResult>;
    };
    if (g.__HTS_ENGINE__ === this) {
      delete g.__HTS_ENGINE__;
      delete g.__TLH_RUN_GPU_BENCHMARK__;
    }
  }
}
