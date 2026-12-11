import type { BrakeConfig } from './VehiclePhysicsConfig';

export interface BrakeCommand {
  serviceForceN: number;
  handbrakeForceN: number;
  hillHoldActive: boolean;
}

/** Service brake, handbrake, hill-start hold and ABS-style assistance. */
export class BrakingSystem {
  public hillHoldTimerS = 0;
  private readonly cfg: BrakeConfig;
  public readonly command: BrakeCommand = {
    serviceForceN: 0,
    handbrakeForceN: 0,
    hillHoldActive: false,
  };

  constructor(config: BrakeConfig) {
    this.cfg = config;
  }

  public update(
    dt: number,
    serviceInput: number,
    handbrake: boolean,
    throttle: number,
    speedMs: number,
    hillAssist: boolean,
  ): BrakeCommand {
    const stationary = Math.abs(speedMs) < 0.6;
    if (hillAssist && stationary && serviceInput > 0.2) {
      this.hillHoldTimerS = this.cfg.hillHoldSeconds;
    } else if (this.hillHoldTimerS > 0) {
      this.hillHoldTimerS = Math.max(0, this.hillHoldTimerS - dt);
    }
    // Driver pulling away cancels the hold.
    if (throttle > 0.15) {
      this.hillHoldTimerS = 0;
    }

    const hold = hillAssist && this.hillHoldTimerS > 0 && serviceInput < 0.05 && stationary;
    // Progressive pedal response avoids instant stops.
    const pedal = serviceInput * serviceInput * 0.35 + serviceInput * 0.65;
    this.command.serviceForceN = Math.max(
      pedal * this.cfg.serviceForceN,
      hold ? this.cfg.serviceForceN * 0.7 : 0,
    );
    this.command.handbrakeForceN = handbrake ? this.cfg.handbrakeForceN : 0;
    this.command.hillHoldActive = hold;
    return this.command;
  }

  public getAbsLimit(): number {
    return 1 - this.cfg.absSlipLimit * 0.4;
  }

  public reset(): void {
    this.hillHoldTimerS = 0;
    this.command.serviceForceN = 0;
    this.command.handbrakeForceN = 0;
    this.command.hillHoldActive = false;
  }
}
