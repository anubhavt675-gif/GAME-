import { clamp, lerp } from '@utils/math';
import type { EngineConfig } from './VehiclePhysicsConfig';

/** Virtual diesel engine: torque curve, RPM dynamics, engine braking, optional stalling. */
export class EngineSimulation {
  public rpm = 0;
  public running = false;
  public stalled = false;
  /** Smoothed accelerator 0..1. */
  public throttle = 0;
  /** Engine load 0..1 (output torque / available torque). */
  public load = 0;
  public outputTorqueNm = 0;

  private readonly cfg: EngineConfig;
  private damageFactor = 1;

  constructor(config: EngineConfig) {
    this.cfg = config;
  }

  public setDamageFactor(factor: number): void {
    this.damageFactor = clamp(factor, 0.35, 1);
  }

  public start(): boolean {
    if (this.running) return false;
    this.running = true;
    this.stalled = false;
    this.rpm = Math.max(this.rpm, this.cfg.idleRpm * 0.55);
    return true;
  }

  public stop(): void {
    this.running = false;
  }

  public toggle(): boolean {
    if (this.running) {
      this.stop();
    } else {
      this.start();
    }
    return this.running;
  }

  public getTorqueAt(rpm: number): number {
    const curve = this.cfg.torqueCurve;
    const first = curve[0];
    const last = curve[curve.length - 1];
    if (!first || !last) return 0;
    if (rpm <= first[0]) return first[1] * (rpm / first[0]);
    if (rpm >= last[0]) return last[1] * clamp(1 - (rpm - last[0]) / 250, 0, 1);
    for (let i = 1; i < curve.length; i++) {
      const b = curve[i];
      const a = curve[i - 1];
      if (b && a && rpm <= b[0]) {
        return lerp(a[1], b[1], (rpm - a[0]) / (b[0] - a[0]));
      }
    }
    return last[1];
  }

  /**
   * @param drivenRpm RPM implied by the wheels through the current gear (0 when clutch open).
   * @param clutchEngaged true when torque is connected to the wheels.
   * @returns net torque at the engine flywheel (Nm), negative = engine braking.
   */
  public update(
    dt: number,
    throttleInput: number,
    drivenRpm: number,
    clutchEngaged: boolean,
    stallAllowed: boolean,
    fuelAvailable: boolean,
  ): number {
    const canRun = this.running && fuelAvailable;
    if (this.running && !fuelAvailable) {
      this.running = false;
    }

    const target = canRun ? clamp(throttleInput, 0, 1) : 0;
    this.throttle += (target - this.throttle) * clamp(this.cfg.throttleResponse * dt, 0, 1);

    if (!canRun) {
      // Engine off: RPM bleeds off, wheels drag the crank via compression braking when clutch is engaged.
      const dragged = clutchEngaged ? drivenRpm * 0.9 : 0;
      this.rpm += (dragged - this.rpm) * clamp(4 * dt, 0, 1);
      this.load = 0;
      this.outputTorqueNm = clutchEngaged
        ? -this.cfg.engineBrakeNm * 0.4 * clamp(this.rpm / 1500, 0, 1)
        : 0;
      return this.outputTorqueNm;
    }

    if (clutchEngaged) {
      const floor = this.cfg.idleRpm * (stallAllowed ? 0.0 : 1.0);
      const slipTarget = Math.max(drivenRpm, floor);
      this.rpm += (slipTarget - this.rpm) * clamp(12 * dt, 0, 1);
      if (stallAllowed && this.rpm < this.cfg.stallRpm) {
        this.stalled = true;
        this.running = false;
        this.throttle = 0;
        this.load = 0;
        this.outputTorqueNm = 0;
        return 0;
      }
    } else {
      const freeTarget = Math.max(
        this.cfg.idleRpm,
        this.cfg.idleRpm + this.throttle * (this.cfg.maxRpm - this.cfg.idleRpm),
      );
      this.rpm += (freeTarget - this.rpm) * clamp(this.cfg.throttleResponse * 0.9 * dt, 0, 1);
    }
    this.rpm = clamp(this.rpm, 0, this.cfg.maxRpm + 150);

    const available = this.getTorqueAt(Math.max(this.rpm, this.cfg.idleRpm)) * this.damageFactor;
    const limiter = this.rpm >= this.cfg.maxRpm ? 0 : 1;
    const omega = Math.max(this.rpm, this.cfg.idleRpm) * ((Math.PI * 2) / 60);
    const powerCapTorque = this.cfg.maxPowerW / omega;
    const driveTorque = Math.min(available, powerCapTorque) * this.throttle * limiter;

    // Engine braking when off-throttle and clutch engaged.
    const brake =
      clutchEngaged && this.throttle < 0.08
        ? -this.cfg.engineBrakeNm *
          clamp(this.rpm / this.cfg.maxRpm, 0, 1) *
          (1 - this.throttle * 10)
        : 0;

    this.outputTorqueNm = driveTorque + brake;
    this.load = available > 1 ? clamp(Math.max(driveTorque, 0) / available, 0, 1) : 0;
    return this.outputTorqueNm;
  }

  public getMaxRpm(): number {
    return this.cfg.maxRpm;
  }

  public getIdleRpm(): number {
    return this.cfg.idleRpm;
  }

  public reset(): void {
    this.rpm = this.running ? this.cfg.idleRpm : 0;
    this.throttle = 0;
    this.load = 0;
    this.outputTorqueNm = 0;
    this.stalled = false;
  }
}
