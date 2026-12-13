import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';

export type MirrorQualitySetting = 'AUTO' | 'OFF' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface MirrorSettings {
  enabled: boolean;
  quality: MirrorQualitySetting;
}

export const DEFAULT_MIRROR_SETTINGS: MirrorSettings = {
  enabled: true,
  quality: 'AUTO',
};

interface ResolvedMirrorProfile {
  active: boolean;
  width: number;
  height: number;
  intervalS: number;
  farClipM: number;
}

/**
 * Renders lightweight offscreen WebGLRenderTarget textures for the left and right truck wing mirrors
 * (plus the overhead rear-view surface) only while cockpit mirror views are active and visible.
 * Staggers left/right updates and disables itself completely on LOW presets to preserve GPU headroom.
 */
export class MirrorSystem {
  private readonly leftCam = new THREE.PerspectiveCamera(44, 0.5, 0.5, 420);
  private readonly rightCam = new THREE.PerspectiveCamera(44, 0.5, 0.5, 420);
  private readonly rightWideCam = new THREE.PerspectiveCamera(66, 1.0, 0.5, 300);

  private leftTarget: THREE.WebGLRenderTarget | null = null;
  private rightTarget: THREE.WebGLRenderTarget | null = null;
  private rightWideTarget: THREE.WebGLRenderTarget | null = null;
  private currentResolutionKey = '';

  private leftSurface: THREE.Object3D | null = null;
  private rightSurface: THREE.Object3D | null = null;
  private leftWideSurface: THREE.Object3D | null = null;
  private rightWideSurface: THREE.Object3D | null = null;
  private interiorSurface: THREE.Object3D | null = null;

  private settings: MirrorSettings = { ...DEFAULT_MIRROR_SETTINGS };
  private qualityProfile: QualityProfile | null = null;
  private resolved: ResolvedMirrorProfile = {
    active: false,
    width: 128,
    height: 192,
    intervalS: 1 / 15,
    farClipM: 320,
  };

  private accumulatorS = 0;
  private renderSlot = 0;
  private activePassCount = 0;
  private lastRenderCostMs = 0;

  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpLookPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly leftOffsetLocal = new THREE.Vector3(-1.32, 1.24, -2.55);
  private readonly rightOffsetLocal = new THREE.Vector3(1.32, 1.24, -2.55);
  private readonly leftLookLocal = new THREE.Vector3(-1.46, 0.94, 26);
  private readonly rightLookLocal = new THREE.Vector3(1.46, 0.94, 26);
  private readonly rightWideLookLocal = new THREE.Vector3(2.2, 0.55, 16);
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  public bindSurfaces(
    left: THREE.Object3D | null,
    right: THREE.Object3D | null,
    interior: THREE.Object3D | null,
    leftWide: THREE.Object3D | null = null,
    rightWide: THREE.Object3D | null = null,
  ): void {
    this.leftSurface = left;
    this.rightSurface = right;
    this.interiorSurface = interior;
    this.leftWideSurface = leftWide;
    this.rightWideSurface = rightWide;
    this.applyTexturesToSurfaces();
  }

  public applySettings(settings: MirrorSettings, qualityProfile: QualityProfile): void {
    this.settings = { ...settings };
    this.qualityProfile = qualityProfile;
    this.resolved = this.resolveProfile(settings, qualityProfile);

    if (!this.resolved.active) {
      this.disposeRenderTargets();
      this.restoreStaticMirrorMaterials();
      return;
    }

    const key = `${this.resolved.width}x${this.resolved.height}`;
    if (
      key !== this.currentResolutionKey ||
      !this.leftTarget ||
      !this.rightTarget ||
      !this.rightWideTarget
    ) {
      this.disposeRenderTargets();
      this.leftTarget = this.createTarget(this.resolved.width, this.resolved.height);
      this.rightTarget = this.createTarget(this.resolved.width, this.resolved.height);
      const wideSize = Math.min(256, this.resolved.width);
      this.rightWideTarget = this.createTarget(wideSize, wideSize);
      this.currentResolutionKey = key;
    }

    this.leftCam.far = this.resolved.farClipM;
    this.leftCam.updateProjectionMatrix();
    this.rightCam.far = this.resolved.farClipM;
    this.rightCam.updateProjectionMatrix();
    this.rightWideCam.far = Math.min(300, this.resolved.farClipM);
    this.rightWideCam.updateProjectionMatrix();
    this.applyTexturesToSurfaces();
  }

  private resolveProfile(
    settings: MirrorSettings,
    qualityProfile: QualityProfile,
  ): ResolvedMirrorProfile {
    if (!settings.enabled || settings.quality === 'OFF') {
      return { active: false, width: 128, height: 192, intervalS: 1, farClipM: 250 };
    }

    const effective =
      settings.quality === 'AUTO'
        ? qualityProfile.preset === 'LOW'
          ? 'OFF'
          : qualityProfile.preset === 'MEDIUM'
            ? 'LOW'
            : qualityProfile.preset === 'HIGH'
              ? 'MEDIUM'
              : 'HIGH'
        : settings.quality;

    if (effective === 'OFF') {
      return { active: false, width: 128, height: 192, intervalS: 1, farClipM: 250 };
    }
    if (effective === 'LOW') {
      return { active: true, width: 128, height: 256, intervalS: 1 / 10, farClipM: 260 };
    }
    if (effective === 'MEDIUM') {
      return { active: true, width: 192, height: 384, intervalS: 1 / 12, farClipM: 340 };
    }
    return { active: true, width: 256, height: 512, intervalS: 1 / 15, farClipM: 420 };
  }

  private createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.wrapS = THREE.RepeatWrapping;
    rt.texture.repeat.set(-1, 1);
    rt.texture.offset.set(1, 0);
    return rt;
  }

  private applyTexturesToSurfaces(): void {
    if (!this.resolved.active || !this.leftTarget || !this.rightTarget) {
      this.restoreStaticMirrorMaterials();
      return;
    }
    this.assignTargetTexture(this.leftSurface, this.leftTarget.texture);
    this.assignTargetTexture(this.leftWideSurface, this.leftTarget.texture);
    this.assignTargetTexture(this.rightSurface, this.rightTarget.texture);
    this.assignTargetTexture(
      this.rightWideSurface,
      (this.rightWideTarget ?? this.rightTarget).texture,
    );
    this.assignTargetTexture(this.interiorSurface, this.rightTarget.texture);
  }

  private assignTargetTexture(surface: THREE.Object3D | null, texture: THREE.Texture): void {
    if (!surface) return;
    surface.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        m.color.setHex(0xffffff);
        m.map = texture;
        m.emissiveMap = texture;
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.92;
        m.metalness = 0.04;
        m.roughness = 0.12;
        m.needsUpdate = true;
      }
    });
  }

  private restoreStaticMirrorMaterials(): void {
    for (const surface of [
      this.leftSurface,
      this.leftWideSurface,
      this.rightSurface,
      this.rightWideSurface,
      this.interiorSurface,
    ]) {
      if (!surface) continue;
      surface.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          m.map = null;
          m.emissiveMap = null;
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
          m.metalness = 0.94;
          m.roughness = 0.06;
          m.needsUpdate = true;
        }
      });
    }
  }

  /**
   * Executes staggered low-res offscreen mirror renders when cockpit view is active.
   * Must run before the primary frame render so renderer.info stats remain cleanly scoped to main view.
   */
  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    vehiclePos: THREE.Vector3,
    vehicleQuat: THREE.Quaternion,
    dt: number,
    cockpitVisible: boolean,
  ): void {
    if (!cockpitVisible || !this.resolved.active || !this.leftTarget || !this.rightTarget) {
      this.activePassCount = 0;
      return;
    }

    this.accumulatorS += dt;
    if (this.accumulatorS < this.resolved.intervalS) {
      return;
    }
    this.accumulatorS = 0;

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;

    // Prevent recursive mirror feedback
    const lVis = this.leftSurface?.visible ?? false;
    const lwVis = this.leftWideSurface?.visible ?? false;
    const rVis = this.rightSurface?.visible ?? false;
    const rwVis = this.rightWideSurface?.visible ?? false;
    const iVis = this.interiorSurface?.visible ?? false;
    if (this.leftSurface) this.leftSurface.visible = false;
    if (this.leftWideSurface) this.leftWideSurface.visible = false;
    if (this.rightSurface) this.rightSurface.visible = false;
    if (this.rightWideSurface) this.rightWideSurface.visible = false;
    if (this.interiorSurface) this.interiorSurface.visible = false;

    this.upVec.set(0, 1, 0).applyQuaternion(vehicleQuat).normalize();
    this.tmpQuat.copy(vehicleQuat);

    const slot = this.renderSlot % 3;
    if (slot === 0) {
      // Primary right-side main mirror (highest priority for RHD driver)
      this.tmpWorldPos.copy(this.rightOffsetLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.tmpLookPos.copy(this.rightLookLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.rightCam.position.copy(this.tmpWorldPos);
      this.rightCam.up.copy(this.upVec);
      this.rightCam.lookAt(this.tmpLookPos);

      renderer.setRenderTarget(this.rightTarget);
      renderer.clear(true, true, false);
      renderer.render(scene, this.rightCam);
    } else if (slot === 1 && this.rightWideTarget) {
      // Secondary right-side wide-angle convex mirror (256x256, wider blind-spot FOV)
      this.tmpWorldPos.copy(this.rightOffsetLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.tmpWorldPos.y -= 0.14;
      this.tmpLookPos.copy(this.rightWideLookLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.rightWideCam.position.copy(this.tmpWorldPos);
      this.rightWideCam.up.copy(this.upVec);
      this.rightWideCam.lookAt(this.tmpLookPos);

      renderer.setRenderTarget(this.rightWideTarget);
      renderer.clear(true, true, false);
      renderer.render(scene, this.rightWideCam);
    } else {
      // Left-side passenger wing mirror
      this.tmpWorldPos.copy(this.leftOffsetLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.tmpLookPos.copy(this.leftLookLocal).applyQuaternion(this.tmpQuat).add(vehiclePos);
      this.leftCam.position.copy(this.tmpWorldPos);
      this.leftCam.up.copy(this.upVec);
      this.leftCam.lookAt(this.tmpLookPos);

      renderer.setRenderTarget(this.leftTarget);
      renderer.clear(true, true, false);
      renderer.render(scene, this.leftCam);
    }

    this.renderSlot = (this.renderSlot + 1) % 3;
    this.activePassCount++;

    if (this.leftSurface) this.leftSurface.visible = lVis;
    if (this.leftWideSurface) this.leftWideSurface.visible = lwVis;
    if (this.rightSurface) this.rightSurface.visible = rVis;
    if (this.rightWideSurface) this.rightWideSurface.visible = rwVis;
    if (this.interiorSurface) this.interiorSurface.visible = iVis;

    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    if (typeof performance !== 'undefined') {
      this.lastRenderCostMs = performance.now() - t0;
    }
  }

  public isDynamicActive(): boolean {
    return this.resolved.active;
  }

  public getStats(): {
    active: boolean;
    width: number;
    height: number;
    passes: number;
    lastMs: number;
  } {
    return {
      active: this.resolved.active,
      width: this.resolved.width,
      height: this.resolved.height,
      passes: this.activePassCount,
      lastMs: Number(this.lastRenderCostMs.toFixed(2)),
    };
  }

  public getSettings(): MirrorSettings {
    return { ...this.settings };
  }

  public getQualityProfile(): QualityProfile | null {
    return this.qualityProfile;
  }

  private disposeRenderTargets(): void {
    this.leftTarget?.dispose();
    this.rightTarget?.dispose();
    this.rightWideTarget?.dispose();
    this.leftTarget = null;
    this.rightTarget = null;
    this.rightWideTarget = null;
    this.currentResolutionKey = '';
  }

  public dispose(): void {
    this.disposeRenderTargets();
    this.leftSurface = null;
    this.leftWideSurface = null;
    this.rightSurface = null;
    this.rightWideSurface = null;
    this.interiorSurface = null;
  }
}
