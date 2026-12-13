import type * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { TruckPhysics } from '@physics/vehicle/TruckPhysics';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import type { CameraMode } from '@/types/engine';
import type { QualityProfile } from '@/types/graphics';
import type { InputState } from '@/types/input';
import {
  buildIndianTruckExteriorDetails,
  type IndianTruckExteriorBundle,
} from './IndianTruckExteriorDetail';
import { CockpitManager } from './interior/CockpitManager';
import { DEFAULT_MIRROR_SETTINGS, type MirrorSettings } from './interior/MirrorSystem';
import type { WiperSpeedMode } from './interior/WiperAnimator';
import { TruckAttachmentPoints, type TruckCameraAnchorPose } from './TruckAttachmentPoints';
import {
  DEFAULT_TRUCK_MODEL_CONFIG,
  resolveTruckLodForQuality,
  type TruckLightingState,
  type TruckLodTier,
  type TruckModelConfig,
  type TurnSignalState,
} from './TruckConfig';
import { TruckLighting, type HeadlightMode } from './TruckLighting';
import { TruckMaterialManager } from './TruckMaterialManager';
import { TruckModel } from './TruckModel';
import type { LoadedTruckRig } from './TruckModelLoader';
import { TruckWheelAnimator } from './TruckWheelAnimator';

/**
 * Coordinates the visual representation of the Indian heavy cargo truck:
 * GLB rig loading & LOD switching, PBR materials, wheel/steering animations, lighting, and camera anchors.
 */
export class TruckVisualController {
  public readonly model: TruckModel;
  public readonly wheelAnimator: TruckWheelAnimator;
  public readonly lighting: TruckLighting;
  public readonly materials: TruckMaterialManager;
  public readonly attachments: TruckAttachmentPoints;
  public readonly cockpit: CockpitManager;

  private resourceManager: ResourceManager | null = null;
  private activeProfile: QualityProfile | null = null;
  private mirrorSettings: MirrorSettings = { ...DEFAULT_MIRROR_SETTINGS };
  private readonly fallbackTelemetry = createEmptyVehicleTelemetry();
  private exteriorArtwork: IndianTruckExteriorBundle | null = null;
  private lodReloadInFlight = false;

  constructor(
    wheelRadius: number,
    visualOffsetY: number,
    modelConfig: TruckModelConfig = DEFAULT_TRUCK_MODEL_CONFIG,
  ) {
    this.model = new TruckModel(modelConfig, visualOffsetY);
    this.wheelAnimator = new TruckWheelAnimator(wheelRadius);
    this.lighting = new TruckLighting();
    this.materials = new TruckMaterialManager();
    this.attachments = new TruckAttachmentPoints(modelConfig, visualOffsetY);
    this.cockpit = new CockpitManager();
  }

  public getRootObject(): THREE.Group {
    return this.model.container;
  }

  public async mount(
    resourceManager: ResourceManager,
    profile: QualityProfile,
    onProgress?: (ratio: number) => void,
  ): Promise<LoadedTruckRig> {
    this.resourceManager = resourceManager;
    this.activeProfile = profile;
    const rig = await this.model.loadForQuality(resourceManager, profile, onProgress);
    this.bindLoadedRig(rig, profile);
    return rig;
  }

  private bindLoadedRig(rig: LoadedTruckRig, profile: QualityProfile): void {
    if (this.exteriorArtwork) {
      this.exteriorArtwork.group.removeFromParent();
      this.exteriorArtwork.dispose();
      this.exteriorArtwork = null;
    }
    this.exteriorArtwork = buildIndianTruckExteriorDetails();
    rig.root.add(this.exteriorArtwork.group);

    this.materials.clear();
    this.materials.registerSubtree(rig.root, profile);

    this.wheelAnimator.bindRig(rig.wheels, rig.steeringWheel);
    this.lighting.bindRig(
      rig.root,
      {
        headlights: rig.headlights,
        brakeLights: rig.brakeLights,
        indicators: rig.indicators,
      },
      this.model.getVisualOffsetY(),
      profile,
    );
    this.attachments.syncFromRigRoot(rig.cameraAnchors, this.model.getVisualOffsetY());
    this.cockpit.bindRig(rig, profile, this.mirrorSettings);
  }

  public applyQuality(profile: QualityProfile): void {
    this.activeProfile = profile;
    const targetLod = resolveTruckLodForQuality(profile.preset);

    this.materials.applyQuality(profile);
    this.lighting.applyQuality(profile);
    this.cockpit.applyMirrorSettings(this.mirrorSettings, profile);

    if (
      this.resourceManager &&
      this.model.getRig() &&
      this.model.getLod() !== targetLod &&
      !this.lodReloadInFlight
    ) {
      this.lodReloadInFlight = true;
      void this.model
        .loadForQuality(this.resourceManager, profile)
        .then((rig) => {
          if (this.activeProfile) {
            this.bindLoadedRig(rig, this.activeProfile);
          }
        })
        .catch((err) => {
          console.warn('[TruckVisualController] LOD switch warning:', err);
        })
        .finally(() => {
          this.lodReloadInFlight = false;
        });
    } else if (
      this.resourceManager &&
      (profile.preset === 'ULTRA' || this.model.getRig()?.interiorLoaded)
    ) {
      void this.ensureInteriorLoaded();
    }
  }

  public async ensureInteriorLoaded(): Promise<void> {
    if (!this.resourceManager || !this.activeProfile) return;
    const interior = await this.model.ensureInteriorLoaded(
      this.resourceManager,
      this.activeProfile,
    );
    const rig = this.model.getRig();
    if (interior && rig) {
      this.materials.registerSubtree(interior, this.activeProfile);
      this.wheelAnimator.bindSteeringWheel(rig.steeringWheel);
      this.cockpit.bindInteriorSubtree(interior, rig.steeringWheel);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    const isCockpit = mode === 'cockpit';
    this.cockpit.setCockpitCameraActive(isCockpit);
    this.cockpit.setInteriorVisibility(
      isCockpit || mode === 'hood' || mode === 'front' || mode === 'side',
    );
    if (this.exteriorArtwork) {
      this.exteriorArtwork.roofCrown.visible = !isCockpit;
    }
    if (isCockpit) {
      void this.ensureInteriorLoaded();
    }
  }

  public applyMirrorSettings(settings: MirrorSettings): void {
    this.mirrorSettings = { ...settings };
    if (this.activeProfile) {
      this.cockpit.applyMirrorSettings(this.mirrorSettings, this.activeProfile);
    }
  }

  public cycleWipers(): WiperSpeedMode {
    return this.cockpit.cycleWipers();
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.cockpit.setWiperMode(mode);
  }

  public getHeadlightMode(): HeadlightMode {
    return this.lighting.getHeadlightMode();
  }

  public setHeadlightMode(mode: HeadlightMode): HeadlightMode {
    return this.lighting.setHeadlightMode(mode);
  }

  public getCockpitStatus(): {
    wiperMode: WiperSpeedMode;
    mirrorsActive: boolean;
    mirrorPasses: number;
    mirrorFpsHz: number;
  } {
    return this.cockpit.getStatus();
  }

  public renderCockpitMirrors(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    dt: number,
  ): void {
    this.cockpit.renderMirrors(renderer, scene, vehiclePos, vehicleQuat, dt);
  }

  public update(
    dt: number,
    input: InputState,
    signedSpeedMs: number,
    physics?: TruckPhysics,
  ): void {
    this.wheelAnimator.update(dt, signedSpeedMs, input.steer, physics, false);
    this.lighting.update(
      dt,
      input,
      signedSpeedMs,
      physics ? { braking: physics.isBraking(), reversing: physics.isReversing() } : undefined,
    );
    this.cockpit.update(
      dt,
      this.wheelAnimator.getSteerAngleRad(),
      physics ? physics.telemetry.live : this.fallbackTelemetry,
      this.lighting.getState(),
    );
  }

  public getCameraAnchor(mode: CameraMode): TruckCameraAnchorPose | null {
    return this.attachments.getCameraAnchor(mode);
  }

  public toggleHeadlights(): boolean {
    return this.lighting.toggleHeadlights();
  }

  public toggleTurnSignal(side: 'left' | 'right'): TurnSignalState {
    return this.lighting.toggleTurnSignal(side);
  }

  public toggleHazards(): boolean {
    return this.lighting.toggleHazards();
  }

  public getLightingState(): TruckLightingState {
    return this.lighting.getState();
  }

  public getLod(): TruckLodTier {
    return this.model.getLod();
  }

  public getTriangleCount(): number {
    return this.model.getTriangleCount();
  }

  public reset(): void {
    this.wheelAnimator.reset();
    this.lighting.reset();
    this.cockpit.reset();
  }

  public dispose(): void {
    if (this.exteriorArtwork) {
      this.exteriorArtwork.group.removeFromParent();
      this.exteriorArtwork.dispose();
      this.exteriorArtwork = null;
    }
    this.cockpit.dispose();
    this.lighting.dispose();
    this.materials.clear();
    this.model.dispose();
  }
}
