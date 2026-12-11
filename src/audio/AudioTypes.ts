import type { Howl } from 'howler';
import type * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TurnSignalState } from '@vehicles/TruckConfig';
import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';
import type { AudioSettings, CameraMode, HornStyle } from '@/types/engine';

export type AudioCategory =
  'engine' | 'effects' | 'environment' | 'weather' | 'traffic' | 'music' | 'ui';

export type AudioAssetGroup = 'menu' | 'vehicle' | 'environment' | 'weather';

export interface AudioAssetEntry {
  id: string;
  src: string[];
  category: AudioCategory;
  group: AudioAssetGroup;
  loop: boolean;
  baseVolume: number;
  poolSize?: number;
}

export interface AudioFrameContext {
  dt: number;
  paused: boolean;
  cameraMode: CameraMode;
  cameraPosition: THREE.Vector3;
  cameraForward: THREE.Vector3;
  cameraUp: THREE.Vector3;
  vehiclePosition: THREE.Vector3;
  vehicleSpeedKmh: number;
  vehicle: VehicleTelemetrySnapshot;
  wiperMode: WiperSpeedMode;
  turnSignal: TurnSignalState;
  hazardLightsOn: boolean;
  hornHeld: boolean;
  weather: WeatherTelemetrySnapshot;
  altitudeM: number;
  forestDensity01: number;
  nearVillage01: number;
}

export type TrafficAudioVehicleKind = 'car' | 'suv' | 'bus' | 'truck';

export interface ITrafficAudioEmitter {
  readonly id: string;
  readonly kind: TrafficAudioVehicleKind;
  updateTransform(position: THREE.Vector3, speedKmh: number, braking: boolean): void;
  triggerHorn(durationMs?: number): void;
  release(): void;
}

export interface CrazyGamesAudioBridge {
  muteAll(): void;
  unmuteAll(): void;
  pauseGameplayAudio(): void;
  resumeGameplayAudio(): void;
  setMasterVolume(value: number): void;
  dispose(): void;
}

export interface AudioDiagnostics {
  unlocked: boolean;
  loadedAssets: number;
  failedAssets: number;
  activeVoices: number;
  cpuMs: number;
  interiorFilterActive: boolean;
  lowpassHz: number;
  externalMuted: boolean;
  hornStyle: HornStyle;
  settings: AudioSettings;
}

export interface LoadedHowlRecord {
  entry: AudioAssetEntry;
  howls: Howl[];
  loaded: boolean;
  failed: boolean;
}
