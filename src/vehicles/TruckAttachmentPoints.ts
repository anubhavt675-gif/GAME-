import * as THREE from 'three';
import type { CameraMode } from '@/types/engine';
import type { TruckModelConfig } from './TruckConfig';

export interface TruckCameraAnchorPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

/**
 * Stores truck-local attachment transforms (camera anchors, wheel hubs, exhaust tip, tow hitch)
 * aligned to the physics rigid body origin using `visualOffsetY`.
 */
export class TruckAttachmentPoints {
  private readonly anchors = new Map<CameraMode, TruckCameraAnchorPose>();
  public readonly wheelMountPositions = new Map<string, THREE.Vector3>();
  public readonly exhaustTip = new THREE.Vector3(-1.08, 2.1, -1.12);
  public readonly towHitch = new THREE.Vector3(0, -0.45, 4.18);

  constructor(config: TruckModelConfig, visualOffsetY: number) {
    const ca = config.cameraAnchors;
    this.registerCameraAnchor('cockpit', ca.cockpit, ca.cockpitLook, visualOffsetY);
    this.registerCameraAnchor('chase', ca.chase, ca.chaseLook, visualOffsetY);
    this.registerCameraAnchor('hood', ca.hood, ca.hoodLook, visualOffsetY);
    this.registerCameraAnchor('front', ca.front, ca.frontLook, visualOffsetY);
    this.registerCameraAnchor('side', ca.side, ca.sideLook, visualOffsetY);
    this.registerCameraAnchor('reverse', ca.reverse, ca.reverseLook, visualOffsetY);

    for (const wheel of config.wheels) {
      this.wheelMountPositions.set(
        wheel.id,
        new THREE.Vector3(
          wheel.defaultPosition[0],
          wheel.defaultPosition[1] + visualOffsetY,
          wheel.defaultPosition[2],
        ),
      );
    }
    this.exhaustTip.set(-1.08, 3.3 + visualOffsetY, -1.12);
    this.towHitch.set(0, 0.72 + visualOffsetY, 4.18);
  }

  private registerCameraAnchor(
    mode: CameraMode,
    pos: readonly [number, number, number],
    look: readonly [number, number, number],
    visualOffsetY: number,
  ): void {
    this.anchors.set(mode, {
      position: new THREE.Vector3(pos[0], pos[1] + visualOffsetY, pos[2]),
      lookAt: new THREE.Vector3(look[0], look[1] + visualOffsetY, look[2]),
    });
  }

  public syncFromRigRoot(cameraAnchorsNode: THREE.Object3D | null, visualOffsetY: number): void {
    if (!cameraAnchorsNode) return;

    const readAnchor = (name: string, target: THREE.Vector3): void => {
      const node = cameraAnchorsNode.getObjectByName(name);
      if (!node) return;
      target.set(node.position.x, node.position.y + visualOffsetY, node.position.z);
    };

    const cockpit = this.anchors.get('cockpit');
    if (cockpit) readAnchor('Cam_Cockpit', cockpit.position);
    const chase = this.anchors.get('chase');
    if (chase) {
      readAnchor('Cam_Chase', chase.position);
      readAnchor('Cam_ChaseLook', chase.lookAt);
    }
    const hood = this.anchors.get('hood');
    if (hood) readAnchor('Cam_Hood', hood.position);
    const front = this.anchors.get('front');
    if (front) readAnchor('Cam_FrontCinematic', front.position);
    const side = this.anchors.get('side');
    if (side) readAnchor('Cam_Side', side.position);
    const reverse = this.anchors.get('reverse');
    if (reverse) readAnchor('Cam_Reverse', reverse.position);
  }

  public getCameraAnchor(mode: CameraMode): TruckCameraAnchorPose | null {
    return this.anchors.get(mode) ?? null;
  }
}
