import type { TrafficLaneId } from '@world/roads/RoadLaneSampler';

export type TrafficDensityPreset = 'OFF' | 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';

export type TrafficVehicleCategory =
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'indian_bus'
  | 'medium_truck'
  | 'heavy_truck'
  | 'auto_rickshaw'
  | 'motorcycle'
  | 'tractor';

export type TrafficAIState =
  | 'SPAWNING'
  | 'CRUISING'
  | 'FOLLOWING'
  | 'SLOWING'
  | 'STOPPED'
  | 'BLOCKED'
  | 'RECOVERING'
  | 'DESPAWNING';

export interface TrafficSettings {
  enabled: boolean;
  density: TrafficDensityPreset;
  vehicleDetail: 'LOW' | 'MEDIUM' | 'HIGH';
  headlightsEnabled: boolean;
}

export interface TrafficCategorySpec {
  id: TrafficVehicleCategory;
  label: string;
  modelUrl: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  wheelRadiusM: number;
  maxSpeedKmh: number;
  accelMs2: number;
  brakeMs2: number;
  minGapM: number;
  curveCaution: number;
  spawnWeight: number;
  massKg: number;
  audioKind: 'car' | 'suv' | 'bus' | 'truck';
  paints: readonly number[];
}

export interface TrafficMissionOverrides {
  maxDensity?: TrafficDensityPreset;
  excludedZones?: ReadonlyArray<{ minM: number; maxM: number }>;
  weatherCautionScale?: number;
}

export interface TrafficDiagnosticsSnapshot {
  enabled: boolean;
  density: TrafficDensityPreset;
  targetBudget: number;
  activeCount: number;
  pooledCount: number;
  modelsLoaded: number;
  totalSpawned: number;
  totalDespawned: number;
  recoveryEvents: number;
  activePhysicsBodies: number;
  activeAudioSources: number;
  simulationMs: number;
  laneValidationOk: boolean;
  stateBreakdown: Record<TrafficAIState, number>;
  sampleStates: Array<{
    id: string;
    category: TrafficVehicleCategory;
    lane: TrafficLaneId;
    distanceM: number;
    speedKmh: number;
    state: TrafficAIState;
  }>;
}
