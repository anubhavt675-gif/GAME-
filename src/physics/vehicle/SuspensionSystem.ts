import type { SuspensionConfig } from './VehiclePhysicsConfig';

export interface WheelSuspensionState {
  grounded: boolean;
  /** Spring compression in metres, 0 = fully extended. */
  compressionM: number;
  prevCompressionM: number;
  /** Hub distance from the attach point (m). */
  hubDistM: number;
  loadN: number;
}

const GRAVITY = 9.81;

/** Independent raycast spring/damper per wheel. Force is derived from compression; mass changes sag naturally. */
export class SuspensionSystem {
  public readonly wheels: WheelSuspensionState[] = [];
  public readonly springRateNPerM: number;
  /** Hub distance when the EMPTY truck sits at rest; used as the visual neutral pose. */
  public readonly restHubDistM: number;

  private readonly cfg: SuspensionConfig;

  constructor(config: SuspensionConfig, emptyMassKg: number, wheelCount: number) {
    this.cfg = config;
    this.springRateNPerM = (emptyMassKg * GRAVITY) / (wheelCount * config.referenceSagM);
    this.restHubDistM = config.maxLengthM - config.referenceSagM;
    for (let i = 0; i < wheelCount; i++) {
      this.wheels.push({
        grounded: false,
        compressionM: 0,
        prevCompressionM: 0,
        hubDistM: config.maxLengthM,
        loadN: 0,
      });
    }
  }

  public get maxLengthM(): number {
    return this.cfg.maxLengthM;
  }

  public markAirborne(index: number): void {
    const w = this.wheels[index];
    if (!w) return;
    w.grounded = false;
    w.loadN = 0;
    w.prevCompressionM = 0;
    // Relax toward full extension for visuals.
    w.compressionM *= 0.85;
    w.hubDistM = this.cfg.maxLengthM - w.compressionM;
  }

  /**
   * @param rayHitDistM distance from the attach point to the ground along the suspension axis.
   * @param wheelRadiusM tyre radius.
   * @param cornerMassKg sprung mass share for damping scale.
   * @returns normal load in newtons (>= 0).
   */
  public solve(
    index: number,
    rayHitDistM: number,
    wheelRadiusM: number,
    cornerMassKg: number,
    dt: number,
  ): number {
    const w = this.wheels[index];
    if (!w) return 0;

    const hubDist = rayHitDistM - wheelRadiusM;
    const compression = Math.min(Math.max(this.cfg.maxLengthM - hubDist, 0), this.cfg.maxLengthM);
    const wasGrounded = w.grounded;
    const prev = wasGrounded ? w.compressionM : compression;
    const compressionVel = (compression - prev) / Math.max(dt, 1e-4);

    const k = this.springRateNPerM;
    const critical = 2 * Math.sqrt(k * Math.max(cornerMassKg, 1));
    const damp =
      compressionVel > 0 ? this.cfg.dampingRatio * critical : this.cfg.reboundRatio * critical;

    let force = k * compression + damp * compressionVel;

    const bumpStart = this.cfg.maxLengthM * 0.82;
    const bumpPenetration = compression - bumpStart + Math.max(0, -hubDist);
    if (bumpPenetration > 0) {
      force += k * this.cfg.bumpStopStiffnessMul * bumpPenetration;
    }
    force = Math.max(0, force);

    w.prevCompressionM = prev;
    w.compressionM = compression;
    w.hubDistM = Math.max(hubDist, 0);
    w.grounded = true;
    w.loadN = force;
    return force;
  }
}
