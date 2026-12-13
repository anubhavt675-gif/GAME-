import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { HeadlightMode } from '@vehicles/TruckLighting';
import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import type { TurnSignalState } from '@vehicles/TruckConfig';
import type { SurfaceType } from '@world/terrain/TerrainTypes';
import type { TrafficDiagnosticsSnapshot } from '@gameplay/traffic/TrafficTypes';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import type { GraphicsTier, QualityPreset } from './graphics';
import type { PhysicsStatus } from './physics';

export type GameStatus = 'menu' | 'loading' | 'playing' | 'paused' | 'error';

export type CameraMode =
  'chase' | 'cockpit' | 'hood' | 'front' | 'side' | 'reverse' | 'orbit' | 'inspector';

export type InitStage =
  'capabilities' | 'renderer' | 'physics' | 'worker' | 'environment' | 'vehicle' | 'ready';

export interface EngineError {
  code:
  | 'WEBGL_UNSUPPORTED'
  | 'WEBGL_CONTEXT_LOST'
  | 'WASM_INIT_FAILED'
  | 'WORKER_FAILED'
  | 'ASSET_LOAD_FAILED'
  | 'RUNTIME_ERROR';
  title: string;
  message: string;
  recoverable: boolean;
}

export interface LoadingProgress {
  stage: InitStage;
  loaded: number;
  total: number;
  ratio: number;
  label: string;
}

export type HornStyle = 'air' | 'city';

export interface AudioSettings {
  master: number;
  engine: number;
  effects: number;
  environment: number;
  weather: number;
  traffic: number;
  music: number;
  ui: number;
  /** Backwards-compatible aggregate ambient scalar kept in sync by store/settings. */
  ambient: number;
  muted: boolean;
  interiorEffects: boolean;
  spatialAudio: boolean;
  hornStyle: HornStyle;
}

export interface EngineTelemetry {
  fps: number;
  avgFps: number;
  onePercentLowFps: number;
  frameTimeMs: number;
  speedKmh: number;
  qualityPreset: QualityPreset;
  graphicsTier: GraphicsTier;
  autoQuality: boolean;
  renderScale: number;
  rendererType: string;
  gpuRendererName: string;
  webgpuSupported: boolean;
  webgpuBenchmarkSummary?: string;
  webgpuAvgMs?: number | null;
  webgl2AvgMs?: number | null;
  loadedTextures: number;
  loadedGeometries: number;
  physicsStatus: PhysicsStatus;
  physicsStepHz: number;
  cameraMode: CameraMode;
  handbrake: boolean;
  drawCalls: number;
  triangles: number;
  workerReady: boolean;
  activeDynamicBodies: number;
  collisionCount: number;
  elevationM: number;
  slopeDeg: number;
  surfaceType: SurfaceType;
  loadedChunks: number;
  activeColliders: number;
  pendingTerrainJobs: number;
  inspectorMode: boolean;
  inspectorSpeed: number;
  terrainSeed: number;
  vehicleX: number;
  vehicleY: number;
  vehicleZ: number;
  terrainHeightAtVehicle: number;
  routeLengthM: number;
  roadDistanceM: number;
  roadElevationM: number;
  roadSlopeDeg: number;
  roadSegmentIndex: number;
  hairpinCount: number;
  activeRoadColliders: number;
  onRoad: boolean;
  vegetationInstances: number;
  vegDrawCalls: number;
  hdriActive: boolean;
  postFxMode: 'off' | 'high-cinematic' | 'ultra-filmic';
  physicsMs: number;
  terrainMs: number;
  roadMs: number;
  vegetationMs: number;
  renderMs: number;
  activeObjects?: number;
  renderWidth?: number;
  renderHeight?: number;
  memoryUsedMb?: number | null;
  trafficActiveCount: number;
  inGarageBay?: boolean;
  nearCargoBay?: boolean;
  physicsTestMode: boolean;
  headingDeg: number;
  wiperMode: WiperSpeedMode;
  headlightsOn: boolean;
  headlightMode: HeadlightMode;
  turnSignal: TurnSignalState;
  hazardLightsOn: boolean;
  mirrorsActive: boolean;
  mirrorFpsHz: number;
  hornActive: boolean;
  weather: WeatherTelemetrySnapshot;
  traffic?: TrafficDiagnosticsSnapshot;
  vehicle: VehicleTelemetrySnapshot;
}
