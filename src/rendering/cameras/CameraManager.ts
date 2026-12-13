import * as THREE from 'three';
import type { CameraMode } from '@/types/engine';
import type { InspectorMoveInput } from '@/types/input';
import { clamp } from '@utils/math';
import { BonnetCamera } from './BonnetCamera';
import {
  type CameraAnchorPose,
  type CameraSettings,
  type CameraUpdateContext,
  type ChaseCameraConfig,
  DEFAULT_CAMERA_SETTINGS,
  VEHICLE_CAMERA_ORDER,
} from './CameraConfig';
import { ChaseCamera } from './ChaseCamera';
import { CinematicCamera } from './CinematicCamera';
import { CockpitCamera } from './CockpitCamera';
import { ReverseCamera } from './ReverseCamera';
import { SideCamera } from './SideCamera';

export type { CameraAnchorPose, CameraSettings, ChaseCameraConfig };
export { DEFAULT_CAMERA_SETTINGS, VEHICLE_CAMERA_ORDER };

export interface CameraUpdateExtras {
  steerInput?: number;
  accelLoad?: number;
  suspensionBump?: number;
  castObstacleRay?: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number | null;
}

/**
 * Centralized Phase 07 CameraManager orchestrating all gameplay views:
 * - COCKPIT ('cockpit') — RHD interior driver seat with bounded look, inertia & head shake
 * - CHASE ('chase') — smooth behind-truck follow, mouse orbit drag, scroll zoom & collision
 * - BONNET ('hood') — hood/bonnet road camera
 * - CINEMATIC ('front') — front 3/4 scenic angle
 * - SIDE ('side') — lateral suspension showcase angle
 * - REVERSE ('reverse') — rear-facing tailgate camera
 * - ORBIT ('orbit') — free-orbit chase variant
 * - INSPECTOR ('inspector') — terrain/world debug fly camera
 */
export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;

  private mode: CameraMode = 'chase';
  private lastVehicleMode: Exclude<CameraMode, 'inspector'> = 'chase';
  private settings: CameraSettings = { ...DEFAULT_CAMERA_SETTINGS };

  public readonly cockpitCamera = new CockpitCamera();
  public readonly chaseCamera = new ChaseCamera();
  public readonly bonnetCamera = new BonnetCamera();
  public readonly cinematicCamera = new CinematicCamera();
  public readonly sideCamera = new SideCamera();
  public readonly reverseCamera = new ReverseCamera();

  // Terrain Inspector free-camera state
  private inspectorYaw = 0;
  private inspectorPitch = -0.18;
  private inspectorSpeed = 85;
  private readonly inspectorEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly forwardScratch = new THREE.Vector3();
  private readonly rightScratch = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  // Pointer drag state for both inspector and gameplay mouse-look / orbit
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private attachedCanvas: HTMLCanvasElement | null = null;

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    if (
      this.mode !== 'inspector' &&
      this.mode !== 'cockpit' &&
      this.mode !== 'chase' &&
      this.mode !== 'orbit'
    ) {
      return;
    }
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.mode === 'inspector') {
      this.inspectorYaw -= dx * 0.0035;
      this.inspectorPitch = clamp(this.inspectorPitch - dy * 0.0035, -1.48, 1.48);
      return;
    }

    const sens = 0.0034 * this.settings.sensitivity;
    if (this.mode === 'cockpit') {
      this.cockpitCamera.addLookDelta(dx * sens, dy * sens, this.settings.invertLook);
    } else if (this.mode === 'chase' || this.mode === 'orbit') {
      this.chaseCamera.addOrbitDelta(dx * sens, dy * sens, this.settings.invertLook);
    }
  };

  private readonly handlePointerUp = (): void => {
    this.isDragging = false;
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.mode === 'inspector') {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      this.inspectorSpeed = clamp(Math.round(this.inspectorSpeed * factor), 10, 450);
    } else if (this.mode === 'chase' || this.mode === 'orbit') {
      e.preventDefault();
      this.adjustZoom(e.deltaY > 0 ? 0.9 : -0.9);
    }
  };

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.25, 11000);
    this.camera.position.set(0, 80.5, 10.4);
    this.camera.lookAt(0, 79, -24);
  }

  public applySettings(partial: Partial<CameraSettings>): void {
    const prevDefault = this.settings.defaultMode;
    this.settings = { ...this.settings, ...partial };
    this.chaseCamera.configure({
      distance: this.settings.chaseDistance,
      height: this.settings.chaseHeight,
    });
    if (partial.defaultMode && partial.defaultMode !== prevDefault && this.mode !== 'inspector') {
      this.lastVehicleMode = partial.defaultMode;
    }
  }

  public getSettings(): CameraSettings {
    return { ...this.settings };
  }

  public configureChaseCamera(config: Partial<ChaseCameraConfig>): void {
    this.chaseCamera.configure(config);
    if (config.distance !== undefined) {
      this.settings.chaseDistance = config.distance;
    }
    if (config.height !== undefined) {
      this.settings.chaseHeight = config.height;
    }
  }

  public adjustZoom(delta: number): number {
    const nextDist = this.chaseCamera.adjustZoom(delta);
    this.settings.chaseDistance = nextDist;
    return nextDist;
  }

  public attachCanvas(canvas: HTMLCanvasElement): void {
    if (this.attachedCanvas === canvas) return;
    this.detachCanvas();
    this.attachedCanvas = canvas;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public detachCanvas(): void {
    if (!this.attachedCanvas) return;
    this.attachedCanvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.attachedCanvas.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.attachedCanvas = null;
    this.isDragging = false;
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setCameraMode(mode: Exclude<CameraMode, 'inspector'>): CameraMode {
    if (this.mode === 'inspector') {
      this.setInspectorMode(false);
    }
    if (this.mode !== mode) {
      this.mode = mode;
      this.lastVehicleMode = mode;
      this.isDragging = false;
      this.snapSubCameras();
    }
    return this.mode;
  }

  public resetLook(): void {
    if (this.mode === 'cockpit') {
      this.cockpitCamera.resetLook();
    } else if (this.mode === 'chase' || this.mode === 'orbit') {
      this.chaseCamera.resetOrbit();
    }
  }

  public isInspectorMode(): boolean {
    return this.mode === 'inspector';
  }

  public getInspectorSpeed(): number {
    return this.inspectorSpeed;
  }

  public setInspectorSpeed(speed: number): void {
    this.inspectorSpeed = clamp(Math.round(speed), 10, 450);
  }

  public setInspectorMode(enabled: boolean): void {
    if (enabled && this.mode !== 'inspector') {
      this.lastVehicleMode = this.mode;
      this.mode = 'inspector';
      this.inspectorEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.inspectorYaw = this.inspectorEuler.y;
      this.inspectorPitch = clamp(this.inspectorEuler.x, -1.48, 1.48);
      this.camera.position.y += 16;
      this.isDragging = false;
    } else if (!enabled && this.mode === 'inspector') {
      this.mode = this.lastVehicleMode;
      this.isDragging = false;
      this.snapSubCameras();
    }
  }

  public teleportInspector(
    posX: number,
    posY: number,
    posZ: number,
    lookX: number,
    lookY: number,
    lookZ: number,
  ): void {
    this.camera.position.set(posX, posY, posZ);
    this.camera.lookAt(lookX, lookY, lookZ);
    this.inspectorEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.inspectorYaw = this.inspectorEuler.y;
    this.inspectorPitch = clamp(this.inspectorEuler.x, -1.48, 1.48);
  }

  public cycleMode(): CameraMode {
    if (this.mode === 'inspector') {
      this.setInspectorMode(false);
      return this.mode;
    }
    const idx = VEHICLE_CAMERA_ORDER.indexOf(this.mode);
    const next = VEHICLE_CAMERA_ORDER[(idx + 1) % VEHICLE_CAMERA_ORDER.length] ?? 'chase';
    this.mode = next;
    this.lastVehicleMode = next;
    this.isDragging = false;
    return this.mode;
  }

  public setAspect(aspect: number): void {
    if (aspect <= 0) return;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public snapToTarget(
    targetPos: THREE.Vector3,
    targetQuat: THREE.Quaternion,
    getGroundHeight?: (x: number, z: number) => number,
    getCameraAnchor?: (mode: CameraMode) => CameraAnchorPose | null,
    castObstacleRay?: CameraUpdateExtras['castObstacleRay'],
  ): void {
    if (this.mode === 'inspector') return;
    this.snapSubCameras();
    this.update(1, targetPos, targetQuat, getGroundHeight, 0, getCameraAnchor, {
      castObstacleRay,
    });
  }

  public updateInspector(dt: number, move: InspectorMoveInput, groundHeightAtCam: number): void {
    this.inspectorEuler.set(this.inspectorPitch, this.inspectorYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.inspectorEuler);

    const speed = this.inspectorSpeed * (move.boost ? 2.6 : 1.0);
    this.forwardScratch.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.rightScratch.crossVectors(this.forwardScratch, this.upAxis).normalize();

    if (move.forward !== 0) {
      this.camera.position.addScaledVector(this.forwardScratch, move.forward * speed * dt);
    }
    if (move.right !== 0) {
      this.camera.position.addScaledVector(this.rightScratch, move.right * speed * dt);
    }
    if (move.up !== 0) {
      this.camera.position.y += move.up * speed * dt;
    }

    if (this.camera.position.y < groundHeightAtCam + 2.0) {
      this.camera.position.y = groundHeightAtCam + 2.0;
    }
  }

  public update(
    dt: number,
    targetPos: THREE.Vector3,
    targetQuat: THREE.Quaternion,
    getGroundHeight?: (x: number, z: number) => number,
    speedKmh = 0,
    getCameraAnchor?: (mode: CameraMode) => CameraAnchorPose | null,
    extras?: CameraUpdateExtras,
  ): void {
    if (this.mode === 'inspector') return;

    const desiredNear = this.mode === 'cockpit' ? 0.12 : 0.25;
    if (Math.abs(this.camera.near - desiredNear) > 0.001) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    const ctx: CameraUpdateContext = {
      dt,
      targetPos,
      targetQuat,
      speedKmh,
      steerInput: extras?.steerInput,
      accelLoad: extras?.accelLoad,
      suspensionBump: extras?.suspensionBump,
      anchor: getCameraAnchor?.(this.mode) ?? null,
      settings: this.settings,
      getGroundHeight,
      castObstacleRay: extras?.castObstacleRay,
    };

    switch (this.mode) {
      case 'cockpit':
        this.cockpitCamera.update(this.camera, ctx);
        break;
      case 'hood':
        this.bonnetCamera.update(this.camera, ctx);
        break;
      case 'front':
        this.cinematicCamera.update(this.camera, ctx);
        break;
      case 'side':
        this.sideCamera.update(this.camera, ctx);
        break;
      case 'reverse':
        this.reverseCamera.update(this.camera, ctx);
        break;
      case 'orbit':
        this.chaseCamera.update(this.camera, ctx, true);
        break;
      case 'chase':
      default:
        this.chaseCamera.update(this.camera, ctx, false);
        break;
    }
  }

  private snapSubCameras(): void {
    this.chaseCamera.snap();
    this.cinematicCamera.snap();
    this.sideCamera.snap();
  }

  public dispose(): void {
    this.detachCanvas();
  }
}
