import { clamp } from '@utils/math';
import type { ClonedTrafficRig } from './TrafficVehicleModelLoader';

/**
 * Animates medium & heavy multi-axle AI cargo truck wheels and hairpin steering clearance angles.
 */
export class AITruckController {
  public static updateWheels(
    rig: ClonedTrafficRig,
    distanceDeltaM: number,
    wheelRadiusM: number,
    curvatureRadPerM: number,
  ): void {
    const angleDelta = distanceDeltaM / Math.max(0.25, wheelRadiusM);
    const steerAngle = clamp(-curvatureRadPerM * 4.6, -0.44, 0.44);

    for (const wheel of rig.wheels) {
      wheel.rotation.x -= angleDelta;
    }
    for (const fw of rig.frontWheels) {
      fw.rotation.y = steerAngle;
    }
  }
}
