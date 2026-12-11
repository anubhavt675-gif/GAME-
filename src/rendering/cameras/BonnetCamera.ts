import * as THREE from 'three';
import { damp } from '@utils/math';
import type { CameraUpdateContext } from './CameraConfig';

/** Forward hood/bonnet camera providing unobstructed road view ahead of the cab. */
export class BonnetCamera {
  private readonly defaultPos = new THREE.Vector3(0, 1.46, -3.15);
  private readonly defaultLook = new THREE.Vector3(0, 1.26, -26.0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();

  public update(camera: THREE.PerspectiveCamera, ctx: CameraUpdateContext): void {
    const posLocal = ctx.anchor?.position ?? this.defaultPos;
    const lookLocal = ctx.anchor?.lookAt ?? this.defaultLook;

    this.desiredPos.copy(posLocal).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);
    this.desiredLook.copy(lookLocal).applyQuaternion(ctx.targetQuat).add(ctx.targetPos);

    if (Math.abs(camera.fov - ctx.settings.fov) > 0.05) {
      camera.fov = damp(camera.fov, ctx.settings.fov, 6, Math.min(ctx.dt, 0.1));
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.desiredPos);
    camera.lookAt(this.desiredLook);
  }
}
