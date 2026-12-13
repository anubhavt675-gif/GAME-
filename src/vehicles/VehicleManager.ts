import type * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { CameraMode } from '@/types/engine';
import type { QualityProfile } from '@/types/graphics';
import type { InputState } from '@/types/input';
import type { PhysicsWorld } from '@physics/PhysicsWorld';
import type { TruckPhysicsInit } from '@physics/vehicle/TruckPhysics';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { CargoPresetId, TruckDrivingOptions } from '@physics/vehicle/VehiclePhysicsConfig';
import type { MirrorSettings } from './interior/MirrorSystem';
import type { WiperSpeedMode } from './interior/WiperAnimator';
import type { TruckCameraAnchorPose } from './TruckAttachmentPoints';
import {
  DEFAULT_TRUCK_MODEL_CONFIG,
  INDIAN_CARGO_TRUCK_SPEC,
  type TurnSignalState,
} from './TruckConfig';
import type { HeadlightMode } from './TruckLighting';
import { TruckController } from './TruckController';
import type { VehicleSpec } from './VehicleConfig';

export class VehicleManager {
  private activeVehicle: TruckController | null = null;

  public spawnVehicle(
    physicsWorld: PhysicsWorld,
    scene: THREE.Scene,
    spec: VehicleSpec = INDIAN_CARGO_TRUCK_SPEC,
    physicsInit: TruckPhysicsInit = {},
  ): TruckController {
    if (this.activeVehicle) {
      this.activeVehicle.dispose();
    }
    this.activeVehicle = new TruckController(
      spec,
      physicsWorld,
      scene,
      DEFAULT_TRUCK_MODEL_CONFIG,
      physicsInit,
    );
    return this.activeVehicle;
  }

  public async spawnAndLoadVehicle(
    physicsWorld: PhysicsWorld,
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    profile: QualityProfile,
    spec: VehicleSpec = INDIAN_CARGO_TRUCK_SPEC,
    onProgress?: (ratio: number) => void,
    physicsInit: TruckPhysicsInit = {},
  ): Promise<TruckController> {
    const controller = this.spawnVehicle(physicsWorld, scene, spec, physicsInit);
    await controller.loadModel(resourceManager, profile, onProgress);
    return controller;
  }

  public applyQuality(profile: QualityProfile): void {
    this.activeVehicle?.applyQuality(profile);
  }

  public async ensureInteriorLoaded(): Promise<void> {
    if (this.activeVehicle) {
      await this.activeVehicle.ensureInteriorLoaded();
    }
  }

  public getCameraAnchor(mode: CameraMode): TruckCameraAnchorPose | null {
    return this.activeVehicle?.getCameraAnchor(mode) ?? null;
  }

  public toggleHeadlights(): boolean {
    return this.activeVehicle?.toggleHeadlights() ?? false;
  }

  public getHeadlightMode(): HeadlightMode {
    return this.activeVehicle?.getHeadlightMode() ?? 'low';
  }

  public setHeadlightMode(mode: HeadlightMode): HeadlightMode {
    return this.activeVehicle?.setHeadlightMode(mode) ?? 'low';
  }

  public toggleTurnSignal(side: 'left' | 'right'): TurnSignalState {
    return this.activeVehicle?.toggleTurnSignal(side) ?? 'off';
  }

  public toggleHazards(): boolean {
    return this.activeVehicle?.toggleHazards() ?? false;
  }

  public cycleWipers(): WiperSpeedMode {
    return this.activeVehicle?.cycleWipers() ?? 'off';
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.activeVehicle?.setWiperMode(mode);
  }

  public getCockpitStatus(): {
    wiperMode: WiperSpeedMode;
    mirrorsActive: boolean;
    mirrorPasses: number;
    mirrorFpsHz: number;
  } {
    return (
      this.activeVehicle?.getCockpitStatus() ?? {
        wiperMode: 'off',
        mirrorsActive: false,
        mirrorPasses: 0,
        mirrorFpsHz: 0,
      }
    );
  }

  public getLightingState(): {
    headlightsOn: boolean;
    turnSignal: TurnSignalState;
    hazardLightsOn: boolean;
  } {
    const s = this.activeVehicle?.getLightingState();
    return {
      headlightsOn: s?.headlightsOn ?? true,
      turnSignal: s?.turnSignal ?? 'off',
      hazardLightsOn: s?.hazardLightsOn ?? false,
    };
  }

  public setCameraMode(mode: CameraMode): void {
    this.activeVehicle?.setCameraMode(mode);
  }

  public applyMirrorSettings(settings: MirrorSettings): void {
    this.activeVehicle?.applyMirrorSettings(settings);
  }

  public renderCockpitMirrors(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    dt: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion,
  ): void {
    if (!this.activeVehicle) return;
    this.activeVehicle.getPosition(outPos);
    this.activeVehicle.getQuaternion(outQuat);
    this.activeVehicle.renderCockpitMirrors(renderer, scene, outPos, outQuat, dt);
  }

  public toggleIgnition(): boolean {
    return this.activeVehicle?.toggleIgnition() ?? false;
  }

  public startEngine(): boolean {
    return this.activeVehicle?.startEngine() ?? false;
  }

  public applyUpgrades(params: {
    engineLevel: number;
    brakesLevel: number;
    suspensionLevel: number;
    fuelTankLevel: number;
    paintHex?: number;
  }): void {
    this.activeVehicle?.applyUpgrades(params);
  }

  public shiftUp(): boolean {
    return this.activeVehicle?.shiftUp() ?? false;
  }

  public shiftDown(): boolean {
    return this.activeVehicle?.shiftDown() ?? false;
  }

  public setCargoPreset(id: CargoPresetId): void {
    this.activeVehicle?.setCargoPreset(id);
  }

  public setDrivingOptions(partial: Partial<TruckDrivingOptions>): void {
    this.activeVehicle?.setDrivingOptions(partial);
  }

  public getVehicleTelemetry(): VehicleTelemetrySnapshot | null {
    return this.activeVehicle?.getVehicleTelemetry() ?? null;
  }

  public consumeRecoveryRequest(): boolean {
    return this.activeVehicle?.consumeRecoveryRequest() ?? false;
  }

  public getActiveVehicle(): TruckController | null {
    return this.activeVehicle;
  }

  public fixedUpdate(dt: number, input: InputState): void {
    this.activeVehicle?.fixedUpdate(dt, input);
  }

  public updateVisuals(dt: number, input: InputState): void {
    this.activeVehicle?.updateVisuals(dt, input);
  }

  public resetActiveVehicle(): void {
    this.activeVehicle?.reset();
  }

  public getSpeedKmh(): number {
    return this.activeVehicle ? this.activeVehicle.getSpeedKmh() : 0;
  }

  public getTargetTransform(outPos: THREE.Vector3, outQuat: THREE.Quaternion): boolean {
    if (!this.activeVehicle) return false;
    this.activeVehicle.getPosition(outPos);
    this.activeVehicle.getQuaternion(outQuat);
    return true;
  }

  public dispose(): void {
    this.activeVehicle?.dispose();
    this.activeVehicle = null;
  }
}
