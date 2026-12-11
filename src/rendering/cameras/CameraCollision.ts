import * as THREE from 'three';
import type { CameraUpdateContext } from './CameraConfig';

const rayDirScratch = new THREE.Vector3();

/**
 * Prevents external cameras from clipping through terrain slopes, rocky cliffs, or road barriers
 * using both Rapier world obstacle rays and terrain height queries.
 */
export function resolveCameraCollision(
  focusPoint: THREE.Vector3,
  desiredCamPos: THREE.Vector3,
  ctx: Pick<CameraUpdateContext, 'getGroundHeight' | 'castObstacleRay'>,
  minGroundClearanceM = 1.6,
  collisionMarginM = 0.65,
): void {
  if (ctx.castObstacleRay) {
    rayDirScratch.subVectors(desiredCamPos, focusPoint);
    const totalDist = rayDirScratch.length();
    if (totalDist > 0.5) {
      rayDirScratch.divideScalar(totalDist);
      const hitDist = ctx.castObstacleRay(focusPoint, rayDirScratch, totalDist);
      if (hitDist !== null && hitDist < totalDist - collisionMarginM) {
        const safeDist = Math.max(2.2, hitDist - collisionMarginM);
        desiredCamPos.copy(focusPoint).addScaledVector(rayDirScratch, safeDist);
      }
    }
  }

  if (ctx.getGroundHeight) {
    const groundY = ctx.getGroundHeight(desiredCamPos.x, desiredCamPos.z);
    if (desiredCamPos.y < groundY + minGroundClearanceM) {
      desiredCamPos.y = groundY + minGroundClearanceM;
    }
  }
}
