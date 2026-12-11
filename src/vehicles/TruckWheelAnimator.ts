import * as THREE from 'three';
import type { TruckPhysics } from '@physics/vehicle/TruckPhysics';
import { clamp, damp } from '@utils/math';
import type { LoadedTruckWheels } from './TruckModelLoader';

interface BoundWheelSlot {
  spinTarget: THREE.Object3D;
  verticalTarget: THREE.Object3D;
  restY: number;
}

/**
 * Synchronizes rotation and suspension vertical travel of all 6 heavy-truck wheel assemblies,
 * front-axle steering pivots, and the RHD cabin steering wheel with TruckPhysics state.
 */
export class TruckWheelAnimator {
  private readonly wheelSlots: BoundWheelSlot[] = [];
  private readonly steerPivots: THREE.Group[] = [];
  private steeringWheel: THREE.Object3D | null = null;
  private steeringWheelBaseQuat = new THREE.Quaternion();
  private readonly steeringSpinAxis = new THREE.Vector3(0, 0, 1);
  private readonly steeringSpinQuat = new THREE.Quaternion();

  private readonly wheelRadius: number;
  private readonly maxSteerRad: number;
  private wheelSpinAngle = 0;
  private currentSteerRad = 0;

  constructor(wheelRadius = 0.52, maxSteerRad = 0.52) {
    this.wheelRadius = Math.max(0.15, wheelRadius);
    this.maxSteerRad = maxSteerRad;
  }

  public bindRig(wheels: LoadedTruckWheels, steeringWheel: THREE.Object3D | null): void {
    this.wheelSlots.length = 0;
    this.steerPivots.length = 0;

    // Order matches DEFAULT_TRUCK_PHYSICS_CONFIG.wheels: [FL, FR, ML, MR, RL, RR]
    const frontNodes = [wheels.frontLeft, wheels.frontRight];
    const rearNodes = [wheels.middleLeft, wheels.middleRight, wheels.rearLeft, wheels.rearRight];

    for (const node of frontNodes) {
      if (!node) continue;
      let pivot: THREE.Group | null = null;
      const parent = node.parent;
      if (parent && parent.name.endsWith('_SteerPivot') && parent instanceof THREE.Group) {
        pivot = parent;
      } else if (parent) {
        pivot = new THREE.Group();
        pivot.name = `${node.name}_SteerPivot`;
        pivot.position.copy(node.position);
        node.position.set(0, 0, 0);
        parent.add(pivot);
        pivot.add(node);
      }
      if (pivot) {
        this.steerPivots.push(pivot);
        this.wheelSlots.push({
          spinTarget: node,
          verticalTarget: pivot,
          restY: pivot.position.y,
        });
      }
    }

    for (const node of rearNodes) {
      if (!node) continue;
      this.wheelSlots.push({
        spinTarget: node,
        verticalTarget: node,
        restY: node.position.y,
      });
    }

    this.bindSteeringWheel(steeringWheel);
  }

  public bindSteeringWheel(steeringWheel: THREE.Object3D | null): void {
    this.steeringWheel = steeringWheel;
    if (steeringWheel) {
      this.steeringWheelBaseQuat.copy(steeringWheel.quaternion);
    }
  }

  public update(
    dt: number,
    signedSpeedMs: number,
    steerInput: number,
    physics?: TruckPhysics,
    animateInternalSteeringWheel = true,
  ): void {
    if (physics) {
      this.currentSteerRad = physics.getSteerAngleRad();
    } else {
      const clampedSteer = clamp(steerInput, -1, 1);
      const targetSteer = -clampedSteer * 0.42;
      this.currentSteerRad = damp(this.currentSteerRad, targetSteer, 11.0, dt);
    }

    const angularDelta = (signedSpeedMs / this.wheelRadius) * dt;
    this.wheelSpinAngle = (this.wheelSpinAngle - angularDelta) % (Math.PI * 2);

    for (let i = 0; i < this.steerPivots.length; i++) {
      const pivot = this.steerPivots[i];
      if (pivot) {
        pivot.rotation.y = this.currentSteerRad;
      }
    }

    const wheelStates = physics?.wheelVisuals;
    for (let i = 0; i < this.wheelSlots.length; i++) {
      const slot = this.wheelSlots[i];
      if (!slot) continue;
      slot.spinTarget.rotation.x = this.wheelSpinAngle;
      const offsetY = wheelStates?.[i]?.offsetY;
      if (typeof offsetY === 'number') {
        slot.verticalTarget.position.y = slot.restY + clamp(offsetY, -0.22, 0.24);
      }
    }

    if (animateInternalSteeringWheel && this.steeringWheel) {
      const cabinWheelAngle =
        clamp(this.currentSteerRad / this.maxSteerRad, -1, 1) * (Math.PI * 2.1);
      this.steeringSpinQuat.setFromAxisAngle(this.steeringSpinAxis, cabinWheelAngle);
      this.steeringWheel.quaternion
        .copy(this.steeringWheelBaseQuat)
        .multiply(this.steeringSpinQuat);
    }
  }

  public getSteerAngleRad(): number {
    return this.currentSteerRad;
  }

  public getWheelSpinAngleRad(): number {
    return this.wheelSpinAngle;
  }

  public getBoundWheelCount(): number {
    return this.wheelSlots.length;
  }

  public reset(): void {
    this.wheelSpinAngle = 0;
    this.currentSteerRad = 0;
    for (const pivot of this.steerPivots) {
      pivot.rotation.y = 0;
    }
    for (const slot of this.wheelSlots) {
      slot.spinTarget.rotation.x = 0;
      slot.verticalTarget.position.y = slot.restY;
    }
    if (this.steeringWheel) {
      this.steeringWheel.quaternion.copy(this.steeringWheelBaseQuat);
    }
  }
}
