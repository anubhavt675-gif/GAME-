export * from './TrafficTypes';
export * from './TrafficConfig';
export * from './TrafficStateMachine';
export * from './TrafficBehavior';
export * from './TrafficWeatherIntegration';
export * from './TrafficLighting';
export * from './TrafficCollision';
export * from './TrafficAudio';
export * from './TrafficVehicle';
export * from './TrafficPool';
export * from './TrafficDensityManager';
export * from './TrafficSpawner';
export * from './TrafficDespawnManager';
export * from './TrafficRecovery';
export * from './TrafficManager';

// Preserved Phase 01 baseline traffic interface types for backwards compatibility
export interface TrafficSpawnConfig {
  maxActiveVehicles: number;
  spawnRadiusMeters: number;
  despawnRadiusMeters: number;
}

export interface ITrafficManager {
  configure(config: TrafficSpawnConfig): void;
  update(dt: number, playerX: number, playerZ: number): void;
  dispose(): void;
}
