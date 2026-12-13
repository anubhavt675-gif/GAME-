import { clamp } from '@utils/math';
import type { FuelConfig } from './VehiclePhysicsConfig';

/** Lightweight diesel tank: idle + load-dependent burn, cargo-mass multiplier, low-fuel flag. */
export class FuelSystem {
  public liters: number;
  public consumptionEnabled = true;
  private readonly cfg: FuelConfig;
  private capacityScale = 1;
  private currentRateLph = 0;

  constructor(config: FuelConfig) {
    this.cfg = config;
    this.liters = config.startLiters;
  }

  public getCapacity(): number {
    return this.cfg.tankLiters * this.capacityScale;
  }

  public setCapacityScale(scale: number): void {
    const prevFrac = this.getFraction();
    this.capacityScale = Math.max(1, scale);
    this.liters = clamp(prevFrac * this.getCapacity(), 0, this.getCapacity());
  }

  public getFraction(): number {
    return clamp(this.liters / this.getCapacity(), 0, 1);
  }

  public isLow(): boolean {
    return this.getFraction() <= this.cfg.lowFuelFraction;
  }

  public hasFuel(): boolean {
    return !this.consumptionEnabled || this.liters > 0.01;
  }

  public getRateLph(): number {
    return this.currentRateLph;
  }

  public refill(): void {
    this.liters = this.getCapacity();
  }

  public setLiters(liters: number): void {
    this.liters = clamp(liters, 0, this.getCapacity());
  }

  public update(
    dt: number,
    engineRunning: boolean,
    load: number,
    throttle: number,
    idleLph: number,
    fullLph: number,
    massRatio: number,
    cargoFuelFactor: number,
  ): void {
    if (!engineRunning) {
      this.currentRateLph = 0;
      return;
    }
    const demand = clamp(load * 0.75 + throttle * 0.25, 0, 1);
    const base = idleLph + (fullLph - idleLph) * demand;
    this.currentRateLph = base * (0.85 + 0.15 * massRatio) * cargoFuelFactor;
    if (this.consumptionEnabled) {
      this.liters = Math.max(0, this.liters - (this.currentRateLph / 3600) * dt);
    }
  }
}
