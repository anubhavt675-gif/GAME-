import * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import { clamp, damp } from '@utils/math';
import { InstrumentCluster, type InstrumentNodes } from './InstrumentCluster';

/**
 * Controls the live cockpit dashboard instruments, warning lights, and animated mechanical gear lever.
 */
export class DashboardController {
  public readonly cluster = new InstrumentCluster();
  private gearLever: THREE.Object3D | null = null;
  private readonly gearLeverBaseQuat = new THREE.Quaternion();
  private readonly gearEuler = new THREE.Euler();
  private readonly gearQuat = new THREE.Quaternion();
  private currentLeverPitch = 0;
  private currentLeverRoll = 0;

  public bind(nodes: InstrumentNodes, gearLever: THREE.Object3D | null): void {
    this.cluster.bind(nodes);
    this.gearLever = gearLever;
    if (gearLever) {
      this.gearLeverBaseQuat.copy(gearLever.quaternion);
    }
  }

  public setNightDimming(factor: number): void {
    this.cluster.setNightDimming(factor);
  }

  public update(dt: number, telemetry: VehicleTelemetrySnapshot, lights: TruckLightingState): void {
    this.cluster.update(dt, telemetry, lights);

    if (this.gearLever) {
      // H-pattern gear throw pitch & roll based on current gear
      let targetPitch = 0;
      let targetRoll = 0;
      if (telemetry.gear < 0) {
        targetPitch = 0.22;
        targetRoll = 0.14;
      } else if (telemetry.gear > 0) {
        targetPitch = telemetry.gear % 2 === 1 ? -0.2 : 0.2;
        targetRoll = clamp((Math.ceil(telemetry.gear / 2) - 2) * 0.11, -0.14, 0.14);
      }

      this.currentLeverPitch = damp(this.currentLeverPitch, targetPitch, 14, dt);
      this.currentLeverRoll = damp(this.currentLeverRoll, targetRoll, 14, dt);
      this.gearEuler.set(this.currentLeverPitch, 0, this.currentLeverRoll, 'XYZ');
      this.gearQuat.setFromEuler(this.gearEuler);
      this.gearLever.quaternion.copy(this.gearLeverBaseQuat).multiply(this.gearQuat);
    }
  }

  public reset(): void {
    this.currentLeverPitch = 0;
    this.currentLeverRoll = 0;
    if (this.gearLever) {
      this.gearLever.quaternion.copy(this.gearLeverBaseQuat);
    }
  }

  public dispose(): void {
    this.cluster.dispose();
  }
}
