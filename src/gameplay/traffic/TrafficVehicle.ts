import * as THREE from 'three';
import { clamp, damp } from '@utils/math';
import type { ITrafficAudioEmitter } from '@audio/AudioTypes';
import { AITruckController } from '@vehicles/traffic/AITruckController';
import { BusController } from '@vehicles/traffic/BusController';
import { CarController } from '@vehicles/traffic/CarController';
import type { ClonedTrafficRig } from '@vehicles/traffic/TrafficVehicleModelLoader';
import type { RoadLaneSample, TrafficLaneId } from '@world/roads/RoadLaneSampler';
import { TRAFFIC_CATEGORY_SPECS } from './TrafficConfig';
import type { TrafficColliderHandle } from './TrafficCollision';
import { TrafficStateMachine } from './TrafficStateMachine';
import type { TrafficAIState, TrafficCategorySpec, TrafficVehicleCategory } from './TrafficTypes';

export class TrafficVehicle {
  public readonly id: string;
  public readonly category: TrafficVehicleCategory;
  public readonly spec: TrafficCategorySpec;
  public readonly rig: ClonedTrafficRig;
  public readonly collider: TrafficColliderHandle | null;
  public readonly stateMachine = new TrafficStateMachine();

  public active = false;
  public lane: TrafficLaneId = 'uphill';
  public distanceM = 0;
  public speedMs = 0;
  public targetSpeedMs = 0;
  public braking = false;
  public speedPreferenceScale = 1.0;
  public distToCameraM = 9999;

  public readonly position = new THREE.Vector3();
  public readonly quaternion = new THREE.Quaternion();
  public readonly forward = new THREE.Vector3(0, 0, -1);
  public audioEmitter: ITrafficAudioEmitter | null = null;

  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private smoothedYaw = 0;
  private smoothedPitch = 0;
  private lastHeadlightState: boolean | null = null;
  private lastBrakingState: boolean | null = null;
  private lastProxyMode: boolean | null = null;

  constructor(
    id: string,
    category: TrafficVehicleCategory,
    rig: ClonedTrafficRig,
    collider: TrafficColliderHandle | null,
  ) {
    this.id = id;
    this.category = category;
    this.spec = TRAFFIC_CATEGORY_SPECS[category];
    this.rig = rig;
    this.collider = collider;
    this.rig.root.visible = false;
  }

  public activate(
    sample: RoadLaneSample,
    initialSpeedMs: number,
    speedPreferenceScale: number,
  ): void {
    this.active = true;
    this.lane = sample.lane;
    this.distanceM = sample.distanceM;
    this.speedMs = initialSpeedMs;
    this.targetSpeedMs = initialSpeedMs;
    this.braking = false;
    this.speedPreferenceScale = speedPreferenceScale;
    this.stateMachine.reset('SPAWNING');
    this.smoothedYaw = sample.yawRad;
    this.smoothedPitch = sample.pitchRad;
    this.applyPose(sample);
    this.rig.root.visible = true;
  }

  public deactivate(): void {
    this.active = false;
    this.speedMs = 0;
    this.braking = false;
    this.rig.root.visible = false;
    this.audioEmitter?.release();
    this.audioEmitter = null;
  }

  public stepMotion(
    dt: number,
    nextSpeedMs: number,
    braking: boolean,
    sample: RoadLaneSample,
  ): void {
    this.speedMs = nextSpeedMs;
    this.braking = braking;
    const travelM = nextSpeedMs * dt;
    const dirSign = this.lane === 'uphill' ? 1 : -1;
    this.distanceM += travelM * dirSign;

    this.smoothedYaw = this.dampAngle(this.smoothedYaw, sample.yawRad, 7.5, dt);
    this.smoothedPitch = damp(this.smoothedPitch, sample.pitchRad, 8.0, dt);
    this.applyPose(sample);

    // Wheel rotation & steering visual update
    if (!this.lastProxyMode) {
      if (this.category === 'indian_bus') {
        BusController.updateWheels(
          this.rig,
          travelM,
          this.spec.wheelRadiusM,
          sample.curvatureRadPerM,
        );
      } else if (this.category === 'medium_truck' || this.category === 'heavy_truck') {
        AITruckController.updateWheels(
          this.rig,
          travelM,
          this.spec.wheelRadiusM,
          sample.curvatureRadPerM,
        );
      } else {
        CarController.updateWheels(
          this.rig,
          travelM,
          this.spec.wheelRadiusM,
          sample.curvatureRadPerM,
        );
      }
    }
  }

  public syncLod(useProxy: boolean): void {
    if (this.lastProxyMode === useProxy) return;
    this.lastProxyMode = useProxy;
    const detailNode = this.rig.root.children[0];
    if (detailNode) detailNode.visible = !useProxy;
    this.rig.proxyMesh.visible = useProxy;
  }

  public shouldUpdateLighting(headlightsOn: boolean): boolean {
    if (this.lastHeadlightState !== headlightsOn || this.lastBrakingState !== this.braking) {
      this.lastHeadlightState = headlightsOn;
      this.lastBrakingState = this.braking;
      return true;
    }
    return false;
  }

  public getState(): TrafficAIState {
    return this.stateMachine.getState();
  }

  private applyPose(sample: RoadLaneSample): void {
    this.position.set(sample.x, sample.y, sample.z);
    this.euler.set(this.smoothedPitch, this.smoothedYaw, 0, 'YXZ');
    this.quaternion.setFromEuler(this.euler);
    this.forward.set(sample.tx, sample.ty, sample.tz).normalize();
    this.rig.root.position.copy(this.position);
    this.rig.root.quaternion.copy(this.quaternion);
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-clamp(lambda * dt, 0, 20)));
  }
}
