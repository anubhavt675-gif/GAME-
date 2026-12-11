import * as THREE from 'three';
import { damp } from '@utils/math';
import { resolveCameraCollision } from './CameraCollision';
import type { CameraUpdateContext } from './CameraConfig';

/** External side perspective displaying full 6x4 chassis profile and wheel suspension articulation. */
export class SideCamera {
  private readonly defaultPos = new THREE.Vector3(6.8, 1.25, 0.3);
  private readonly defaultLook = new THREE.Vector3(0, 0.85, 0.2);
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
    const basePos = ctx.anchor?.position ?? this.defaultPos;
    const baseLook = ctx.anchor?.lookAt ?? this.defaultLook;

    this.desiredPos.copy(basePos).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);
    this.desiredLook.copy(baseLook).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    this.focusPoint.copy(ctx.targetPos);
    this.focusPoint.y += 1.0;
    resolveCameraCollision(this.focusPoint, this.desiredPos, ctx, 1.4, 0.6);

    if (!this.initialized || ctx.dt >= 1) {
      this.currentPos.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.initialized = true;
    } else {
      this.currentPos.x = damp(this.currentPos.x, this.desiredPos.x, 9.0, dt);
      this.currentPos.y = damp(this.currentPos.y, this.desiredPos.y, 9.0, dt);
      this.currentPos.z = damp(this.currentPos.z, this.desiredPos.z, 9.0, dt);
      this.currentLook.x = damp(this.currentLook.x, this.desiredLook.x, 11.0, dt);
      this.currentLook.y = damp(this.currentLook.y, this.desiredLook.y, 11.0, dt);
      this.currentLook.z = damp(this.currentLook.z, this.desiredLook.z, 11.0, dt);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
  }
}
