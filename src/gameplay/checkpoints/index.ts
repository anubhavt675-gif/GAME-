export interface CheckpointDefinition {
  id: string;
  label: string;
  position: [number, number, number];
  radiusMeters: number;
}

export interface ICheckpointManager {
  setCheckpoints(checkpoints: CheckpointDefinition[]): void;
  update(playerX: number, playerY: number, playerZ: number): void;
  dispose(): void;
}
