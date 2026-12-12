import type * as THREE from 'three';
import { TRAFFIC_SIM_CONSTANTS } from './TrafficConfig';
import type { TrafficPool } from './TrafficPool';
import type { TrafficVehicle } from './TrafficVehicle';

/**
 * Detects deadlocked or persistently blocked AI vehicles and cleanly recycles them
 * only when out of immediate player sight so visible popping never occurs.
 */
export class TrafficRecovery {
  private readonly pool: TrafficPool;
  private recoveryCount = 0;
  private lastRecoveryAtS = -999;

  constructor(pool: TrafficPool) {
    this.pool = pool;
  }

  public getRecoveryCount(): number {
    return this.recoveryCount;
  }

  public checkAndRecover(params: {
    elapsedS: number;
    activeVehicles: TrafficVehicle[];
    playerPos: THREE.Vector3;
  }): number {
    if (params.elapsedS - this.lastRecoveryAtS < TRAFFIC_SIM_CONSTANTS.recoveryCooldownS) {
      return 0;
    }

    let recovered = 0;
    for (let i = params.activeVehicles.length - 1; i >= 0; i--) {
      const v = params.activeVehicles[i]!;
      if (v.getState() !== 'BLOCKED') continue;
      const dist = v.position.distanceTo(params.playerPos);
      // Only recycle blocked vehicles safely outside immediate close-up view
      if (dist > 85) {
        v.stateMachine.triggerRecovery();
        this.pool.release(v);
        params.activeVehicles.splice(i, 1);
        this.recoveryCount++;
        recovered++;
        this.lastRecoveryAtS = params.elapsedS;
      }
    }
    return recovered;
  }
}
