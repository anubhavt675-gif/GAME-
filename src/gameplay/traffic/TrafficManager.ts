import * as THREE from 'three';
import type { AudioManager } from '@audio/AudioManager';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import type { QualityProfile } from '@/types/graphics';
import type { TrafficVehicleModelLoader } from '@vehicles/traffic/TrafficVehicleModelLoader';
import { TrafficVehicleModelLoader as ModelLoaderImpl } from '@vehicles/traffic/TrafficVehicleModelLoader';
import { RoadLaneManager } from '@world/roads/RoadLaneManager';
import type { RoadManager } from '@world/roads/RoadManager';
import { TrafficRouteGraph } from '@world/roads/TrafficRouteGraph';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import { TrafficAudio } from './TrafficAudio';
import { TrafficBehavior } from './TrafficBehavior';
import { TrafficCollision } from './TrafficCollision';
import { DEFAULT_TRAFFIC_SETTINGS, TRAFFIC_SIM_CONSTANTS } from './TrafficConfig';
import { TrafficDensityManager } from './TrafficDensityManager';
import { TrafficDespawnManager } from './TrafficDespawnManager';
import { TrafficLighting } from './TrafficLighting';
import { TrafficPool } from './TrafficPool';
import { TrafficRecovery } from './TrafficRecovery';
import { TrafficSpawner } from './TrafficSpawner';
import type {
  TrafficAIState,
  TrafficDiagnosticsSnapshot,
  TrafficMissionOverrides,
  TrafficSettings,
} from './TrafficTypes';
import type { TrafficVehicle } from './TrafficVehicle';
import { TrafficWeatherIntegration } from './TrafficWeatherIntegration';

/**
 * Top-level Phase 11 AI Traffic Orchestrator managing left-hand mountain lanes,
 * pooled realistic vehicles, curve/obstacle/weather-aware behavior, kinematic Rapier
 * colliders near the player, dynamic night headlights, spatial audio, and diagnostics.
 */
export class TrafficManager {
  public readonly laneManager: RoadLaneManager;
  public readonly routeGraph: TrafficRouteGraph;
  public readonly modelLoader: TrafficVehicleModelLoader;
  public readonly collision: TrafficCollision;
  public readonly lighting: TrafficLighting;
  public readonly audio: TrafficAudio;
  public readonly pool: TrafficPool;
  public readonly spawner: TrafficSpawner;
  public readonly despawner: TrafficDespawnManager;
  public readonly recovery: TrafficRecovery;

  private readonly activeVehicles: TrafficVehicle[] = [];
  private settings: TrafficSettings;
  private qualityProfile: QualityProfile;
  private missionOverrides: TrafficMissionOverrides | null = null;

  private elapsedS = 0;
  private spawnCooldownS = 0.2;
  private initialPopulated = false;
  private lastSimMs = 0;
  private activePhysicsCount = 0;
  private activeAudioCount = 0;
  private laneValid = true;
  private frameCounter = 0;

  private readonly behaviorCache: Array<{
    id: string;
    active: boolean;
    lane: 'uphill' | 'downhill';
    distanceM: number;
    lengthM: number;
    speedMs: number;
  }> = [];

  constructor(params: {
    roadManager: RoadManager;
    physicsWorld: PhysicsWorld;
    scene: THREE.Scene;
    audioManager: AudioManager | null;
    qualityProfile: QualityProfile;
    initialSettings?: Partial<TrafficSettings>;
  }) {
    this.qualityProfile = params.qualityProfile;
    this.settings = { ...DEFAULT_TRAFFIC_SETTINGS, ...params.initialSettings };

    this.laneManager = new RoadLaneManager(params.roadManager);
    this.laneValid = this.laneManager.validateContinuity().valid;
    this.routeGraph = new TrafficRouteGraph(this.laneManager.sampler);
    this.modelLoader = new ModelLoaderImpl();
    this.collision = new TrafficCollision(params.physicsWorld);
    this.lighting = new TrafficLighting(this.modelLoader.sharedLights, params.scene);
    this.audio = new TrafficAudio(params.audioManager);
    this.pool = new TrafficPool(this.modelLoader, this.collision, params.scene);
    this.spawner = new TrafficSpawner(this.laneManager.sampler, this.routeGraph, this.pool);
    this.despawner = new TrafficDespawnManager(this.routeGraph, this.pool);
    this.recovery = new TrafficRecovery(this.pool);
  }

  public async init(): Promise<void> {
    await this.modelLoader.preloadAll();
  }

  public applySettings(next: Partial<TrafficSettings>): void {
    this.settings = { ...this.settings, ...next };
    if (!this.settings.enabled || this.settings.density === 'OFF') {
      this.despawner.process({
        activeVehicles: this.activeVehicles,
        playerPos: new THREE.Vector3(),
        despawnRadiusM: 0,
        forceDespawnAll: true,
      });
    }
  }

  public applyQuality(profile: QualityProfile): void {
    this.qualityProfile = profile;
  }

  public setMissionOverrides(overrides: TrafficMissionOverrides | null): void {
    this.missionOverrides = overrides;
  }

  public setDebugLanesVisible(visible: boolean, scene?: THREE.Scene): void {
    this.laneManager.setDebugVisible(visible, scene);
  }

  public isDebugLanesVisible(): boolean {
    return this.laneManager.isDebugVisible();
  }

  public resetTraffic(): void {
    this.despawner.process({
      activeVehicles: this.activeVehicles,
      playerPos: new THREE.Vector3(),
      despawnRadiusM: 0,
      forceDespawnAll: true,
    });
    this.initialPopulated = false;
    this.spawnCooldownS = 0.1;
  }

  public update(params: {
    dt: number;
    paused: boolean;
    playerPos: THREE.Vector3;
    playerSpeedKmh: number;
    cameraPos: THREE.Vector3;
    weather: WeatherTelemetrySnapshot;
  }): void {
    if (params.paused) return;
    const t0 = performance.now();
    const dt = Math.min(Math.max(params.dt, 0.001), TRAFFIC_SIM_CONSTANTS.maxStepDt);
    this.elapsedS += dt;

    const rawBudget = TrafficDensityManager.resolveBudget(this.settings, this.missionOverrides);
    const presetMaxCap =
      this.qualityProfile.preset === 'LOW'
        ? 5
        : this.qualityProfile.preset === 'MEDIUM'
          ? 9
          : this.qualityProfile.preset === 'HIGH'
            ? 15
            : rawBudget.maxActive;
    const budget = {
      ...rawBudget,
      maxActive: Math.min(rawBudget.maxActive, presetMaxCap),
    };
    this.frameCounter++;
    const weatherMod = TrafficWeatherIntegration.computeModifiers(
      params.weather,
      this.missionOverrides?.weatherCautionScale ?? 1.0,
    );

    if (budget.maxActive <= 0) {
      if (this.activeVehicles.length > 0) {
        this.despawner.process({
          activeVehicles: this.activeVehicles,
          playerPos: params.playerPos,
          despawnRadiusM: 0,
          forceDespawnAll: true,
        });
      }
      this.lighting.assignClosestDynamicBeams([], false, false);
      this.activePhysicsCount = 0;
      this.activeAudioCount = 0;
      this.lastSimMs = performance.now() - t0;
      return;
    }

    // Wait until models preload before visible spawning
    if (this.modelLoader.getLoadedTemplateCount() === 0) {
      this.lastSimMs = performance.now() - t0;
      return;
    }

    const playerProj = this.laneManager.sampler.projectPositionToLane(params.playerPos);

    // Populate initial nearby vehicles quickly so highway feels alive on spawn
    if (!this.initialPopulated) {
      this.initialPopulated = true;
      const initialTarget = Math.min(
        budget.maxActive,
        Math.max(3, Math.ceil(budget.maxActive * 0.65)),
      );
      for (let i = 0; i < initialTarget; i++) {
        const spawned = this.spawner.trySpawnAroundPlayer({
          playerDistanceM: playerProj.distanceM,
          playerPos: params.playerPos,
          activeVehicles: this.activeVehicles,
          maxActive: budget.maxActive,
          spawnRadiusM: budget.spawnRadiusM,
          minSeparationM: budget.minSeparationM,
          weatherSpeedScale: weatherMod.speedScale,
          preferVisibleInitial: true,
          overrides: this.missionOverrides,
        });
        if (spawned) this.activeVehicles.push(spawned);
      }
    }

    // Despawn excess/distant/route-exited vehicles
    this.despawner.process({
      activeVehicles: this.activeVehicles,
      playerPos: params.playerPos,
      despawnRadiusM: budget.despawnRadiusM,
    });

    while (this.activeVehicles.length > budget.maxActive) {
      const furthest = this.activeVehicles.pop();
      if (furthest) this.pool.release(furthest);
    }

    // Maintain target density gently over time
    this.spawnCooldownS -= dt;
    if (this.activeVehicles.length < budget.maxActive && this.spawnCooldownS <= 0) {
      this.spawnCooldownS = 0.45;
      const spawned = this.spawner.trySpawnAroundPlayer({
        playerDistanceM: playerProj.distanceM,
        playerPos: params.playerPos,
        activeVehicles: this.activeVehicles,
        maxActive: budget.maxActive,
        spawnRadiusM: budget.spawnRadiusM,
        minSeparationM: budget.minSeparationM,
        weatherSpeedScale: weatherMod.speedScale,
        overrides: this.missionOverrides,
      });
      if (spawned) this.activeVehicles.push(spawned);
    }

    // Build compact obstacle lookup snapshot without GC allocations
    this.behaviorCache.length = 0;
    for (const v of this.activeVehicles) {
      this.behaviorCache.push({
        id: v.id,
        active: v.active,
        lane: v.lane,
        distanceM: v.distanceM,
        lengthM: v.spec.lengthM,
        speedMs: v.speedMs,
      });
    }

    const headlightsOn = this.settings.headlightsEnabled && weatherMod.headlightsRequired;
    const playerSpeedMs = Math.abs(params.playerSpeedKmh) / 3.6;

    let physicsCount = 0;
    let audioCount = 0;

    for (const v of this.activeVehicles) {
      const sample = this.laneManager.sampler.sampleLane(v.distanceM, v.lane);
      const lookDir = v.lane === 'uphill' ? 1 : -1;
      const lookDist = v.distanceM + lookDir * 24;
      const lookSample = this.laneManager.sampler.sampleLane(lookDist, v.lane);

      const lead = TrafficBehavior.findClosestLeadObstacle({
        egoDistanceM: v.distanceM,
        egoLane: v.lane,
        egoLengthM: v.spec.lengthM,
        egoPos: v.position,
        egoForward: v.forward,
        others: this.behaviorCache,
        egoId: v.id,
        playerDistanceM: playerProj.distanceM,
        playerLane: playerProj.lane,
        playerLateralM: playerProj.lateralDistM,
        playerPos: params.playerPos,
        playerSpeedMs,
      });

      const stepOut = TrafficBehavior.computeStep({
        dt,
        currentSpeedMs: v.speedMs,
        spec: v.spec,
        laneSample: sample,
        lookAheadSample: lookSample,
        speedPreferenceScale: v.speedPreferenceScale,
        weatherSpeedScale: weatherMod.speedScale,
        followingGapScale: weatherMod.followingGapScale,
        lead,
      });

      v.targetSpeedMs = stepOut.targetSpeedMs;
      v.stepMotion(dt, stepOut.nextSpeedMs, stepOut.braking, sample);
      v.stateMachine.update({
        dt,
        speedMs: v.speedMs,
        targetSpeedMs: v.targetSpeedMs,
        hasLeadVehicle: lead.hasObstacle,
        leadGapM: lead.gapM,
        minGapM: v.spec.minGapM * weatherMod.followingGapScale,
        despawning: false,
      });

      const camDist = v.position.distanceTo(params.cameraPos);
      v.distToCameraM = camDist;

      // Skip LOD & lighting work for distant vehicles (>200m) on odd frames to save CPU
      if (camDist <= 200 || this.frameCounter % 2 === 0) {
        const lodCutoff =
          this.settings.vehicleDetail === 'LOW' || this.qualityProfile.preset === 'LOW'
            ? 72
            : this.settings.vehicleDetail === 'MEDIUM' || this.qualityProfile.preset === 'MEDIUM'
              ? 115
              : 175;
        v.syncLod(camDist > lodCutoff);

        if (v.shouldUpdateLighting(headlightsOn)) {
          this.lighting.applyRigMaterials(v.rig, headlightsOn, v.braking);
        }
      }

      // Kinematic collider enabled solely near player bubble
      const playerDist = v.position.distanceTo(params.playerPos);
      const enablePhysics = playerDist <= TRAFFIC_SIM_CONSTANTS.physicsBubbleRadiusM;
      this.collision.syncTransform(v.collider, enablePhysics, v.position, v.quaternion);
      if (enablePhysics && v.collider) physicsCount++;

      // Distance-culled positional audio
      if (camDist <= 88) {
        if (!v.audioEmitter) {
          v.audioEmitter = this.audio.acquire(v.id, v.spec.audioKind);
        }
        this.audio.updateEmitter(v.audioEmitter, v.position, v.speedMs * 3.6, v.braking);
        if (v.audioEmitter) audioCount++;
        if (v.getState() === 'BLOCKED' && lead.isPlayer && camDist < 42) {
          this.audio.triggerPoliteHorn(v.audioEmitter);
        }
      } else if (v.audioEmitter) {
        this.audio.release(v.audioEmitter);
        v.audioEmitter = null;
      }
    }

    // Dynamic headlight beams sorted cleanly for 2 closest oncoming/nearby vehicles on HIGH/ULTRA
    this.activeVehicles.sort((a, b) => a.distToCameraM - b.distToCameraM);
    const allowSpotlights =
      this.qualityProfile.preset === 'HIGH' || this.qualityProfile.preset === 'ULTRA';
    this.lighting.assignClosestDynamicBeams(this.activeVehicles, headlightsOn, allowSpotlights);

    this.recovery.checkAndRecover({
      elapsedS: this.elapsedS,
      activeVehicles: this.activeVehicles,
      playerPos: params.playerPos,
    });

    this.activePhysicsCount = physicsCount;
    this.activeAudioCount = audioCount;
    this.lastSimMs = performance.now() - t0;
  }

  public getActiveVehicles(): readonly TrafficVehicle[] {
    return this.activeVehicles;
  }

  public getDiagnostics(): TrafficDiagnosticsSnapshot {
    const rawBudget = TrafficDensityManager.resolveBudget(this.settings, this.missionOverrides);
    const presetMaxCap =
      this.qualityProfile.preset === 'LOW'
        ? 5
        : this.qualityProfile.preset === 'MEDIUM'
          ? 9
          : this.qualityProfile.preset === 'HIGH'
            ? 15
            : rawBudget.maxActive;
    const budget = {
      ...rawBudget,
      maxActive: Math.min(rawBudget.maxActive, presetMaxCap),
    };
    this.frameCounter++;
    const stateBreakdown: Record<TrafficAIState, number> = {
      SPAWNING: 0,
      CRUISING: 0,
      FOLLOWING: 0,
      SLOWING: 0,
      STOPPED: 0,
      BLOCKED: 0,
      RECOVERING: 0,
      DESPAWNING: 0,
    };
    for (const v of this.activeVehicles) {
      stateBreakdown[v.getState()]++;
    }

    return {
      enabled: this.settings.enabled,
      density: budget.effectiveDensity,
      targetBudget: budget.maxActive,
      activeCount: this.activeVehicles.length,
      pooledCount: this.pool.getPooledCount(),
      modelsLoaded: this.modelLoader.getLoadedTemplateCount(),
      totalSpawned: this.spawner.getTotalSpawned(),
      totalDespawned: this.despawner.getTotalDespawned(),
      recoveryEvents: this.recovery.getRecoveryCount(),
      activePhysicsBodies: this.activePhysicsCount,
      activeAudioSources: this.activeAudioCount,
      simulationMs: Number(this.lastSimMs.toFixed(3)),
      laneValidationOk: this.laneValid,
      stateBreakdown,
      sampleStates: this.activeVehicles.slice(0, 6).map((v) => ({
        id: v.id,
        category: v.category,
        lane: v.lane,
        distanceM: Math.round(v.distanceM),
        speedKmh: Math.round(v.speedMs * 3.6),
        state: v.getState(),
      })),
    };
  }

  public dispose(): void {
    this.activeVehicles.length = 0;
    this.pool.dispose();
    this.lighting.dispose();
    this.laneManager.dispose();
    this.modelLoader.dispose();
  }
}
