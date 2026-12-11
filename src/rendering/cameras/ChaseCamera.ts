import * as THREE from 'three';
import { clamp, damp } from '@utils/math';
import { resolveCameraCollision } from './CameraCollision';
import type { CameraUpdateContext, ChaseCameraConfig } from './CameraConfig';

/**
 * Smooth third-person truck chase camera supporting mouse orbit drag, scroll zoom,
 * automatic behind-truck recentering, slope-aware look-ahead, and terrain/obstacle collision clearance.
 */
export class ChaseCamera {
  private orbitYaw = 0;
  private orbitPitch = 0;
  private idleTimerS = 0;
  private initialized = false;

  private readonly currentPos = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly offsetScratch = new THREE.Vector3();
  private readonly lookScratch = new THREE.Vector3();
  private readonly focusPoint = new THREE.Vector3();
  private readonly orbitEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly config: ChaseCameraConfig = {
    distance: 13.8,
    height: 3.35,
    lookAheadDistance: 18.0,
    lookAheadHeight: 1.15,
  };

  public configure(partial: Partial<ChaseCameraConfig>): void {
    Object.assign(this.config, partial);
  }

  public getConfig(): ChaseCameraConfig {
    return { ...this.config };
  }

  public addOrbitDelta(dxRad: number, dyRad: number, invertY: boolean): void {
    this.orbitYaw = clamp(this.orbitYaw - dxRad, -Math.PI, Math.PI);
    const pitchSign = invertY ? -1 : 1;
    this.orbitPitch = clamp(this.orbitPitch - dyRad * pitchSign, -0.35, 0.72);
    this.idleTimerS = 0;
  }

  public adjustZoom(delta: number): number {
    this.config.distance = clamp(this.config.distance + delta, 9.5, 22.0);
    return this.config.distance;
  }

  public resetOrbit(): void {
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.idleTimerS = 0;
  }

  public snap(): void {
    this.initialized = false;
  }

  public update(
    camera: THREE.PerspectiveCamera,
    ctx: CameraUpdateContext,
    isOrbitMode = false,
  ): void {
    const dt = ctx.dt;
    const { settings } = ctx;

    const targetDist = isOrbitMode
      ? Math.max(13.5, settings.chaseDistance + 1.5)
      : settings.chaseDistance;
    const targetHeight = isOrbitMode ? settings.chaseHeight + 1.9 : settings.chaseHeight;

    if (
      !isOrbitMode &&
      settings.autoRecenter &&
      (Math.abs(this.orbitYaw) > 0.01 || Math.abs(this.orbitPitch) > 0.01)
    ) {
      this.idleTimerS += dt;
      if (this.idleTimerS > 2.2) {
        this.orbitYaw = damp(this.orbitYaw, 0, 2.5, dt);
        this.orbitPitch = damp(this.orbitPitch, 0, 2.5, dt);
      }
    }

    const baseYaw = isOrbitMode ? Math.PI * 0.25 + this.orbitYaw : this.orbitYaw;
    const accelPullback = !isOrbitMode ? clamp(ctx.speedKmh / 85, 0, 1) * 1.1 : 0;
    this.offsetScratch.set(0, targetHeight, targetDist + accelPullback);
    this.orbitEuler.set(this.orbitPitch, baseYaw, 0, 'YXZ');
    this.offsetScratch.applyEuler(this.orbitEuler).applyQuaternion(ctx.targetQuat);

    this.desiredPos.copy(ctx.targetPos).add(this.offsetScratch);
    this.desiredPos.y = Math.max(this.desiredPos.y, ctx.targetPos.y + 1.75);

    this.focusPoint.copy(ctx.targetPos);
    this.focusPoint.y += 1.45;
    resolveCameraCollision(this.focusPoint, this.desiredPos, ctx, 1.75, 0.7);

    if (isOrbitMode || Math.abs(this.orbitYaw) > 0.3) {
      this.desiredLook.copy(this.focusPoint);
    } else {
      const baseLook =
        ctx.anchor?.lookAt ??
        this.lookScratch.set(0, this.config.lookAheadHeight, -this.config.lookAheadDistance);
      this.lookScratch.copy(baseLook).applyQuaternion(ctx.targetQuat);
      this.desiredLook.copy(ctx.targetPos).add(this.lookScratch);
    }

    const targetFov = clamp(
      settings.fov + (!isOrbitMode ? clamp(ctx.speedKmh / 75, 0, 1) * 4.5 : 0),
      48,
      82,
    );
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = damp(camera.fov, targetFov, 4.5, Math.min(dt, 0.1));
      camera.updateProjectionMatrix();
    }

    if (!this.initialized || dt >= 1) {
      this.currentPos.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.initialized = true;
    } else {
      const posLambda = isOrbitMode ? 7.5 : 9.0;
      const lookLambda = 11.5;
      this.currentPos.x = damp(this.currentPos.x, this.desiredPos.x, posLambda, dt);
      this.currentPos.y = damp(this.currentPos.y, this.desiredPos.y, posLambda, dt);
      this.currentPos.z = damp(this.currentPos.z, this.desiredPos.z, posLambda, dt);

      this.currentLook.x = damp(this.currentLook.x, this.desiredLook.x, lookLambda, dt);
      this.currentLook.y = damp(this.currentLook.y, this.desiredLook.y, lookLambda, dt);
      this.currentLook.z = damp(this.currentLook.z, this.desiredLook.z, lookLambda, dt);
    }

    resolveCameraCollision(this.focusPoint, this.currentPos, ctx, 1.55, 0.5);
    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
  }
}
