import * as THREE from 'three';
import { clamp, damp } from '@utils/math';
import type { CameraUpdateContext } from './CameraConfig';

const MAX_LOOK_YAW_RAD = THREE.MathUtils.degToRad(105);
const MAX_LOOK_PITCH_RAD = THREE.MathUtils.degToRad(32);
const MIN_LOOK_PITCH_RAD = THREE.MathUtils.degToRad(-28);

/**
 * First-person Right-Hand-Drive cockpit driver camera with natural bounded mouse-look,
 * smooth head inertia, optional subtle diesel/road vibration, and windshield/cabin bounds protection.
 */
export class CockpitCamera {
  private lookYaw = 0;
  private lookPitch = 0;
  private targetLookYaw = 0;
  private targetLookPitch = 0;
  private idleTimerS = 0;
  private bumpTimeS = 0;

  private readonly defaultEyeLocal = new THREE.Vector3(0.56, 1.28, -1.98);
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
    const dt = Math.min(ctx.dt, 0.1);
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

    const baseEye = ctx.anchor ? ctx.anchor.position : this.defaultEyeLocal;

    // Head inertia & micro road shake (strictly bounded inside cabin envelope)
    let lateralSway = 0;
    let surgeZ = 0;
    let bumpY = 0;
    if (settings.headMovement) {
      const steer = clamp(ctx.steerInput ?? 0, -1, 1);
      const speedNorm = clamp(ctx.speedKmh / 65, 0, 1);
      lateralSway = clamp(-steer * speedNorm * 0.045, -0.05, 0.05);
      surgeZ = clamp((ctx.accelLoad ?? 0) * 0.025, -0.03, 0.03);
    }
    if (settings.shakeIntensity > 0.01 && ctx.speedKmh > 1.5) {
      this.bumpTimeS += dt * (8 + ctx.speedKmh * 0.25);
      bumpY =
        Math.sin(this.bumpTimeS) * 0.006 * settings.shakeIntensity * clamp(ctx.speedKmh / 45, 0, 1);
    }

    this.headOffsetLocal.set(
      clamp(baseEye.x + lateralSway, 0.42, 0.72),
      clamp(baseEye.y + bumpY, 1.16, 1.48),
      clamp(baseEye.z + surgeZ, -2.28, -1.86),
    );

    this.worldEye.copy(this.headOffsetLocal).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    this.euler.set(this.lookPitch - 0.12, this.lookYaw, 0, 'YXZ');
    this.lookDirLocal.set(0, 0, -24).applyEuler(this.euler).applyQuaternion(ctx.targetQuat);
    this.worldLook.copy(this.worldEye).add(this.lookDirLocal);

    const targetFov = clamp(settings.fov + 12, 60, 88);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = damp(camera.fov, targetFov, 6, dt);
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.worldEye);
    camera.lookAt(this.worldLook);
  }
}
