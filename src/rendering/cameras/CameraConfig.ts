import type * as THREE from 'three';
import type { CameraMode } from '@/types/engine';

export interface CameraAnchorPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

export interface ChaseCameraConfig {
  distance: number;
  height: number;
  lookAheadDistance: number;
  lookAheadHeight: number;
}

export interface CameraSettings {
  defaultMode: Exclude<CameraMode, 'inspector'>;
  fov: number;
  sensitivity: number;
  chaseDistance: number;
  chaseHeight: number;
  shakeIntensity: number;
  headMovement: boolean;
  autoRecenter: boolean;
  invertLook: boolean;
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  defaultMode: 'chase',
  fov: 58,
  sensitivity: 1.0,
  chaseDistance: 13.8,
  chaseHeight: 3.35,
  shakeIntensity: 0.45,
  headMovement: true,
  autoRecenter: true,
  invertLook: false,
};

export interface CameraUpdateContext {
  dt: number;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  speedKmh: number;
  steerInput?: number;
  accelLoad?: number;
  suspensionBump?: number;
  anchor: CameraAnchorPose | null;
  settings: CameraSettings;
  getGroundHeight?: (x: number, z: number) => number;
  castObstacleRay?: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number | null;
}

export const VEHICLE_CAMERA_ORDER: readonly Exclude<CameraMode, 'inspector'>[] = [
  'chase',
  'cockpit',
  'hood',
  'front',
  'side',
  'reverse',
  'orbit',
];
