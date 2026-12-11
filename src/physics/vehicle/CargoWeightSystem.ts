import { clamp } from '@utils/math';
import type { CargoPreset, CargoPresetId, TruckPhysicsConfig } from './VehiclePhysicsConfig';
import { CARGO_PRESETS } from './VehiclePhysicsConfig';

export interface MassProperties {
  totalMassKg: number;
  /** Body-local centre of mass. */
  com: [number, number, number];
  /** Principal inertia about local [X(pitch), Y(yaw), Z(roll)]. */
  inertia: [number, number, number];
}

/** Cargo load presets and the mass/COM/inertia they imply. Visible truck size never changes. */
export class CargoWeightSystem {
  private preset: CargoPreset = CARGO_PRESETS.empty;
  private conditionPct = 100;

  private readonly cfg: TruckPhysicsConfig;

  constructor(config: TruckPhysicsConfig) {
    this.cfg = config;
  }

  public getPreset(): CargoPreset {
    return this.preset;
  }

  public setPreset(id: CargoPresetId): CargoPreset {
    this.preset = CARGO_PRESETS[id];
    return this.preset;
  }

  public getCargoMassKg(): number {
    return this.preset.massKg;
  }

  public getTotalMassKg(): number {
    return this.cfg.emptyMassKg + this.preset.massKg;
  }

  public getCargoConditionPct(): number {
    return this.conditionPct;
  }

  public damageCargo(pct: number): void {
    this.conditionPct = clamp(this.conditionPct - pct, 0, 100);
  }

  public resetCondition(): void {
    this.conditionPct = 100;
  }

  public computeMassProperties(): MassProperties {
    const empty = this.cfg.emptyMassKg;
    const cargo = this.preset.massKg;
    const total = empty + cargo;
    const comGround = (empty * this.cfg.comHeightEmptyM + cargo * this.preset.comHeightM) / total;
    const scale = total / empty;
    const [ix, iy, iz] = this.cfg.emptyInertia;
    return {
      totalMassKg: total,
      com: [0, comGround - this.cfg.rideHeightM, -0.1],
      // Cargo sits high on the deck, so roll inertia grows faster than linear scaling.
      inertia: [ix * scale, iy * scale, iz * scale * (1 + 0.35 * (cargo / Math.max(1, empty)))],
    };
  }
}
