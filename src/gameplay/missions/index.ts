export {
  MissionManager,
  type ActiveMissionSnapshot,
  type MissionAnchors,
  type MissionCompletionSummary,
  type MissionObjectiveItem,
  type MissionPhase,
} from './MissionManager';

export type MissionStatus = 'available' | 'active' | 'completed' | 'failed';

export interface MissionDefinition {
  id: string;
  title: string;
  description: string;
  cargoType: string;
  cargoWeightKg: number;
  originLabel: string;
  destinationLabel: string;
  distanceKm: number;
}

export interface MissionState {
  activeMission: MissionDefinition | null;
  status: MissionStatus;
  remainingDistanceMeters: number;
  cargoIntegrityPercent: number;
  elapsedSeconds: number;
}

export interface IMissionManager {
  startMission(mission: MissionDefinition): void;
  abortMission(): void;
  update(dt: number): void;
  getState(): MissionState;
}
