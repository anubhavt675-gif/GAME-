import { clamp } from '@utils/math';
import type { ClonedTrafficRig } from './TrafficVehicleModelLoader';

/**
 * Animates heavy dual-axle passenger bus wheels and damped long-wheelbase steering sweep.
 */
export class BusController {
  public static updateWheels(
    rig: ClonedTrafficRig,
    distanceDeltaM: number,
    wheelRadiusM: number,
    curvatureRadPerM: number,
  ): void {
    const angleDelta = distanceDeltaM / Math.max(0.25, wheelRadiusM);
    const steerAngle = clamp(-curvatureRadPerM * 4.4, -0.42, 0.42);

    for (const wheel of rig.wheels) {
      wheel.rotation.x -= angleDelta;
    }
    for (const fw of rig.frontWheels) {
      fw.rotation.y = steerAngle;
    }
  }
}
