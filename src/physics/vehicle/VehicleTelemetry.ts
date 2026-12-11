import type { TruckSurface } from './VehiclePhysicsConfig';

export interface VehicleTelemetrySnapshot {
  speedKmh: number;
  signedSpeedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number;
  gearLabel: string;
  transmissionMode: 'automatic' | 'manual';
  shifting: boolean;
  throttle: number;
  brake: number;
  steerInput: number;
  steerAngleDeg: number;
  handbrake: boolean;
  braking: boolean;
  reversing: boolean;
  engineRunning: boolean;
  engineStalled: boolean;
  engineLoad: number;
  engineTorqueNm: number;
  fuelLiters: number;
  fuelPct: number;
  fuelLow: boolean;
  fuelRateLph: number;
  cargoPreset: string;
  cargoKg: number;
  totalMassKg: number;
  vehicleConditionPct: number;
  engineConditionPct: number;
  cargoConditionPct: number;
  lastImpactMs: number;
  groundedWheels: number;
  grounded: boolean;
  /** Normalized compression 0..1 for [FL, FR, ML, MR, RL, RR]. */
  suspension: number[];
  slopeDeg: number;
  surface: TruckSurface;
  hillHoldActive: boolean;
  recoveryRequested: boolean;
}

export function createEmptyVehicleTelemetry(): VehicleTelemetrySnapshot {
  return {
    speedKmh: 0,
    signedSpeedKmh: 0,
    rpm: 0,
    maxRpm: 2500,
    gear: 0,
    gearLabel: 'N',
    transmissionMode: 'automatic',
    shifting: false,
    throttle: 0,
    brake: 0,
    steerInput: 0,
    steerAngleDeg: 0,
    handbrake: false,
    braking: false,
    reversing: false,
    engineRunning: false,
    engineStalled: false,
    engineLoad: 0,
    engineTorqueNm: 0,
    fuelLiters: 0,
    fuelPct: 100,
    fuelLow: false,
    fuelRateLph: 0,
    cargoPreset: 'empty',
    cargoKg: 0,
    totalMassKg: 0,
    vehicleConditionPct: 100,
    engineConditionPct: 100,
    cargoConditionPct: 100,
    lastImpactMs: 0,
    groundedWheels: 0,
    grounded: false,
    suspension: [0, 0, 0, 0, 0, 0],
    slopeDeg: 0,
    surface: 'asphalt',
    hillHoldActive: false,
    recoveryRequested: false,
  };
}

/** Central, allocation-free vehicle telemetry store. Physics writes every step; consumers sample at their own rate. */
export class VehicleTelemetry {
  public readonly live: VehicleTelemetrySnapshot = createEmptyVehicleTelemetry();

  /** Returns an independent copy that is safe to hand to React state. */
  public snapshot(): VehicleTelemetrySnapshot {
    return { ...this.live, suspension: this.live.suspension.slice() };
  }
}
