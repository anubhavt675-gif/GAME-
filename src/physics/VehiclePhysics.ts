import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { InputState } from '@/types/input';
import { CollisionGroup } from '@/types/physics';
import type { VehicleSpec } from '@vehicles/VehicleConfig';
import { clamp } from '@utils/math';
import type { PhysicsWorld } from './PhysicsWorld';

export interface IVehiclePhysics {
  fixedUpdate(dt: number, input: InputState): void;
  getSpeedMs(): number;
  getSignedSpeedMs(): number;
  getPosition(out: THREE.Vector3): THREE.Vector3;
  getQuaternion(out: THREE.Quaternion): THREE.Quaternion;
  reset(position: [number, number, number], yawRad?: number): void;
  dispose(): void;
}

export class TemporaryBoxVehiclePhysics implements IVehiclePhysics {
  private readonly physicsWorld: PhysicsWorld;
  private readonly spec: VehicleSpec;
  private readonly body: RAPIER.RigidBody;

  private readonly quatScratch = new THREE.Quaternion();
  private readonly forwardScratch = new THREE.Vector3();
  private readonly rightScratch = new THREE.Vector3();
  private readonly upScratch = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly velScratch = new THREE.Vector3();
  private readonly uprightAxis = new THREE.Vector3();

  private signedSpeedMs = 0;

  constructor(physicsWorld: PhysicsWorld, spec: VehicleSpec, visualGroup: THREE.Object3D) {
    this.physicsWorld = physicsWorld;
    this.spec = spec;

    const colliderHeight = spec.colliderHeight ?? spec.height;
    const created = physicsWorld.createDynamicBox({
      tag: 'vehicle',
      position: spec.spawnPosition,
      halfExtents: [spec.width * 0.5, colliderHeight * 0.5, spec.length * 0.5],
      rotationEuler: [0, spec.spawnYawRad ?? 0, 0],
      massKg: spec.massKg,
      friction: 0.25,
      restitution: 0.02,
      linearDamping: 0.35,
      angularDamping: 3.5,
      membershipGroup: CollisionGroup.VEHICLE,
      filterMask: CollisionGroup.ALL,
      enableCollisionEvents: true,
      mesh: visualGroup,
    });

    this.body = created.body;
    this.body.setEnabledRotations(true, true, true, true);
  }

  public fixedUpdate(dt: number, input: InputState): void {
    this.body.wakeUp();

    const rot = this.body.rotation();
    this.quatScratch.set(rot.x, rot.y, rot.z, rot.w);

    this.forwardScratch.set(0, 0, -1).applyQuaternion(this.quatScratch).normalize();
    this.rightScratch.set(1, 0, 0).applyQuaternion(this.quatScratch).normalize();
    this.upScratch.set(0, 1, 0).applyQuaternion(this.quatScratch).normalize();

    const linVel = this.body.linvel();
    this.velScratch.set(linVel.x, linVel.y, linVel.z);

    const forwardSpeed = this.velScratch.dot(this.forwardScratch);
    const lateralSpeed = this.velScratch.dot(this.rightScratch);
    this.signedSpeedMs = forwardSpeed;

    const grounded = this.upScratch.y > 0.45 && Math.abs(linVel.y) < 4.5;

    if (grounded) {
      let driveAccel = 0;
      if (input.handbrake) {
        driveAccel = -clamp(forwardSpeed * 6.0, -this.spec.brakeDecel, this.spec.brakeDecel);
      } else {
        if (input.throttle > 0.01 && forwardSpeed < this.spec.maxForwardSpeedMs) {
          driveAccel += input.throttle * this.spec.acceleration;
        }
        if (input.brake > 0.01) {
          if (forwardSpeed > 0.6) {
            driveAccel -= input.brake * this.spec.brakeDecel;
          } else if (forwardSpeed > -this.spec.maxReverseSpeedMs) {
            driveAccel -= input.brake * this.spec.reverseAcceleration;
          }
        }
      }

      const nextForwardSpeed = clamp(
        forwardSpeed + driveAccel * dt,
        -this.spec.maxReverseSpeedMs,
        this.spec.maxForwardSpeedMs,
      );
      const nextLateralSpeed = lateralSpeed * Math.exp(-8.5 * dt);

      const finalVx =
        this.forwardScratch.x * nextForwardSpeed + this.rightScratch.x * nextLateralSpeed;
      const finalVz =
        this.forwardScratch.z * nextForwardSpeed + this.rightScratch.z * nextLateralSpeed;

      this.body.setLinvel({ x: finalVx, y: linVel.y, z: finalVz }, true);

      const speedFactor = clamp(Math.abs(forwardSpeed) / 4.0, 0, 1);
      const reverseFlip = forwardSpeed < -0.25 ? -1 : 1;
      const targetYawRate = -input.steer * this.spec.steeringRateRad * speedFactor * reverseFlip;

      const angVel = this.body.angvel();
      this.body.setAngvel(
        {
          x: angVel.x * 0.85,
          y: targetYawRate,
          z: angVel.z * 0.85,
        },
        true,
      );
    }

    // Gentle upright recovery torque so test ramp transitions remain stable
    this.uprightAxis.crossVectors(this.upScratch, this.worldUp);
    const tiltStrength = this.uprightAxis.length();
    if (tiltStrength > 0.02) {
      const torqueScale = this.spec.massKg * 14.0;
      this.body.applyTorqueImpulse(
        {
          x: this.uprightAxis.x * torqueScale * dt,
          y: 0,
          z: this.uprightAxis.z * torqueScale * dt,
        },
        true,
      );
    }
  }

  public getSpeedMs(): number {
    return Math.abs(this.signedSpeedMs);
  }

  public getSignedSpeedMs(): number {
    return this.signedSpeedMs;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    const t = this.body.translation();
    return out.set(t.x, t.y, t.z);
  }

  public getQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    const r = this.body.rotation();
    return out.set(r.x, r.y, r.z, r.w);
  }

  public reset(position: [number, number, number], yawRad?: number): void {
    const yaw = yawRad ?? this.spec.spawnYawRad ?? 0;
    this.quatScratch.setFromAxisAngle(this.worldUp, yaw);
    this.body.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    this.body.setRotation(
      {
        x: this.quatScratch.x,
        y: this.quatScratch.y,
        z: this.quatScratch.z,
        w: this.quatScratch.w,
      },
      true,
    );
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.signedSpeedMs = 0;
    this.physicsWorld.snapSyncedBody(this.body);
  }

  public dispose(): void {
    this.physicsWorld.removeBody(this.body);
  }
}
