import { clamp } from '@utils/math';
import type { ClonedTrafficRig } from './TrafficVehicleModelLoader';

/**
 * Animates rolling wheels and curvature-proportional front steering for AI passenger cars, SUVs & vans.
 */
export class CarController {
  public static updateWheels(
    rig: ClonedTrafficRig,
    distanceDeltaM: number,
    wheelRadiusM: number,
    curvatureRadPerM: number,
  ): void {
    const angleDelta = distanceDeltaM / Math.max(0.15, wheelRadiusM);
    const steerAngle = clamp(-curvatureRadPerM * 3.4, -0.38, 0.38);

    for (const wheel of rig.wheels) {
      wheel.rotation.x -= angleDelta;
    }
    for (const fw of rig.frontWheels) {
      fw.rotation.y = steerAngle;
    }
  }
}
