import type * as THREE from 'three';

export type WiperSpeedMode = 'off' | 'slow' | 'fast';

/**
 * Animates twin front windshield wiper pivots across a smooth harmonic arc.
 * Supports off / slow / fast sweep states ready for Phase 08 weather integration.
 */
export class WiperAnimator {
  private wiperLeft: THREE.Object3D | null = null;
  private wiperRight: THREE.Object3D | null = null;
  private mode: WiperSpeedMode = 'off';
  private phase = 0;
  private currentAngleRad = -0.35;

  public bind(left: THREE.Object3D | null, right: THREE.Object3D | null): void {
    this.wiperLeft = left;
    this.wiperRight = right;
    this.applyAngle(this.currentAngleRad);
  }

  public setMode(mode: WiperSpeedMode): void {
    this.mode = mode;
  }

  public getMode(): WiperSpeedMode {
    return this.mode;
  }

  public cycleMode(): WiperSpeedMode {
    if (this.mode === 'off') {
      this.mode = 'slow';
    } else if (this.mode === 'slow') {
      this.mode = 'fast';
    } else {
      this.mode = 'off';
    }
    return this.mode;
  }

  public update(dt: number): void {
    const speedHz = this.mode === 'fast' ? 5.2 : this.mode === 'slow' ? 2.8 : 0;

    if (speedHz > 0) {
      this.phase += dt * speedHz;
      // Smooth 0..1..0 arc across the windshield glass
      const norm = 0.5 - 0.5 * Math.cos(this.phase);
      this.currentAngleRad = -0.35 + norm * 1.15;
    } else if (this.currentAngleRad > -0.34) {
      // Return smoothly to parked rest position
      this.phase += dt * 3.4;
      const norm = 0.5 - 0.5 * Math.cos(this.phase);
      this.currentAngleRad = -0.35 + norm * 1.15;
      if (this.currentAngleRad <= -0.33) {
        this.currentAngleRad = -0.35;
        this.phase = 0;
      }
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

  public reset(): void {
    this.mode = 'off';
    this.phase = 0;
    this.currentAngleRad = -0.35;
    this.applyAngle(this.currentAngleRad);
  }
}
