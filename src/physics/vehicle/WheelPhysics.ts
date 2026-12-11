import { clamp } from '@utils/math';
import {
  SURFACE_PROPERTIES,
  type SurfaceProperties,
  type TruckSurface,
} from './VehiclePhysicsConfig';

export interface TyreForceInput {
  loadN: number;
  surface: TruckSurface;
  vLong: number;
  vLat: number;
  driveForceN: number;
  brakeForceN: number;
  handbrakeForceN: number;
  effectiveMassKg: number;
  dt: number;
  lateralGain: number;
  absEnabled: boolean;
  absLimit: number;
  /** Cap on lateral force in multiples of wheel load (rollover protection). <= 0 disables. */
  lateralCapG: number;
  /** Weather hook: multiplies grip (1 = dry). Reserved for rain/snow phases. */
  gripMultiplier: number;
}

export interface TyreForceOutput {
  fx: number;
  fy: number;
  locked: boolean;
  gripUsed: number;
}

export function createTyreForceOutput(): TyreForceOutput {
  return { fx: 0, fy: 0, locked: false, gripUsed: 0 };
}

/** Per-wheel combined longitudinal/lateral tyre model using a friction circle. */
export function computeTyreForce(inp: TyreForceInput, out: TyreForceOutput): TyreForceOutput {
  const props: SurfaceProperties = SURFACE_PROPERTIES[inp.surface];
  const mu = props.grip * inp.gripMultiplier;
  const fMaxBase = Math.max(0, mu * inp.loadN);

  // Brakes: oppose rolling direction, never reverse the velocity within a step.
  const stopForce = (Math.abs(inp.vLong) * inp.effectiveMassKg) / Math.max(inp.dt, 1e-4);
  let brakeRequest = inp.brakeForceN + inp.handbrakeForceN;
  let locked = false;
  if (brakeRequest > fMaxBase * 1.02) {
    if (inp.absEnabled) {
      brakeRequest = fMaxBase * inp.absLimit;
    } else {
      locked = true;
    }
  }
  const brakeMag = Math.min(brakeRequest, stopForce);
  const brakeFx = -Math.sign(inp.vLong) * brakeMag;

  const rolling = -props.rolling * inp.loadN * clamp(inp.vLong / 0.6, -1, 1);

  let fx = inp.driveForceN + brakeFx + rolling;
  const fMax = locked ? fMaxBase * 0.78 : fMaxBase;
  if (Math.abs(fx) > fMax) {
    fx = Math.sign(fx) * fMax;
  }

  let fyDesired =
    (-inp.vLat * inp.effectiveMassKg * inp.lateralGain * props.lateral) / Math.max(inp.dt, 1e-4);
  const lateralBudget = Math.sqrt(Math.max(fMax * fMax - fx * fx, (0.2 * fMax) ** 2));
  const lockedScale = locked ? 0.35 : 1;
  let fyLimit = lateralBudget * lockedScale;
  if (inp.lateralCapG > 0) {
    fyLimit = Math.min(fyLimit, inp.lateralCapG * inp.loadN * lockedScale);
  }
  fyDesired = clamp(fyDesired, -fyLimit, fyLimit);

  out.fx = fx;
  out.fy = fyDesired;
  out.locked = locked;
  out.gripUsed = fMaxBase > 1 ? clamp(Math.hypot(fx, fyDesired) / fMaxBase, 0, 1.5) : 0;
  return out;
}
