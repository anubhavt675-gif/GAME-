import { clamp } from '@utils/math';
import type { SteeringConfig } from './VehiclePhysicsConfig';

/** Speed-sensitive steering with rate limiting and return-to-center. Angle is a rotation about +Y (positive = left). */
export class SteeringSystem {
  public angleRad = 0;
  private readonly cfg: SteeringConfig;

  constructor(config: SteeringConfig) {
    this.cfg = config;
  }

  /** Maximum steering lock (rad, magnitude) allowed at the given speed. */
  public getLimitRad(speedMs: number): number {
    const v = Math.max(Math.abs(speedMs), 0.1);
    const kinematic = Math.atan((this.cfg.wheelbaseM * this.cfg.maxLateralAccelMs2) / (v * v));
    return clamp(kinematic, this.cfg.minAngleRad, this.cfg.maxAngleRad);
  }

  /** @param steerInput -1 (left) .. +1 (right), already smoothed by the input layer. */
  public update(dt: number, steerInput: number, speedMs: number): number {
    const limit = this.getLimitRad(speedMs);
    const target = -clamp(steerInput, -1, 1) * limit;
    const returning = Math.abs(target) < Math.abs(this.angleRad) || Math.abs(steerInput) < 0.02;
    const rate = (returning ? this.cfg.returnRateRadPerS : this.cfg.rateRadPerS) * dt;
    const delta = clamp(target - this.angleRad, -rate, rate);
    this.angleRad += delta;
    // Hard-clamp when speed rises and the limit shrinks.
    this.angleRad = clamp(this.angleRad, -limit, limit);
    return this.angleRad;
  }

  public reset(): void {
    this.angleRad = 0;
  }
}
