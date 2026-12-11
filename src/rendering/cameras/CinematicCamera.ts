import * as THREE from 'three';
import { damp } from '@utils/math';
import { resolveCameraCollision } from './CameraCollision';
import type { CameraUpdateContext } from './CameraConfig';

/**
 * Scenic front-quarter / sweeping cinematic camera showing both the Indian truck and mountain scenery.
 */
export class CinematicCamera {
  private phaseS = 0;
  private readonly defaultPos = new THREE.Vector3(4.2, 2.25, -7.8);
  private readonly defaultLook = new THREE.Vector3(0, 0.85, -1.5);
  private readonly offsetScratch = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly currentPos = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3();
  private readonly focusPoint = new THREE.Vector3();
  private initialized = false;

  public snap(): void {
    this.initialized = false;
  }

  public update(camera: THREE.PerspectiveCamera, ctx: CameraUpdateContext): void {
    const dt = Math.min(ctx.dt, 0.1);
    this.phaseS += dt * 0.28;

    const basePos = ctx.anchor?.position ?? this.defaultPos;
    const baseLook = ctx.anchor?.lookAt ?? this.defaultLook;

    // Gentle lateral scenic breathe around the front three-quarter showcase angle
    this.offsetScratch.set(
      basePos.x + Math.sin(this.phaseS) * 1.15,
      basePos.y + Math.cos(this.phaseS * 0.7) * 0.35,
      basePos.z + Math.cos(this.phaseS * 0.5) * 0.65,
    );
    this.desiredPos.copy(this.offsetScratch).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);
    this.desiredLook.copy(baseLook).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    this.focusPoint.copy(ctx.targetPos);
    this.focusPoint.y += 1.2;
    resolveCameraCollision(this.focusPoint, this.desiredPos, ctx, 1.5, 0.6);

    if (!this.initialized || ctx.dt >= 1) {
      this.currentPos.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.initialized = true;
    } else {
      this.currentPos.x = damp(this.currentPos.x, this.desiredPos.x, 7.5, dt);
      this.currentPos.y = damp(this.currentPos.y, this.desiredPos.y, 7.5, dt);
      this.currentPos.z = damp(this.currentPos.z, this.desiredPos.z, 7.5, dt);
      this.currentLook.x = damp(this.currentLook.x, this.desiredLook.x, 9.5, dt);
      this.currentLook.y = damp(this.currentLook.y, this.desiredLook.y, 9.5, dt);
      this.currentLook.z = damp(this.currentLook.z, this.desiredLook.z, 9.5, dt);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
  }
}
