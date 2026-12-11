import type * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { QualityProfile } from '@/types/graphics';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import type { LoadedTruckRig } from '@vehicles/TruckModelLoader';
import { DashboardController } from './DashboardController';
import { DEFAULT_MIRROR_SETTINGS, MirrorSystem, type MirrorSettings } from './MirrorSystem';
import { SteeringWheelAnimator } from './SteeringWheelAnimator';
import { WindshieldController } from './WindshieldController';
import { WindshieldRainSystem } from './WindshieldRainSystem';
import { WiperAnimator, type WiperSpeedMode } from './WiperAnimator';

/**
 * Coordinates all interactive RHD Indian truck cockpit subsystems:
 * Steering wheel, dashboard gauges & gear lever, windshield optics & wipers,
 * live wing/interior mirror render targets, and camera-driven interior culling.
 */
export class CockpitManager {
  public readonly steeringWheel = new SteeringWheelAnimator();
  public readonly dashboard = new DashboardController();
  public readonly mirrors = new MirrorSystem();
  public readonly windshield = new WindshieldController();
  public readonly windshieldRain = new WindshieldRainSystem();
  public readonly wipers = new WiperAnimator();

  private interiorGroup: THREE.Object3D | null = null;
  private interiorVisible = true;
  private cockpitCameraActive = false;
  private rainIntensity = 0;
  private lightTintHex = 0xdbe8f5;

  public bindRig(
    rig: LoadedTruckRig,
    profile: QualityProfile,
    mirrorSettings: MirrorSettings = DEFAULT_MIRROR_SETTINGS,
  ): void {
    this.windshield.bindFromSubtree(rig.root);
    this.windshieldRain.bindToRig(rig.root, -1.02);
    this.windshieldRain.applyQuality(
      profile.preset !== 'LOW',
      profile.preset === 'ULTRA' ? 1.25 : profile.preset === 'HIGH' ? 1.0 : 0.75,
    );
    this.wipers.bind(
      rig.root.getObjectByName('WiperLeft') ?? null,
      rig.root.getObjectByName('WiperRight') ?? null,
    );
    this.mirrors.bindSurfaces(
      rig.root.getObjectByName('MirrorLeftSurface') ?? null,
      rig.root.getObjectByName('MirrorRightSurface') ?? null,
      rig.root.getObjectByName('MirrorInteriorSurface') ?? null,
    );
    this.mirrors.applySettings(mirrorSettings, profile);

    this.bindInteriorSubtree(rig.interiorLoaded ? rig.interiorMount : null, rig.steeringWheel);
  }

  public bindInteriorSubtree(
    interiorGroup: THREE.Object3D | null,
    steeringWheel: THREE.Object3D | null,
  ): void {
    this.interiorGroup = interiorGroup;
    this.steeringWheel.bind(steeringWheel);

    if (interiorGroup) {
      this.windshield.bindFromSubtree(interiorGroup);
      this.dashboard.bind(
        {
          screen: interiorGroup.getObjectByName('DashInstrumentScreen') ?? null,
          needleSpeed: interiorGroup.getObjectByName('NeedleSpeed') ?? null,
          needleRpm: interiorGroup.getObjectByName('NeedleRpm') ?? null,
          needleFuel: interiorGroup.getObjectByName('NeedleFuel') ?? null,
          warnEngine: interiorGroup.getObjectByName('WarnEngine') ?? null,
          warnParkBrake: interiorGroup.getObjectByName('WarnParkBrake') ?? null,
          warnHeadlight: interiorGroup.getObjectByName('WarnHeadlight') ?? null,
          warnLeftTurn: interiorGroup.getObjectByName('WarnLeftTurn') ?? null,
          warnRightTurn: interiorGroup.getObjectByName('WarnRightTurn') ?? null,
          warnCondition: interiorGroup.getObjectByName('WarnCondition') ?? null,
        },
        interiorGroup.getObjectByName('GearLever') ?? null,
      );
      const interiorMirror = interiorGroup.getObjectByName('MirrorInteriorSurface') ?? null;
      if (interiorMirror) {
        this.mirrors.bindSurfaces(
          interiorGroup.parent?.getObjectByName('MirrorLeftSurface') ?? null,
          interiorGroup.parent?.getObjectByName('MirrorRightSurface') ?? null,
          interiorMirror,
        );
      }
      this.applyVisibility();
    }
  }

  public setCockpitCameraActive(active: boolean): void {
    this.cockpitCameraActive = active;
  }

  public setInteriorVisibility(visible: boolean): void {
    if (this.interiorVisible === visible) return;
    this.interiorVisible = visible;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    if (this.interiorGroup) {
      this.interiorGroup.visible = this.interiorVisible;
    }
  }

  public applyMirrorSettings(settings: MirrorSettings, qualityProfile: QualityProfile): void {
    this.mirrors.applySettings(settings, qualityProfile);
    this.windshieldRain.applyQuality(
      qualityProfile.preset !== 'LOW',
      qualityProfile.preset === 'ULTRA'
        ? 1.25
        : qualityProfile.preset === 'HIGH'
          ? 1.0
          : qualityProfile.preset === 'MEDIUM'
            ? 0.75
            : 0.4,
    );
  }

  public setWeatherState(params: {
    rainIntensity: number;
    moisture: number;
    lightTintHex: number;
    windshieldEnabled: boolean;
  }): void {
    this.rainIntensity = params.rainIntensity;
    this.lightTintHex = params.lightTintHex;
    this.windshield.setWeatherMoisture(params.moisture);
    this.windshieldRain.setUserEnabled(params.windshieldEnabled);
  }

  public cycleWipers(): WiperSpeedMode {
    return this.wipers.cycleMode();
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.wipers.setMode(mode);
  }

  public getStatus(): {
    wiperMode: WiperSpeedMode;
    mirrorsActive: boolean;
    mirrorPasses: number;
    mirrorFpsHz: number;
  } {
    const m = this.mirrors.getStats();
    const mirrorFpsHz = m.active ? (m.width >= 256 ? 24 : m.width >= 192 ? 18 : 12) : 0;
    return {
      wiperMode: this.wipers.getMode(),
      mirrorsActive: m.active && this.cockpitCameraActive,
      mirrorPasses: m.passes,
      mirrorFpsHz,
    };
  }

  public update(
    dt: number,
    steerAngleRad: number,
    telemetry: VehicleTelemetrySnapshot,
    lights: TruckLightingState,
  ): void {
    this.wipers.update(dt);
    this.windshieldRain.update({
      dt,
      cockpitActive: this.cockpitCameraActive,
      rainIntensity: this.rainIntensity,
      wiperNorm01: this.wipers.getSweepNorm01(),
      wiperMoving: this.wipers.isMoving(),
      lightTintHex: this.lightTintHex,
    });
    this.steeringWheel.update(steerAngleRad);
    if (this.interiorVisible && this.interiorGroup) {
      this.dashboard.update(dt, telemetry, lights);
    }
  }

  public renderMirrors(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    dt: number,
  ): void {
    this.mirrors.render(renderer, scene, vehiclePos, vehicleQuat, dt, this.cockpitCameraActive);
  }

  public reset(): void {
    this.steeringWheel.reset();
    this.dashboard.reset();
    this.wipers.reset();
    this.windshieldRain.reset();
  }

  public dispose(): void {
    this.dashboard.dispose();
    this.mirrors.dispose();
    this.windshield.clear();
    this.windshieldRain.dispose();
    this.interiorGroup = null;
  }
}
