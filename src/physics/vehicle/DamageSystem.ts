import { clamp } from '@utils/math';
import type { DamageConfig } from './VehiclePhysicsConfig';

/** Numeric-only gameplay damage. Condition values are percentages (100 = pristine). */
export class DamageSystem {
  public vehiclePct = 100;
  public enginePct = 100;
  public cargoPct = 100;
  public lastImpactMs = 0;
  public enabled = true;

  private readonly cfg: DamageConfig;

  constructor(config: DamageConfig) {
    this.cfg = config;
  }

  /**
   * @param impactMs sudden velocity change over one physics step (m/s).
   * @returns cargo damage in percent applied by this impact.
   */
  public registerImpact(impactMs: number, massRatio: number): number {
    if (!this.enabled || impactMs < this.cfg.minImpactMs) return 0;
    const excess = impactMs - this.cfg.minImpactMs;
    this.lastImpactMs = impactMs;
    const vehicleLoss = excess * this.cfg.vehicleScale;
    this.vehiclePct = clamp(this.vehiclePct - vehicleLoss, 0, 100);
    this.enginePct = clamp(this.enginePct - excess * this.cfg.engineScale, 0, 100);
    return excess * this.cfg.cargoScale * clamp(massRatio, 0.6, 1.6);
  }

  /** Engine torque multiplier (1 = pristine, 0.45 = badly damaged). */
  public getEnginePerformanceFactor(): number {
    return 0.45 + 0.55 * (this.enginePct / 100);
  }

  public repairAll(): void {
    this.vehiclePct = 100;
    this.enginePct = 100;
    this.cargoPct = 100;
    this.lastImpactMs = 0;
  }
}
