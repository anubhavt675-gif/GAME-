import type { QualityPreset } from '@/types/graphics';
import type { VehicleSpec } from './VehicleConfig';

export type TruckLodTier = 'LOW' | 'MEDIUM' | 'HIGH';

export type TurnSignalState = 'off' | 'left' | 'right' | 'hazard';

export interface TruckWheelMountSpec {
  id: 'frontLeft' | 'frontRight' | 'middleLeft' | 'middleRight' | 'rearLeft' | 'rearRight';
  nodeKey: keyof TruckNodeAliasMap;
  isFrontSteer: boolean;
  isDualRear: boolean;
  defaultPosition: [number, number, number];
}

export interface TruckNodeAliasMap {
  root: string[];
  chassis: string[];
  cabin: string[];
  cargo: string[];
  interior: string[];
  steeringWheel: string[];
  frontLeftWheel: string[];
  frontRightWheel: string[];
  middleLeftWheel: string[];
  middleRightWheel: string[];
  rearLeftWheel: string[];
  rearRightWheel: string[];
  headlights: string[];
  brakeLights: string[];
  indicators: string[];
  mirrors: string[];
  exhaust: string[];
  cameraAnchors: string[];
}

export interface TruckCameraAnchorSpec {
  cockpit: [number, number, number];
  cockpitLook: [number, number, number];
  chase: [number, number, number];
  chaseLook: [number, number, number];
  hood: [number, number, number];
  hoodLook: [number, number, number];
  front: [number, number, number];
  frontLook: [number, number, number];
  side: [number, number, number];
  sideLook: [number, number, number];
  reverse: [number, number, number];
  reverseLook: [number, number, number];
}

export interface CustomInteriorGlbConfig {
  enabled: boolean;
  url: string;
  scale?: [number, number, number];
  rotationY?: number;
  offset?: [number, number, number];
  mirrorToRhd?: boolean;
  autoFitCabin?: boolean;
}

export interface TruckModelConfig {
  id: string;
  name: string;
  baseUrl: string;
  configJsonUrl: string;
  lods: Record<TruckLodTier, string>;
  interiorUrl: string;
  customInterior?: CustomInteriorGlbConfig;
  dimensionsM: {
    width: number;
    height: number;
    length: number;
    wheelRadius: number;
  };
  physicsCollider: {
    width: number;
    height: number;
    length: number;
    visualOffsetY: number;
  };
  normalization: {
    scale: [number, number, number];
    rotationY: number;
    offset: [number, number, number];
  };
  wheels: TruckWheelMountSpec[];
  nodeAliases: TruckNodeAliasMap;
  cameraAnchors: TruckCameraAnchorSpec;
}

export interface TruckLightingState {
  headlightsOn: boolean;
  braking: boolean;
  reversing: boolean;
  turnSignal: TurnSignalState;
  hazardLightsOn: boolean;
  indicatorBlinkOn: boolean;
}

/**
 * Primary Phase 05 Indian 6x4 Heavy Cargo Truck specification.
 * Collider height stays compact (2.40 m) with visualOffsetY = -1.20 m so
 * GLB tyre bottoms (local y = 0.00 m) rest flush on the physics ground plane.
 */
export const INDIAN_CARGO_TRUCK_SPEC: VehicleSpec = {
  id: 'indian-cargo-truck',
  name: 'Shivalik 1618 6x4 Cargo',
  width: 2.48,
  height: 3.48,
  colliderHeight: 1.0,
  visualOffsetY: -1.02,
  length: 8.44,
  massKg: 6800,
  maxForwardSpeedMs: 24, // ~86 km/h governed top speed
  maxReverseSpeedMs: 7.5, // 27 km/h
  acceleration: 9.8,
  reverseAcceleration: 6.0,
  brakeDecel: 16.5,
  steeringRateRad: 1.18,
  wheelRadius: 0.52,
  spawnPosition: [0, 77.1, 6],
  spawnYawRad: 0,
};

export const DEFAULT_TRUCK_MODEL_CONFIG: TruckModelConfig = {
  id: 'indian-cargo-truck',
  name: 'Shivalik 1618 6x4 Indian Cargo Truck',
  baseUrl: '/assets/vehicles/indian-cargo-truck',
  configJsonUrl: '/assets/vehicles/indian-cargo-truck/model-config.json',
  lods: {
    HIGH: '/assets/vehicles/indian-cargo-truck/truck.glb',
    MEDIUM: '/assets/vehicles/indian-cargo-truck/lod/truck_med.glb',
    LOW: '/assets/vehicles/indian-cargo-truck/lod/truck_low.glb',
  },
  interiorUrl: '/assets/vehicles/indian-cargo-truck/lod/truck_interior.glb',
  dimensionsM: {
    width: 2.48,
    height: 3.48,
    length: 8.44,
    wheelRadius: 0.52,
  },
  physicsCollider: {
    width: 2.48,
    height: 1.0,
    length: 8.44,
    visualOffsetY: -1.02,
  },
  normalization: {
    scale: [1, 1, 1],
    rotationY: 0,
    offset: [0, 0, 0],
  },
  wheels: [
    {
      id: 'frontLeft',
      nodeKey: 'frontLeftWheel',
      isFrontSteer: true,
      isDualRear: false,
      defaultPosition: [-1.06, 0.52, -2.55],
    },
    {
      id: 'frontRight',
      nodeKey: 'frontRightWheel',
      isFrontSteer: true,
      isDualRear: false,
      defaultPosition: [1.06, 0.52, -2.55],
    },
    {
      id: 'middleLeft',
      nodeKey: 'middleLeftWheel',
      isFrontSteer: false,
      isDualRear: true,
      defaultPosition: [-1.02, 0.52, 1.35],
    },
    {
      id: 'middleRight',
      nodeKey: 'middleRightWheel',
      isFrontSteer: false,
      isDualRear: true,
      defaultPosition: [1.02, 0.52, 1.35],
    },
    {
      id: 'rearLeft',
      nodeKey: 'rearLeftWheel',
      isFrontSteer: false,
      isDualRear: true,
      defaultPosition: [-1.02, 0.52, 2.75],
    },
    {
      id: 'rearRight',
      nodeKey: 'rearRightWheel',
      isFrontSteer: false,
      isDualRear: true,
      defaultPosition: [1.02, 0.52, 2.75],
    },
  ],
  nodeAliases: {
    root: ['TruckRoot', 'RootNode'],
    chassis: ['Chassis', 'Frame'],
    cabin: ['Cabin', 'Cab'],
    cargo: ['CargoBody', 'Cargo', 'Bed'],
    interior: ['Interior', 'CabinInterior'],
    steeringWheel: ['SteeringWheel', 'Steering_Wheel', 'steering', 'volant', 'wheel_steer'],
    frontLeftWheel: ['FrontLeftWheel', 'Wheel_FL', 'FL_Wheel'],
    frontRightWheel: ['FrontRightWheel', 'Wheel_FR', 'FR_Wheel'],
    middleLeftWheel: ['MiddleLeftWheel', 'Wheel_ML', 'ML_Wheel'],
    middleRightWheel: ['MiddleRightWheel', 'Wheel_MR', 'MR_Wheel'],
    rearLeftWheel: ['RearLeftWheel', 'Wheel_RL', 'RL_Wheel'],
    rearRightWheel: ['RearRightWheel', 'Wheel_RR', 'RR_Wheel'],
    headlights: ['Headlights'],
    brakeLights: ['BrakeLights', 'TailLights'],
    indicators: ['Indicators', 'TurnSignals'],
    mirrors: ['Mirrors'],
    exhaust: ['Exhaust'],
    cameraAnchors: ['CameraAnchors'],
  },
  cameraAnchors: {
    cockpit: [0.58, 2.42, -2.18],
    cockpitLook: [0.58, 2.34, -26.0],
    chase: [0.0, 4.45, 13.8],
    chaseLook: [0.0, 2.35, -18.0],
    hood: [0.0, 2.48, -3.15],
    hoodLook: [0.0, 2.28, -26.0],
    front: [4.2, 2.25, -7.8],
    frontLook: [0.0, 1.85, -1.5],
    side: [6.4, 2.15, 0.3],
    sideLook: [0.0, 1.8, 0.2],
    reverse: [0.0, 3.65, 4.35],
    reverseLook: [0.0, 0.55, 12.5],
  },
};

export function resolveTruckLodForQuality(preset: QualityPreset): TruckLodTier {
  if (preset === 'LOW') return 'LOW';
  if (preset === 'MEDIUM') return 'MEDIUM';
  return 'HIGH';
}
