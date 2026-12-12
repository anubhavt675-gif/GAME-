import { TRAFFIC_SIM_CONSTANTS } from './TrafficConfig';
import type { TrafficAIState } from './TrafficTypes';

/**
 * Hysteresis-guarded AI vehicle state machine preventing rapid oscillation between
 * cruising, following, braking, stopped, and blocked recovery states.
 */
export class TrafficStateMachine {
  private state: TrafficAIState = 'SPAWNING';
  private timeInStateS = 0;
  private stoppedDurationS = 0;

  public getState(): TrafficAIState {
    return this.state;
  }

  public getStoppedDurationS(): number {
    return this.stoppedDurationS;
  }

  public reset(initial: TrafficAIState = 'SPAWNING'): void {
    this.state = initial;
    this.timeInStateS = 0;
    this.stoppedDurationS = 0;
  }

  public update(params: {
    dt: number;
    speedMs: number;
    targetSpeedMs: number;
    hasLeadVehicle: boolean;
    leadGapM: number;
    minGapM: number;
    despawning: boolean;
  }): TrafficAIState {
    this.timeInStateS += params.dt;

    if (params.despawning) {
      this.transition('DESPAWNING');
      return this.state;
    }

    if (this.state === 'SPAWNING') {
      if (this.timeInStateS >= 0.35) {
        this.transition('CRUISING');
      }
      return this.state;
    }

    if (this.state === 'RECOVERING') {
      if (this.timeInStateS >= 0.8) {
        this.stoppedDurationS = 0;
        this.transition('CRUISING');
      }
      return this.state;
    }

    const isStopped = params.speedMs < 0.35;
    if (isStopped) {
      this.stoppedDurationS += params.dt;
    } else {
      this.stoppedDurationS = Math.max(0, this.stoppedDurationS - params.dt * 2);
    }

    if (this.stoppedDurationS >= TRAFFIC_SIM_CONSTANTS.blockedThresholdS) {
      this.transition('BLOCKED');
      return this.state;
    }

    if (isStopped && params.targetSpeedMs < 0.8) {
      this.transition('STOPPED');
    } else if (params.hasLeadVehicle && params.leadGapM < params.minGapM * 1.45) {
      if (params.targetSpeedMs < params.speedMs - 1.4) {
        this.transition('SLOWING');
      } else {
        this.transition('FOLLOWING');
      }
    } else if (params.targetSpeedMs < params.speedMs - 1.8) {
      this.transition('SLOWING');
    } else {
      this.transition('CRUISING');
    }

    return this.state;
  }

  public triggerRecovery(): void {
    this.transition('RECOVERING');
  }

  private transition(next: TrafficAIState): void {
    if (this.state === next) return;
    this.state = next;
    this.timeInStateS = 0;
  }
}
