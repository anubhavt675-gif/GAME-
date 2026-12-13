import * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { QualityProfile } from '@/types/graphics';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import type { LoadedTruckRig } from '@vehicles/TruckModelLoader';
import type { GpsRoutePoint } from './InstrumentCluster';
import { DashboardController } from './DashboardController';
import { DEFAULT_MIRROR_SETTINGS, MirrorSystem, type MirrorSettings } from './MirrorSystem';
import { SteeringWheelAnimator } from './SteeringWheelAnimator';
import { WindshieldController } from './WindshieldController';
import { WindshieldRainSystem } from './WindshieldRainSystem';
import { WiperAnimator, type WiperSpeedMode } from './WiperAnimator';

/**
 * Coordinates all interactive RHD Indian truck cockpit subsystems:
 * Steering wheel, dashboard gauges & infotainment, gear/handbrake/stalk animations,
 * windshield optics & wipers, live dual wing/interior mirror render targets,
 * day/night cabin lighting, and camera-driven interior/exterior culling.
 */
export class CockpitManager {
  public readonly steeringWheel = new SteeringWheelAnimator();
  public readonly dashboard = new DashboardController();
  public readonly mirrors = new MirrorSystem();
  public readonly windshield = new WindshieldController();
  public readonly windshieldRain = new WindshieldRainSystem();
  public readonly wipers = new WiperAnimator();

  private rigRoot: THREE.Object3D | null = null;
  private exteriorCabinNode: THREE.Object3D | null = null;
  private exteriorMirrorsNode: THREE.Object3D | null = null;
  private interiorGroup: THREE.Object3D | null = null;
  private domeLight: THREE.PointLight | null = null;
  private dashFillLight: THREE.PointLight | null = null;
  private domeLensMat: THREE.MeshStandardMaterial | null = null;

  private interiorVisible = true;
  private cockpitCameraActive = false;
  private rainIntensity = 0;
  private lightTintHex = 0xdbe8f5;
  private nightFactor01 = 0;

  public bindRig(
    rig: LoadedTruckRig,
    profile: QualityProfile,
    mirrorSettings: MirrorSettings = DEFAULT_MIRROR_SETTINGS,
  ): void {
    this.rigRoot = rig.root;
    this.exteriorCabinNode = rig.cabin;
    this.exteriorMirrorsNode = rig.mirrors;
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
    this.domeLight = null;
    this.dashFillLight = null;
    this.domeLensMat = null;

    if (interiorGroup) {
      this.windshield.bindFromSubtree(interiorGroup);
      this.dashboard.bind(
        {
          screen: interiorGroup.getObjectByName('DashInstrumentScreen') ?? null,
          needleSpeed: interiorGroup.getObjectByName('NeedleSpeed') ?? null,
          needleRpm: interiorGroup.getObjectByName('NeedleRpm') ?? null,
          needleFuel: interiorGroup.getObjectByName('NeedleFuel') ?? null,
          needleTemp: interiorGroup.getObjectByName('NeedleTemp') ?? null,
          infotainmentScreen: interiorGroup.getObjectByName('InfotainmentScreen') ?? null,
          climateDisplay: interiorGroup.getObjectByName('ClimateDisplay') ?? null,
          warnEngine: interiorGroup.getObjectByName('WarnEngine') ?? null,
          warnParkBrake: interiorGroup.getObjectByName('WarnParkBrake') ?? null,
          warnHeadlight: interiorGroup.getObjectByName('WarnHeadlight') ?? null,
          warnLeftTurn: interiorGroup.getObjectByName('WarnLeftTurn') ?? null,
          warnRightTurn: interiorGroup.getObjectByName('WarnRightTurn') ?? null,
          warnCondition: interiorGroup.getObjectByName('WarnCondition') ?? null,
        },
        interiorGroup.getObjectByName('GearLever') ?? null,
        {
          handbrakeLever: interiorGroup.getObjectByName('HandbrakeLever') ?? null,
          indicatorStalk: interiorGroup.getObjectByName('IndicatorStalk') ?? null,
          wiperStalk: interiorGroup.getObjectByName('WiperStalk') ?? null,
          hangingDice: interiorGroup.getObjectByName('HangingDice') ?? null,
        },
      );

      // Prefer high-detail cockpit dual wing mirrors when present, falling back to exterior surfaces
      const leftMain =
        interiorGroup.getObjectByName('CockpitMirrorLeftMain') ??
        this.rigRoot?.getObjectByName('MirrorLeftSurface') ??
        null;
      const rightMain =
        interiorGroup.getObjectByName('CockpitMirrorRightMain') ??
        this.rigRoot?.getObjectByName('MirrorRightSurface') ??
        null;
      const leftWide = interiorGroup.getObjectByName('CockpitMirrorLeftWide') ?? null;
      const rightWide = interiorGroup.getObjectByName('CockpitMirrorRightWide') ?? null;
      const interiorMirror = interiorGroup.getObjectByName('MirrorInteriorSurface') ?? null;

      this.mirrors.bindSurfaces(leftMain, rightMain, interiorMirror, leftWide, rightWide);

      const domeNode = interiorGroup.getObjectByName('CabinDomeLight');
      if (domeNode instanceof THREE.PointLight) {
        this.domeLight = domeNode;
      }
      const fillNode = interiorGroup.getObjectByName('DashAmbientBounceLight');
      if (fillNode instanceof THREE.PointLight) {
        this.dashFillLight = fillNode;
      }
      const lensNode = interiorGroup.getObjectByName('CabinDomeLightLens');
      if (lensNode instanceof THREE.Mesh && lensNode.material instanceof THREE.MeshStandardMaterial) {
        this.domeLensMat = lensNode.material;
      }

      this.applyInteriorLighting();
      this.applyVisibility();
    }
  }

  public setCockpitCameraActive(active: boolean): void {
    this.cockpitCameraActive = active;
    this.applyVisibility();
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
    // Hide exterior low-poly cabin shell & mirror box while inside cockpit so the
    // exterior center windshield pillar / cloudy glass / double mirror housing never obstruct view.
    if (this.exteriorCabinNode && this.interiorGroup) {
      this.exteriorCabinNode.visible = !this.cockpitCameraActive;
    }
    if (this.exteriorMirrorsNode && this.interiorGroup) {
      const hasCockpitMirrors = Boolean(
        this.interiorGroup.getObjectByName('CockpitRightWingMirror'),
      );
      this.exteriorMirrorsNode.visible = !(this.cockpitCameraActive && hasCockpitMirrors);
    }
  }

  private applyInteriorLighting(): void {
    const n = this.nightFactor01;
    this.dashboard.setNightFactor(n);
    if (this.domeLight) {
      // Warm cabin bounce keeps interior leather, dash grain & buttons crisp day and night
      this.domeLight.intensity = 0.78 + n * 0.52;
    }
    if (this.dashFillLight) {
      // Natural sky daylight entering windshield during day, dims softly at night
      this.dashFillLight.intensity = 1.45 - n * 1.05;
    }
    if (this.domeLensMat) {
      this.domeLensMat.emissiveIntensity = 0.45 + n * 0.85;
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
    nightFactor?: number;
  }): void {
    this.rainIntensity = params.rainIntensity;
    this.lightTintHex = params.lightTintHex;
    this.windshield.setWeatherMoisture(params.moisture);
    this.windshieldRain.setUserEnabled(params.windshieldEnabled);
    if (params.nightFactor !== undefined) {
      const clamped = Math.max(0, Math.min(1, params.nightFactor));
      if (Math.abs(clamped - this.nightFactor01) > 0.01) {
        this.nightFactor01 = clamped;
        this.applyInteriorLighting();
      }
    }
  }

  public cycleWipers(): WiperSpeedMode {
    return this.wipers.cycleMode();
  }

  public setWiperMode(mode: WiperSpeedMode): void {
    this.wipers.setMode(mode);
  }

  public setRoutePoints(points: readonly GpsRoutePoint[]): void {
    this.dashboard.cluster.setRoutePoints(points);
  }

  public setGpsPose(worldX: number, worldZ: number, headingRad: number): void {
    this.dashboard.cluster.setGpsPose(worldX, worldZ, headingRad);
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
      this.dashboard.update(dt, telemetry, lights, this.wipers.getMode());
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
    if (this.exteriorCabinNode) {
      this.exteriorCabinNode.visible = true;
    }
    if (this.exteriorMirrorsNode) {
      this.exteriorMirrorsNode.visible = true;
    }
    this.dashboard.dispose();
    this.mirrors.dispose();
    this.windshield.clear();
    this.windshieldRain.dispose();
    this.interiorGroup = null;
    this.rigRoot = null;
    this.exteriorCabinNode = null;
    this.exteriorMirrorsNode = null;
    this.domeLight = null;
    this.dashFillLight = null;
    this.domeLensMat = null;
  }
}
