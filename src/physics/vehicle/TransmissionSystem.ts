import { clamp } from '@utils/math';
import type { TransmissionConfig, TransmissionMode } from './VehiclePhysicsConfig';

/** Gear index: -1 reverse, 0 neutral, 1..N forward. */
export type GearIndex = number;

export class TransmissionSystem {
  public mode: TransmissionMode = 'automatic';
  public gear: GearIndex = 1;
  /** Gear we are shifting into (equals `gear` when not shifting). */
  public pendingGear: GearIndex = 1;
  public shiftTimerS = 0;

  private readonly cfg: TransmissionConfig;

  constructor(config: TransmissionConfig) {
    this.cfg = config;
  }

  public get topGear(): number {
    return this.cfg.forwardRatios.length;
  }

  public isShifting(): boolean {
    return this.shiftTimerS > 0;
  }

  /** Gear the driver is in or shifting into (reverse intent is visible immediately). */
  public getTargetGear(): GearIndex {
    return this.shiftTimerS > 0 ? this.pendingGear : this.gear;
  }

  /** Ratio from engine to wheel (including final drive). Reverse is negative. Neutral is 0. */
  public getTotalRatio(): number {
    if (this.shiftTimerS > 0 || this.gear === 0) return 0;
    return this.getRatioForGear(this.gear);
  }

  public getRatioForGear(gear: GearIndex): number {
    if (gear === 0) return 0;
    if (gear < 0) return -this.cfg.reverseRatio * this.cfg.finalDrive;
    const r = this.cfg.forwardRatios[clamp(gear, 1, this.topGear) - 1] ?? 1;
    return r * this.cfg.finalDrive;
  }

  public getEfficiency(): number {
    return this.cfg.efficiency;
  }

  public setMode(mode: TransmissionMode): void {
    this.mode = mode;
  }

  private requestShift(target: GearIndex, delayScale = 1): boolean {
    if (target === this.gear || this.shiftTimerS > 0) return false;
    this.pendingGear = target;
    this.shiftTimerS = this.cfg.shiftDelayS * delayScale;
    return true;
  }

  /** Manual: shift up one gear (R -> N -> 1 ... N). Returns false when invalid. */
  public shiftUp(speedMs: number): boolean {
    if (this.mode !== 'manual') return false;
    if (this.gear === -1) {
      return Math.abs(speedMs) < 1.0 ? this.requestShift(0, 0.5) : false;
    }
    if (this.gear === 0) return this.requestShift(1, 0.5);
    if (this.gear >= this.topGear) return false;
    return this.requestShift(this.gear + 1);
  }

  /** Manual: shift down one gear with RPM-over-rev protection. */
  public shiftDown(
    speedMs: number,
    wheelRpmFn: (gear: GearIndex) => number,
    maxRpm: number,
  ): boolean {
    if (this.mode !== 'manual') return false;
    if (this.gear === 1) return this.requestShift(0, 0.5);
    if (this.gear === 0) {
      return Math.abs(speedMs) < 1.0 ? this.requestShift(-1, 0.5) : false;
    }
    if (this.gear < 0) return false;
    const target = this.gear - 1;
    if (wheelRpmFn(target) > maxRpm * 0.98) return false;
    return this.requestShift(target);
  }

  /** Automatic selection from the drive direction intent. */
  public selectDirection(wantReverse: boolean, speedMs: number): void {
    if (this.mode !== 'automatic' || this.shiftTimerS > 0) return;
    if (wantReverse && this.gear >= 0 && Math.abs(speedMs) < 1.2) {
      this.requestShift(-1, 0.4);
    } else if (!wantReverse && this.gear <= 0 && Math.abs(speedMs) < 1.2) {
      this.requestShift(1, 0.4);
    }
  }

  public update(
    dt: number,
    engineRpm: number,
    throttle: number,
    forwardSpeedMs: number,
    wheelRpmFn: (gear: GearIndex) => number,
    maxRpm: number,
    canUpshift = true,
  ): void {
    if (this.shiftTimerS > 0) {
      this.shiftTimerS -= dt;
      if (this.shiftTimerS <= 0) {
        this.shiftTimerS = 0;
        this.gear = this.pendingGear;
      }
      return;
    }

    if (this.mode !== 'automatic' || this.gear <= 0) return;

    // Kick-down biases up-shift later under heavy throttle.
    const upRpm = this.cfg.upshiftRpm + throttle * 150;
    if (this.gear < this.topGear && engineRpm > upRpm && forwardSpeedMs > 1.5 && canUpshift) {
      const nextRpm = wheelRpmFn(this.gear + 1);
      if (nextRpm > this.cfg.downshiftRpm + 150) {
        this.requestShift(this.gear + 1);
        return;
      }
    }
    if (this.gear > 1 && engineRpm < this.cfg.downshiftRpm) {
      if (wheelRpmFn(this.gear - 1) < maxRpm * 0.92) {
        this.requestShift(this.gear - 1, 0.8);
      }
    }
  }

  public getLabel(): string {
    if (this.gear < 0) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  public reset(): void {
    this.gear = 1;
    this.pendingGear = 1;
    this.shiftTimerS = 0;
  }
}
