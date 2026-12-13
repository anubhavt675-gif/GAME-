import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { QualityProfile } from '@/types/graphics';
import { disposeMaterial } from '@utils/disposal';
import { resolveTruckLodForQuality, type TruckLodTier, type TruckModelConfig } from './TruckConfig';
import { TruckModelLoader, type LoadedTruckRig } from './TruckModelLoader';

function disposeClonedRigSafely(rig: LoadedTruckRig): void {
  if (rig.interiorRoot) {
    rig.interiorRoot.removeFromParent();
    rig.interiorRoot = null;
  }
  if (rig.disposeInterior) {
    rig.disposeInterior();
    rig.disposeInterior = null;
  }
  rig.root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (rig.isFallback && child.geometry instanceof THREE.BufferGeometry) {
      child.geometry.dispose();
    }
    if (Array.isArray(child.material)) {
      for (const m of child.material) {
        if (m instanceof THREE.Material) {
          if (rig.isFallback) {
            disposeMaterial(m);
          } else {
            // Preserve shared ResourceManager-cached GLTF textures while freeing cloned material programs
            m.dispose();
          }
        }
      }
    } else if (child.material instanceof THREE.Material) {
      if (rig.isFallback) {
        disposeMaterial(child.material);
      } else {
        child.material.dispose();
      }
    }
  });
}

/**
 * Owns the mounted TruckRoot scene subtree, contact AO shadow quad, LOD switching across
 * LOW / MEDIUM / HIGH tiers, and lazy interior GLB hydration.
 */
export class TruckModel {
  public readonly container = new THREE.Group();
  private readonly loader = new TruckModelLoader();
  private readonly config: TruckModelConfig;
  private readonly visualOffsetY: number;

  private activeRig: LoadedTruckRig | null = null;
  private contactShadowPlane: THREE.Mesh | null = null;
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private interiorLoadingPromise: Promise<THREE.Object3D | null> | null = null;
  private lodSwapToken = 0;

  constructor(config: TruckModelConfig, visualOffsetY: number) {
    this.config = config;
    this.visualOffsetY = visualOffsetY;
    this.container.name = 'TruckVisualContainer';
    this.container.position.set(0, visualOffsetY, 0);
    this.createContactShadow();
  }

  private createContactShadow(): void {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 60);
      grad.addColorStop(0.0, 'rgba(8, 10, 14, 0.72)');
      grad.addColorStop(0.55, 'rgba(8, 10, 14, 0.42)');
      grad.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
      ctx.fillStyle = grad;
      ctx.save();
      ctx.translate(64, 128);
      ctx.scale(0.95, 1.95);
      ctx.translate(-64, -128);
      ctx.fillRect(0, 0, 128, 256);
      ctx.restore();
    }

    this.contactShadowTex = new THREE.CanvasTexture(canvas);
    this.contactShadowTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 9.6), mat);
    plane.name = 'VehicleContactShadow';
    plane.rotation.x = -Math.PI * 0.5;
    plane.position.set(0, 0.03, 0);
    this.contactShadowPlane = plane;
    this.container.add(plane);
  }

  public async loadForQuality(
    resourceManager: ResourceManager,
    profile: QualityProfile,
    onProgress?: (ratio: number) => void,
  ): Promise<LoadedTruckRig> {
    const lod = resolveTruckLodForQuality(profile.preset);
    const token = ++this.lodSwapToken;

    const rig = await this.loader.loadExterior(resourceManager, this.config, lod, onProgress);
    if (token !== this.lodSwapToken) {
      disposeClonedRigSafely(rig);
      return this.activeRig ?? rig;
    }

    if (this.activeRig) {
      this.activeRig.root.removeFromParent();
      disposeClonedRigSafely(this.activeRig);
    }

    this.activeRig = rig;
    this.container.add(rig.root);

    // Mount our lightweight procedural 3D RHD cockpit immediately on all quality tiers
    // so switching to Cockpit view is instant with zero race conditions.
    await this.ensureInteriorLoaded(resourceManager, profile);

    return rig;
  }

  public async ensureInteriorLoaded(
    resourceManager: ResourceManager,
    profile?: QualityProfile,
  ): Promise<THREE.Object3D | null> {
    const preset = profile?.preset ?? 'HIGH';
    const maxAniso = profile?.maxAnisotropy ?? 4;
    if (!this.activeRig) {
      return null;
    }
    if (
      this.activeRig.interiorLoaded &&
      this.activeRig.interiorQuality === preset &&
      this.activeRig.interiorRoot
    ) {
      return this.activeRig.interiorRoot;
    }
    if (this.interiorLoadingPromise) {
      return this.interiorLoadingPromise;
    }
    this.interiorLoadingPromise = this.loader
      .loadInteriorIntoRig(resourceManager, this.config, this.activeRig, preset, maxAniso)
      .finally(() => {
        this.interiorLoadingPromise = null;
      });
    return this.interiorLoadingPromise;
  }

  public getRig(): LoadedTruckRig | null {
    return this.activeRig;
  }

  public getLod(): TruckLodTier {
    return this.activeRig?.lod ?? 'MEDIUM';
  }

  public getTriangleCount(): number {
    return this.activeRig?.triangleCount ?? 0;
  }

  public getVisualOffsetY(): number {
    return this.visualOffsetY;
  }

  public dispose(): void {
    this.lodSwapToken++;
    if (this.activeRig) {
      this.activeRig.root.removeFromParent();
      disposeClonedRigSafely(this.activeRig);
      this.activeRig = null;
    }
    if (this.contactShadowPlane) {
      this.contactShadowPlane.removeFromParent();
      this.contactShadowPlane.geometry.dispose();
      if (this.contactShadowPlane.material instanceof THREE.Material) {
        this.contactShadowPlane.material.dispose();
      }
      this.contactShadowPlane = null;
    }
    this.contactShadowTex?.dispose();
    this.contactShadowTex = null;
  }
}
