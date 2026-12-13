import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { CameraMode } from '@/types/engine';
import type { QualityProfile } from '@/types/graphics';
import type { InputState } from '@/types/input';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import { TruckPhysics, type TruckPhysicsInit } from '@physics/vehicle/TruckPhysics';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { CargoPresetId, TruckDrivingOptions } from '@physics/vehicle/VehiclePhysicsConfig';
import type { IVehiclePhysics } from '@physics/VehiclePhysics';
import { msToKmh } from '@utils/math';
import type { MirrorSettings } from './interior/MirrorSystem';
import type { WiperSpeedMode } from './interior/WiperAnimator';
import type { TruckCameraAnchorPose } from './TruckAttachmentPoints';
import {
  DEFAULT_TRUCK_MODEL_CONFIG,
  type TruckLightingState,
  type TruckLodTier,
  type TruckModelConfig,
  type TurnSignalState,
} from './TruckConfig';
import type { HeadlightMode } from './TruckLighting';
import { TruckVisualController } from './TruckVisualController';
import type { VehicleSpec } from './VehicleConfig';

export class TruckController {
  public readonly spec: VehicleSpec;
  public readonly rootGroup: THREE.Group;
  public readonly physics: IVehiclePhysics;
  public readonly truckPhysics: TruckPhysics;
  public readonly visuals: TruckVisualController;

  constructor(
    spec: VehicleSpec,
    physicsWorld: PhysicsWorld,
    scene: THREE.Scene,
    modelConfig: TruckModelConfig = DEFAULT_TRUCK_MODEL_CONFIG,
    physicsInit: TruckPhysicsInit = {},
  ) {
    this.spec = spec;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = `Vehicle-${spec.id}`;

    const visualOffsetY =
      spec.visualOffsetY ?? modelConfig.physicsCollider.visualOffsetY ?? -spec.height * 0.5;
    this.visuals = new TruckVisualController(spec.wheelRadius, visualOffsetY, modelConfig);
    this.rootGroup.add(this.visuals.getRootObject());

    scene.add(this.rootGroup);
    this.truckPhysics = new TruckPhysics(physicsWorld, spec, this.rootGroup, physicsInit);
    this.physics = this.truckPhysics;
  }

  public getVehicleTelemetry(): VehicleTelemetrySnapshot {
    return this.truckPhysics.getTelemetry();
  }

  public toggleIgnition(): boolean {
    return this.truckPhysics.toggleIgnition();
  }

  public startEngine(): boolean {
    return this.truckPhysics.startEngine();
  }

  public applyUpgrades(params: {
    engineLevel: number;
    brakesLevel: number;
    suspensionLevel: number;
    fuelTankLevel: number;
    paintHex?: number;
  }): void {
    this.truckPhysics.applyUpgrades(params);
    if (params.paintHex !== undefined) {
      this.visuals.materials.applyPaintLivery(params.paintHex);
    }
  }

  public shiftUp(): boolean {
    return this.truckPhysics.shiftUp();
  }

  public shiftDown(): boolean {
    return this.truckPhysics.shiftDown();
  }

  public setCargoPreset(id: CargoPresetId): void {
    this.truckPhysics.setCargoPreset(id);
  }

  public setDrivingOptions(partial: Partial<TruckDrivingOptions>): void {
    this.truckPhysics.setOptions(partial);
  }

  public getDrivingOptions(): TruckDrivingOptions {
    return this.truckPhysics.getOptions();
  }

  public consumeRecoveryRequest(): boolean {
    return this.truckPhysics.consumeRecoveryRequest();
  }

  public async loadModel(
    resourceManager: ResourceManager,
    profile: QualityProfile,
    onProgress?: (ratio: number) => void,
  ): Promise<void> {
    await this.visuals.mount(resourceManager, profile, onProgress);
  }

  public applyQuality(profile: QualityProfile): void {
    this.visuals.applyQuality(profile);
  }

  public async ensureInteriorLoaded(): Promise<void> {
    await this.visuals.ensureInteriorLoaded();
  }

  public getCameraAnchor(mode: CameraMode): TruckCameraAnchorPose | null {
    return this.visuals.getCameraAnchor(mode);
  }

  public toggleHeadlights(): boolean {
    return this.visuals.toggleHeadlights();
  }

  public getHeadlightMode(): HeadlightMode {
    return this.visuals.getHeadlightMode();
  }

  public setHeadlightMode(mode: HeadlightMode): HeadlightMode {
    return this.visuals.setHeadlightMode(mode);
  }

  public toggleTurnSignal(side: 'left' | 'right'): TurnSignalState {
    return this.visuals.toggleTurnSignal(side);
  }

  public toggleHazards(): boolean {
    return this.visuals.toggleHazards();
  }

  public cycleWipers(): WiperSpeedMode {
    return this.visuals.cycleWipers();
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.visuals.setWiperMode(mode);
  }

  public getCockpitStatus(): {
    wiperMode: WiperSpeedMode;
    mirrorsActive: boolean;
    mirrorPasses: number;
    mirrorFpsHz: number;
  } {
    return this.visuals.getCockpitStatus();
  }

  public setCameraMode(mode: CameraMode): void {
    this.visuals.setCameraMode(mode);
  }

  public applyMirrorSettings(settings: MirrorSettings): void {
    this.visuals.applyMirrorSettings(settings);
  }

  public renderCockpitMirrors(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    dt: number,
  ): void {
    this.visuals.renderCockpitMirrors(renderer, scene, vehiclePos, vehicleQuat, dt);
  }

  public getLightingState(): TruckLightingState {
    return this.visuals.getLightingState();
  }

  public getLod(): TruckLodTier {
    return this.visuals.getLod();
  }

  public getTriangleCount(): number {
    return this.visuals.getTriangleCount();
  }

  public fixedUpdate(dt: number, input: InputState): void {
    this.physics.fixedUpdate(dt, input);
  }

  public updateVisuals(dt: number, input: InputState): void {
    this.visuals.update(dt, input, this.physics.getSignedSpeedMs(), this.truckPhysics);
  }

  public getSpeedKmh(): number {
    return msToKmh(this.physics.getSpeedMs());
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.physics.getPosition(out);
  }

  public getQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    return this.physics.getQuaternion(out);
  }

  public reset(): void {
    this.physics.reset(this.spec.spawnPosition, this.spec.spawnYawRad);
    this.visuals.reset();
  }

  public dispose(): void {
    this.physics.dispose();
    this.rootGroup.removeFromParent();
    this.visuals.dispose();
  }
}
