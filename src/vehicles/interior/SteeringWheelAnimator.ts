import * as THREE from 'three';
import { clamp } from '@utils/math';

/**
 * Animates the interior RHD steering wheel synchronized with the actual simulated front wheel steering angle.
 */
export class SteeringWheelAnimator {
  private node: THREE.Object3D | null = null;
  private readonly baseQuat = new THREE.Quaternion();
  private readonly spinAxis = new THREE.Vector3(0, 0, 1);
  private readonly spinQuat = new THREE.Quaternion();
  private readonly maxSteerRad: number;
  private currentAngleRad = 0;

  constructor(maxSteerRad = 0.52) {
    this.maxSteerRad = maxSteerRad;
  }

  public bind(node: THREE.Object3D | null): void {
    this.node = node;
    if (node) {
      this.baseQuat.copy(node.quaternion);
    }
  }

  public update(steerAngleRad: number): void {
    if (!this.node) return;
    const normalized = clamp(steerAngleRad / this.maxSteerRad, -1, 1);
    this.currentAngleRad = normalized * (Math.PI * 2.1);
    this.spinQuat.setFromAxisAngle(this.spinAxis, this.currentAngleRad);
    this.node.quaternion.copy(this.baseQuat).multiply(this.spinQuat);
  }

  public getWheelTurnAngleRad(): number {
    return this.currentAngleRad;
  }

  public reset(): void {
    this.currentAngleRad = 0;
    if (this.node) {
      this.node.quaternion.copy(this.baseQuat);
    }
  }
}
