import type * as THREE from 'three';

export type WiperSpeedMode = 'off' | 'intermittent' | 'slow' | 'fast';

const PARK_ANGLE_RAD = -1.36;
const SWEEP_SPAN_RAD = 1.48;
const INTERMITTENT_PAUSE_S = 2.4;

/**
 * Animates twin front windshield wiper pivots across 4 states:
 * Off -> Intermittent -> Normal (slow) -> Fast.
 * Keeps parked blades tucked cleanly near lower windshield cowl (`-1.36 rad`).
 */
export class WiperAnimator {
  private wiperLeft: THREE.Object3D | null = null;
  private wiperRight: THREE.Object3D | null = null;
  private mode: WiperSpeedMode = 'off';
  private phase = 0;
  private intermittentWaitS = 0;
  private currentAngleRad = PARK_ANGLE_RAD;
  private prevAngleRad = PARK_ANGLE_RAD;

  public bind(left: THREE.Object3D | null, right: THREE.Object3D | null): void {
    this.wiperLeft = left;
    this.wiperRight = right;
    this.applyAngle(this.currentAngleRad);
  }

  public setMode(mode: WiperSpeedMode): void {
    this.mode = mode;
    if (mode === 'intermittent') {
      this.intermittentWaitS = 0;
    }
  }

  public getMode(): WiperSpeedMode {
    return this.mode;
  }

  public cycleMode(): WiperSpeedMode {
    if (this.mode === 'off') {
      this.mode = 'intermittent';
      this.intermittentWaitS = 0;
    } else if (this.mode === 'intermittent') {
      this.mode = 'slow';
    } else if (this.mode === 'slow') {
      this.mode = 'fast';
    } else {
      this.mode = 'off';
    }
    return this.mode;
  }

  public update(dt: number): void {
    this.prevAngleRad = this.currentAngleRad;

    if (this.mode === 'fast' || this.mode === 'slow') {
      const speedHz = this.mode === 'fast' ? 5.2 : 2.9;
      this.phase += dt * speedHz;
      const norm = 0.5 - 0.5 * Math.cos(this.phase);
      this.currentAngleRad = PARK_ANGLE_RAD + norm * SWEEP_SPAN_RAD;
    } else if (this.mode === 'intermittent') {
      if (this.intermittentWaitS > 0) {
        this.intermittentWaitS = Math.max(0, this.intermittentWaitS - dt);
        this.currentAngleRad = PARK_ANGLE_RAD;
        this.phase = 0;
      } else {
        this.phase += dt * 3.1;
        if (this.phase >= Math.PI * 2) {
          this.phase = 0;
          this.intermittentWaitS = INTERMITTENT_PAUSE_S;
          this.currentAngleRad = PARK_ANGLE_RAD;
        } else {
          const norm = 0.5 - 0.5 * Math.cos(this.phase);
          this.currentAngleRad = PARK_ANGLE_RAD + norm * SWEEP_SPAN_RAD;
        }
      }
    } else if (this.currentAngleRad > PARK_ANGLE_RAD + 0.01) {
      this.phase += dt * 3.6;
      const norm = 0.5 - 0.5 * Math.cos(this.phase);
      this.currentAngleRad = PARK_ANGLE_RAD + norm * SWEEP_SPAN_RAD;
      if (this.currentAngleRad <= PARK_ANGLE_RAD + 0.02) {
        this.currentAngleRad = PARK_ANGLE_RAD;
        this.phase = 0;
      }
    } else {
      this.currentAngleRad = PARK_ANGLE_RAD;
      this.phase = 0;
    }

    this.applyAngle(this.currentAngleRad);
  }

  private applyAngle(angle: number): void {
    if (this.wiperLeft) {
      this.wiperLeft.rotation.z = angle;
    }
    if (this.wiperRight) {
      this.wiperRight.rotation.z = angle;
    }
  }

  public getCurrentAngleRad(): number {
    return this.currentAngleRad;
  }

  public getSweepNorm01(): number {
    return Math.max(0, Math.min(1, (this.currentAngleRad - PARK_ANGLE_RAD) / SWEEP_SPAN_RAD));
  }

  public isMoving(): boolean {
    return Math.abs(this.currentAngleRad - this.prevAngleRad) > 0.002;
  }

  public reset(): void {
    this.mode = 'off';
    this.phase = 0;
    this.intermittentWaitS = 0;
    this.currentAngleRad = PARK_ANGLE_RAD;
    this.prevAngleRad = PARK_ANGLE_RAD;
    this.applyAngle(this.currentAngleRad);
  }
}
