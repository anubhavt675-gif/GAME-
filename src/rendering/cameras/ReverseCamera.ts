import * as THREE from 'three';
import { damp } from '@utils/math';
import type { CameraUpdateContext } from './CameraConfig';

/** Rear-facing downward tailgate camera for backing onto loading zones & hairpin switchbacks. */
export class ReverseCamera {
  private readonly defaultPos = new THREE.Vector3(0, 2.63, 4.35);
  private readonly defaultLook = new THREE.Vector3(0, -0.45, 12.5);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();

  public update(camera: THREE.PerspectiveCamera, ctx: CameraUpdateContext): void {
    const basePos = ctx.anchor?.position ?? this.defaultPos;
    const baseLook = ctx.anchor?.lookAt ?? this.defaultLook;

    this.desiredPos.copy(basePos).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);
    this.desiredLook.copy(baseLook).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    if (Math.abs(camera.fov - 64) > 0.05) {
      camera.fov = damp(camera.fov, 64, 6, Math.min(ctx.dt, 0.1));
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.desiredPos);
    camera.lookAt(this.desiredLook);
  }
}
