/**
 * Centralized, fully configurable gameplay tuning for the fictional Shivalik 1618 6x4 truck.
 * All values are game-balance numbers, not real vehicle data.
 * Truck-local frame: forward = -Z, right = +X, up = +Y. Body origin sits `rideHeightM` above flat ground.
 */

export type TruckSurface = 'asphalt' | 'gravel' | 'grass' | 'dirt' | 'rock';

export interface SurfaceProperties {
  /** Peak tyre friction coefficient. */
  grip: number;
  /** Rolling resistance coefficient. */
  rolling: number;
  /** Lateral stiffness multiplier (1 = firm). */
  lateral: number;
}

/** `wetness` and `snowDepth` multipliers are reserved for the future weather phase. */
export const SURFACE_PROPERTIES: Record<TruckSurface, SurfaceProperties> = {
  asphalt: { grip: 1.05, rolling: 0.012, lateral: 1.0 },
  gravel: { grip: 0.72, rolling: 0.04, lateral: 0.8 },
  grass: { grip: 0.58, rolling: 0.06, lateral: 0.7 },
  dirt: { grip: 0.68, rolling: 0.045, lateral: 0.75 },
  rock: { grip: 0.88, rolling: 0.03, lateral: 0.9 },
};

export type CargoPresetId = 'empty' | 'light' | 'medium' | 'heavy';

export interface CargoPreset {
  id: CargoPresetId;
  label: string;
  massKg: number;
  /** Cargo centre of mass height above ground (m). */
  comHeightM: number;
  /** Multiplier on fuel burn from extra mass (beyond the mass term). */
  fuelFactor: number;
}

export const CARGO_PRESETS: Record<CargoPresetId, CargoPreset> = {
  empty: { id: 'empty', label: 'Empty', massKg: 0, comHeightM: 2.0, fuelFactor: 1.0 },
  light: { id: 'light', label: 'Light', massKg: 2500, comHeightM: 2.0, fuelFactor: 1.05 },
  medium: { id: 'medium', label: 'Medium', massKg: 5500, comHeightM: 2.05, fuelFactor: 1.1 },
  heavy: { id: 'heavy', label: 'Heavy', massKg: 9000, comHeightM: 2.1, fuelFactor: 1.18 },
};

export type TransmissionMode = 'automatic' | 'manual';

export interface WheelMountConfig {
  id: 'frontLeft' | 'frontRight' | 'middleLeft' | 'middleRight' | 'rearLeft' | 'rearRight';
  /** Attach point in body-local space (top of suspension). */
  attach: [number, number, number];
  steered: boolean;
  driven: boolean;
}

export interface EngineConfig {
  idleRpm: number;
  maxRpm: number;
  stallRpm: number;
  /** [rpm, torque Nm] control points, ascending rpm. */
  torqueCurve: Array<[number, number]>;
  /** Maximum power cap in watts (keeps launches heavy). */
  maxPowerW: number;
  inertia: number;
  throttleResponse: number;
  engineBrakeNm: number;
  fuelIdleLph: number;
  fuelFullLph: number;
}

export interface TransmissionConfig {
  forwardRatios: number[];
  reverseRatio: number;
  finalDrive: number;
  efficiency: number;
  shiftDelayS: number;
  upshiftRpm: number;
  downshiftRpm: number;
}

export interface SuspensionConfig {
  /** Full-extension distance from the attach point to the hub (m). */
  maxLengthM: number;
  /** Reference sag of the EMPTY truck used to derive spring rate (m). */
  referenceSagM: number;
  dampingRatio: number;
  reboundRatio: number;
  bumpStopStiffnessMul: number;
}

export interface SteeringConfig {
  maxAngleRad: number;
  minAngleRad: number;
  wheelbaseM: number;
  /** Steering angle is limited so lateral acceleration stays below this value (m/s^2). */
  maxLateralAccelMs2: number;
  rateRadPerS: number;
  returnRateRadPerS: number;
}

export interface BrakeConfig {
  serviceForceN: number;
  handbrakeForceN: number;
  absSlipLimit: number;
  hillHoldSeconds: number;
}

export interface FuelConfig {
  tankLiters: number;
  startLiters: number;
  lowFuelFraction: number;
  dieselDensityKgPerL: number;
}

export interface DamageConfig {
  /** Impact speed (m/s) below which nothing is damaged. */
  minImpactMs: number;
  vehicleScale: number;
  engineScale: number;
  cargoScale: number;
}

export interface TruckPhysicsConfig {
  wheelRadiusM: number;
  emptyMassKg: number;
  rideHeightM: number;
  comHeightEmptyM: number;
  /** Body inertia about local [pitch(X), yaw(Y), roll(Z)] for the EMPTY truck. */
  emptyInertia: [number, number, number];
  chassisHalfExtents: [number, number, number];
  upperHalfExtents: [number, number, number];
  upperOffset: [number, number, number];
  linearDamping: number;
  angularDamping: number;
  maxAngularSpeed: number;
  dragCoefficientArea: number;
  lateralGrip: number;
  /** Lateral force cap (in g of wheel load) while traction assist is on; keeps the truck from tipping. */
  assistLateralLimitG: number;
  wheels: WheelMountConfig[];
  engine: EngineConfig;
  transmission: TransmissionConfig;
  suspension: SuspensionConfig;
  steering: SteeringConfig;
  brakes: BrakeConfig;
  fuel: FuelConfig;
  damage: DamageConfig;
}

export const DEFAULT_TRUCK_PHYSICS_CONFIG: TruckPhysicsConfig = {
  wheelRadiusM: 0.52,
  emptyMassKg: 6800,
  rideHeightM: 1.02,
  comHeightEmptyM: 1.3,
  emptyInertia: [52000, 60000, 17000],
  chassisHalfExtents: [1.15, 0.5, 4.05],
  upperHalfExtents: [1.1, 1.0, 3.7],
  upperOffset: [0, 1.7, 0.2],
  linearDamping: 0.02,
  angularDamping: 0.9,
  maxAngularSpeed: 2.2,
  dragCoefficientArea: 4.1,
  lateralGrip: 0.7,
  assistLateralLimitG: 0.62,
  wheels: [
    { id: 'frontLeft', attach: [-1.06, 0.05, -2.55], steered: true, driven: false },
    { id: 'frontRight', attach: [1.06, 0.05, -2.55], steered: true, driven: false },
    { id: 'middleLeft', attach: [-1.02, 0.05, 1.35], steered: false, driven: true },
    { id: 'middleRight', attach: [1.02, 0.05, 1.35], steered: false, driven: true },
    { id: 'rearLeft', attach: [-1.02, 0.05, 2.75], steered: false, driven: true },
    { id: 'rearRight', attach: [1.02, 0.05, 2.75], steered: false, driven: true },
  ],
  engine: {
    idleRpm: 750,
    maxRpm: 2500,
    stallRpm: 380,
    torqueCurve: [
      [600, 330],
      [900, 450],
      [1200, 560],
      [1500, 560],
      [1900, 500],
      [2300, 400],
      [2500, 280],
    ],
    maxPowerW: 135000,
    inertia: 2.4,
    throttleResponse: 5.5,
    engineBrakeNm: 150,
    fuelIdleLph: 2.2,
    fuelFullLph: 42,
  },
  transmission: {
    forwardRatios: [4.8, 3.0, 1.95, 1.35, 1.0, 0.76],
    reverseRatio: 5.2,
    finalDrive: 5.2,
    efficiency: 0.9,
    shiftDelayS: 0.55,
    upshiftRpm: 2150,
    downshiftRpm: 1050,
  },
  suspension: {
    maxLengthM: 0.7,
    referenceSagM: 0.15,
    dampingRatio: 0.38,
    reboundRatio: 0.55,
    bumpStopStiffnessMul: 3.5,
  },
  steering: {
    maxAngleRad: 0.52,
    minAngleRad: 0.05,
    wheelbaseM: 4.6,
    maxLateralAccelMs2: 5.0,
    rateRadPerS: 0.9,
    returnRateRadPerS: 1.3,
  },
  brakes: {
    serviceForceN: 62000,
    handbrakeForceN: 42000,
    absSlipLimit: 0.2,
    hillHoldSeconds: 1.4,
  },
  fuel: {
    tankLiters: 300,
    startLiters: 240,
    lowFuelFraction: 0.15,
    dieselDensityKgPerL: 0.84,
  },
  damage: {
    minImpactMs: 1.5,
    vehicleScale: 2.2,
    engineScale: 1.2,
    cargoScale: 2.8,
  },
};

export interface TruckDrivingOptions {
  transmission: TransmissionMode;
  stallEnabled: boolean;
  fuelEnabled: boolean;
  damageEnabled: boolean;
  /** Keeps the truck from rolling back after a hill stop for a short time. */
  hillStartAssist: boolean;
  absAssist: boolean;
  tractionAssist: boolean;
}

export const DEFAULT_DRIVING_OPTIONS: TruckDrivingOptions = {
  transmission: 'automatic',
  stallEnabled: false,
  fuelEnabled: true,
  damageEnabled: true,
  hillStartAssist: true,
  absAssist: true,
  tractionAssist: true,
};
