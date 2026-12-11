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
