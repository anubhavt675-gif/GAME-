import * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import { clamp, damp } from '@utils/math';
import { InstrumentCluster, type InstrumentNodes } from './InstrumentCluster';
import type { WiperSpeedMode } from './WiperAnimator';

export interface DashboardExtraControls {
  handbrakeLever?: THREE.Object3D | null;
  indicatorStalk?: THREE.Object3D | null;
  wiperStalk?: THREE.Object3D | null;
  hangingDice?: THREE.Object3D | null;
}

/**
 * Controls the live cockpit dashboard instruments, warning lights, animated mechanical gear lever,
 * pneumatic handbrake lever, column indicator/wiper stalks, and subtle hanging-dice inertia.
 */
export class DashboardController {
  public readonly cluster = new InstrumentCluster();

  private gearLever: THREE.Object3D | null = null;
  private handbrakeLever: THREE.Object3D | null = null;
  private indicatorStalk: THREE.Object3D | null = null;
  private wiperStalk: THREE.Object3D | null = null;
  private hangingDice: THREE.Object3D | null = null;

  private readonly gearLeverBaseQuat = new THREE.Quaternion();
  private readonly handbrakeBaseQuat = new THREE.Quaternion();
  private readonly indicatorBaseQuat = new THREE.Quaternion();
  private readonly wiperBaseQuat = new THREE.Quaternion();
  private readonly diceBaseQuat = new THREE.Quaternion();

  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();

  private currentLeverPitch = 0;
  private currentLeverRoll = 0;
  private currentHandbrakePitch = 0;
  private currentIndicatorRoll = 0;
  private currentWiperRoll = 0;
  private diceRoll = 0;
  private dicePitch = 0;

  public bind(
    nodes: InstrumentNodes,
    gearLever: THREE.Object3D | null,
    extras: DashboardExtraControls = {},
  ): void {
    this.cluster.bind(nodes);
    this.gearLever = gearLever;
    if (gearLever) {
      this.gearLeverBaseQuat.copy(gearLever.quaternion);
    }

    this.handbrakeLever = extras.handbrakeLever ?? null;
    if (this.handbrakeLever) {
      this.handbrakeBaseQuat.copy(this.handbrakeLever.quaternion);
    }

    this.indicatorStalk = extras.indicatorStalk ?? null;
    if (this.indicatorStalk) {
      this.indicatorBaseQuat.copy(this.indicatorStalk.quaternion);
    }

    this.wiperStalk = extras.wiperStalk ?? null;
    if (this.wiperStalk) {
      this.wiperBaseQuat.copy(this.wiperStalk.quaternion);
    }

    this.hangingDice = extras.hangingDice ?? null;
    if (this.hangingDice) {
      this.diceBaseQuat.copy(this.hangingDice.quaternion);
    }
  }

  public setNightDimming(factor: number): void {
    this.cluster.setNightDimming(factor);
  }

  public setNightFactor(night01: number): void {
    this.cluster.setNightFactor(night01);
  }

  public update(
    dt: number,
    telemetry: VehicleTelemetrySnapshot,
    lights: TruckLightingState,
    wiperMode: WiperSpeedMode = 'off',
  ): void {
    this.cluster.update(dt, telemetry, lights);

    if (this.gearLever) {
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
      this.scratchEuler.set(this.currentLeverPitch, 0, this.currentLeverRoll, 'XYZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.gearLever.quaternion.copy(this.gearLeverBaseQuat).multiply(this.scratchQuat);
    }

    if (this.handbrakeLever) {
      const targetHb = telemetry.handbrake ? 0.42 : 0;
      this.currentHandbrakePitch = damp(this.currentHandbrakePitch, targetHb, 12, dt);
      this.scratchEuler.set(this.currentHandbrakePitch, 0, 0, 'XYZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.handbrakeLever.quaternion.copy(this.handbrakeBaseQuat).multiply(this.scratchQuat);
    }

    if (this.indicatorStalk) {
      const targetInd =
        lights.turnSignal === 'left' ? 0.18 : lights.turnSignal === 'right' ? -0.18 : 0;
      this.currentIndicatorRoll = damp(this.currentIndicatorRoll, targetInd, 16, dt);
      this.scratchEuler.set(0, 0, this.currentIndicatorRoll, 'XYZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.indicatorStalk.quaternion.copy(this.indicatorBaseQuat).multiply(this.scratchQuat);
    }

    if (this.wiperStalk) {
      const targetWip =
        wiperMode === 'fast'
          ? 0.24
          : wiperMode === 'slow'
            ? 0.16
            : wiperMode === 'intermittent'
              ? 0.08
              : 0;
      this.currentWiperRoll = damp(this.currentWiperRoll, targetWip, 14, dt);
      this.scratchEuler.set(0, 0, this.currentWiperRoll, 'XYZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.wiperStalk.quaternion.copy(this.wiperBaseQuat).multiply(this.scratchQuat);
    }

    if (this.hangingDice) {
      const speedNorm = clamp(telemetry.speedKmh / 65, 0, 1);
      const targetRoll = clamp(-telemetry.steerInput * speedNorm * 0.26, -0.28, 0.28);
      const targetPitch = clamp((telemetry.throttle - telemetry.brake) * 0.14, -0.18, 0.18);
      this.diceRoll = damp(this.diceRoll, targetRoll, 5.5, dt);
      this.dicePitch = damp(this.dicePitch, targetPitch, 5.5, dt);
      this.scratchEuler.set(this.dicePitch, 0, this.diceRoll, 'XYZ');
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.hangingDice.quaternion.copy(this.diceBaseQuat).multiply(this.scratchQuat);
    }
  }

  public reset(): void {
    this.currentLeverPitch = 0;
    this.currentLeverRoll = 0;
    this.currentHandbrakePitch = 0;
    this.currentIndicatorRoll = 0;
    this.currentWiperRoll = 0;
    this.diceRoll = 0;
    this.dicePitch = 0;

    if (this.gearLever) this.gearLever.quaternion.copy(this.gearLeverBaseQuat);
    if (this.handbrakeLever) this.handbrakeLever.quaternion.copy(this.handbrakeBaseQuat);
    if (this.indicatorStalk) this.indicatorStalk.quaternion.copy(this.indicatorBaseQuat);
    if (this.wiperStalk) this.wiperStalk.quaternion.copy(this.wiperBaseQuat);
    if (this.hangingDice) this.hangingDice.quaternion.copy(this.diceBaseQuat);
    this.cluster.reset();
  }

  public dispose(): void {
    this.cluster.dispose();
  }
}
