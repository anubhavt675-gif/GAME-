import type { TouchControlKey } from '@/types/input';
import { clamp } from '@utils/math';

export class TouchController {
  private readonly activeControls: Record<TouchControlKey, boolean> = {
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
  };

  private analogSteer: number | null = null;
  private sensitivity = 1.0;

  public static isTouchSupported(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  public setSensitivity(sensitivity: number): void {
    this.sensitivity = clamp(sensitivity, 0.4, 2.0);
  }

  public getSensitivity(): number {
    return this.sensitivity;
  }

  public setControl(key: TouchControlKey, active: boolean): void {
    this.activeControls[key] = active;
  }

  public getControl(key: TouchControlKey): boolean {
    return this.activeControls[key];
  }

  /**
   * Optional proportional virtual steering wheel deflection in [-1, 1],
   * or null when the virtual wheel is released.
   */
  public setAnalogSteer(value: number | null): void {
    this.analogSteer = value === null ? null : clamp(value * this.sensitivity, -1, 1);
  }

  public getAnalogSteer(): number | null {
    return this.analogSteer;
  }

  public clear(): void {
    this.activeControls.throttle = false;
    this.activeControls.brake = false;
    this.activeControls.steerLeft = false;
    this.activeControls.steerRight = false;
    this.activeControls.handbrake = false;
    this.analogSteer = null;
  }
}
