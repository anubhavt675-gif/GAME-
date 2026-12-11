import { clamp } from '@utils/math';

/** Stability helpers: angular-rate limiting and unstable-state detection (flip, fall-out-of-world, NaN). */
export class TractionSystem {
  public enabled = true;
  private unstableTimerS = 0;
  private readonly maxAngularSpeed: number;

  constructor(maxAngularSpeed: number) {
    this.maxAngularSpeed = maxAngularSpeed;
  }

  /** Scales an angular velocity vector down in place if above the limit. Returns true when clamped. */
  public clampAngularVelocity(av: { x: number; y: number; z: number }): boolean {
    const mag = Math.hypot(av.x, av.y, av.z);
    if (!this.enabled || mag <= this.maxAngularSpeed || mag < 1e-6) return false;
    const s = this.maxAngularSpeed / mag;
    av.x *= s;
    av.y *= s;
    av.z *= s;
    return true;
  }

  /** Returns true once the vehicle should be recovered to a valid checkpoint. */
  public detectUnstable(
    dt: number,
    upY: number,
    posY: number,
    speedMs: number,
    finite: boolean,
    groundedWheels: number,
  ): boolean {
    if (!finite || posY < -200 || speedMs > 90) return true;
    const flipped = upY < 0.3 && groundedWheels < 3;
    this.unstableTimerS = flipped
      ? this.unstableTimerS + dt
      : Math.max(0, this.unstableTimerS - dt * 2);
    return this.unstableTimerS > 2.5;
  }

  public uprightFactor(upY: number): number {
    return clamp(upY, 0, 1);
  }

  public reset(): void {
    this.unstableTimerS = 0;
  }
}
