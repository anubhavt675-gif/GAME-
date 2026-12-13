import * as THREE from 'three';
import { clamp, damp } from '@utils/math';
import type { CameraUpdateContext } from './CameraConfig';

const MAX_LOOK_YAW_RAD = THREE.MathUtils.degToRad(105);
const MAX_LOOK_PITCH_RAD = THREE.MathUtils.degToRad(32);
const MIN_LOOK_PITCH_RAD = THREE.MathUtils.degToRad(-28);
const BASE_DOWNWARD_PITCH_RAD = THREE.MathUtils.degToRad(-8.5);

/**
 * Rock-steady First-Person Right-Hand-Drive cockpit driver camera:
 * - Zero artificial high-frequency shake/vibration
 * - Ultra-smooth air-ride suspension filtering (eliminates physics-to-render jitter)
 * - Calibrated 16:9 framing for full windshield, unobstructed gauges, GPS, 3-spoke wheel & mirrors
 */
export class CockpitCamera {
  private lookYaw = 0;
  private lookPitch = 0;
  private targetLookYaw = 0;
  private targetLookPitch = 0;
  private idleTimerS = 0;
  private smoothSuspensionY = 0;
  private smoothLateralX = 0;
  private smoothSurgeZ = 0;

  // Seated RHD eye position in physics-body local space (GLB [0.56, 2.35, -1.82] + visualOffsetY -1.02)
  private readonly defaultEyeLocal = new THREE.Vector3(0.56, 1.33, -1.82);
  private readonly headOffsetLocal = new THREE.Vector3();
  private readonly worldEye = new THREE.Vector3();
  private readonly lookDirLocal = new THREE.Vector3();
  private readonly worldLook = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  public addLookDelta(dxRad: number, dyRad: number, invertY: boolean): void {
    this.targetLookYaw = clamp(this.targetLookYaw - dxRad, -MAX_LOOK_YAW_RAD, MAX_LOOK_YAW_RAD);
    const pitchSign = invertY ? -1 : 1;
    this.targetLookPitch = clamp(
      this.targetLookPitch - dyRad * pitchSign,
      MIN_LOOK_PITCH_RAD,
      MAX_LOOK_PITCH_RAD,
    );
    this.idleTimerS = 0;
  }

  public resetLook(): void {
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
    this.idleTimerS = 0;
  }

  public getLookAngles(): { yaw: number; pitch: number } {
    return { yaw: this.lookYaw, pitch: this.lookPitch };
  }

  public update(camera: THREE.PerspectiveCamera, ctx: CameraUpdateContext): void {
    const dt = Math.min(ctx.dt, 0.05);
    const { settings } = ctx;

    if (
      settings.autoRecenter &&
      (Math.abs(this.targetLookYaw) > 0.01 || Math.abs(this.targetLookPitch) > 0.01)
    ) {
      this.idleTimerS += dt;
      if (this.idleTimerS > 3.2) {
        this.targetLookYaw = damp(this.targetLookYaw, 0, 2.2, dt);
        this.targetLookPitch = damp(this.targetLookPitch, 0, 2.2, dt);
      }
    }

    this.lookYaw = damp(this.lookYaw, this.targetLookYaw, 14, dt);
    this.lookPitch = damp(this.lookPitch, this.targetLookPitch, 14, dt);

    const baseEyeX = ctx.anchor ? ctx.anchor.position.x : this.defaultEyeLocal.x;
    const baseEyeY = ctx.anchor
      ? clamp(ctx.anchor.position.y + 0.09, 1.31, 1.36)
      : this.defaultEyeLocal.y;
    const baseEyeZ = ctx.anchor
      ? clamp(ctx.anchor.position.z + 0.14, -1.86, -1.78)
      : this.defaultEyeLocal.z;

    // Silky low-frequency air-ride seat damping ONLY (zero sinusoidal shake or jitter)
    if (settings.headMovement) {
      const steer = clamp(ctx.steerInput ?? 0, -1, 1);
      const speedNorm = clamp(ctx.speedKmh / 80, 0, 1);
      const targetLat = clamp(-steer * speedNorm * 0.01, -0.012, 0.012);
      const targetSurge = clamp((ctx.accelLoad ?? 0) * 0.008, -0.008, 0.008);
      const targetSusp = clamp((ctx.suspensionBump ?? 0) * 0.006, -0.005, 0.005);

      this.smoothLateralX = damp(this.smoothLateralX, targetLat, 4.5, dt);
      this.smoothSurgeZ = damp(this.smoothSurgeZ, targetSurge, 4.5, dt);
      this.smoothSuspensionY = damp(this.smoothSuspensionY, targetSusp, 3.8, dt);
    } else {
      this.smoothLateralX = damp(this.smoothLateralX, 0, 6, dt);
      this.smoothSurgeZ = damp(this.smoothSurgeZ, 0, 6, dt);
      this.smoothSuspensionY = damp(this.smoothSuspensionY, 0, 6, dt);
    }

    // Strict interior cabin bounds prevent clipping through dash, steering wheel, windshield, or roof
    this.headOffsetLocal.set(
      clamp(baseEyeX + this.smoothLateralX, 0.48, 0.66),
      clamp(baseEyeY + this.smoothSuspensionY, 1.26, 1.44),
      clamp(baseEyeZ + this.smoothSurgeZ, -1.92, -1.76),
    );

    this.worldEye.copy(this.headOffsetLocal).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    this.euler.set(this.lookPitch + BASE_DOWNWARD_PITCH_RAD, this.lookYaw, 0, 'YXZ');
    this.lookDirLocal.set(0, 0, -24).applyEuler(this.euler).applyQuaternion(ctx.targetQuat);
    this.worldLook.copy(this.worldEye).add(this.lookDirLocal);

    const targetFov = clamp(settings.fov, 45, 75);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = damp(camera.fov, targetFov, 8, dt);
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.worldEye);
    camera.lookAt(this.worldLook);
  }
}
