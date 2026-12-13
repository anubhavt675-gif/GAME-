import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';

const DATA_MAP_KEYS = ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const;

/**
 * Calibrates PBR material parameters, texture color spaces, anisotropic filtering,
 * and quality preset scaling on the Indian Cargo Truck hierarchy without mutating dimensions.
 */
export class TruckMaterialManager {
  private readonly managedMaterials = new Set<THREE.MeshStandardMaterial>();
  private readonly baseRoughness = new Map<THREE.MeshStandardMaterial, number>();
  private readonly managedMeshes = new Set<THREE.Mesh>();
  private lastWetness = 0;
  private lastSnow = 0;

  public registerSubtree(root: THREE.Object3D, profile: QualityProfile): void {
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      this.managedMeshes.add(node);

      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        this.calibrateMaterial(mat, profile);
        this.managedMaterials.add(mat);
        this.baseRoughness.set(mat, mat.roughness);
      }
    });

    this.applyQuality(profile);
  }

  private calibrateMaterial(mat: THREE.MeshStandardMaterial, profile: QualityProfile): void {
    if (mat.map && mat.map.colorSpace !== THREE.SRGBColorSpace) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap && mat.emissiveMap.colorSpace !== THREE.SRGBColorSpace) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    for (const key of DATA_MAP_KEYS) {
      const tex = mat[key];
      if (tex && tex.colorSpace !== THREE.NoColorSpace) {
        tex.colorSpace = THREE.NoColorSpace;
        tex.needsUpdate = true;
      }
    }

    const name = mat.name;
    if (name.startsWith('Mat_Cockpit_')) {
      this.updateTextureAnisotropy(mat, profile.maxAnisotropy);
      return;
    }
    if (name.includes('Glass') || name.includes('Windshield')) {
      mat.transparent = true;
      mat.opacity = 0.035;
      mat.roughness = 0.04;
      mat.metalness = 0.0;
      mat.envMapIntensity = 0.08;
      mat.depthWrite = false;
    } else if (name.includes('Mirror')) {
      mat.roughness = 0.04;
      mat.metalness = 0.96;
    } else if (name.includes('Tire')) {
      mat.roughness = Math.max(mat.roughness, 0.86);
      mat.metalness = Math.min(mat.metalness, 0.04);
      // Warm dusty mountain-road tone lift on deep rubber
      mat.color.multiplyScalar(1.06);
    } else if (name.includes('Tarpaulin')) {
      mat.roughness = Math.max(mat.roughness, 0.88);
      mat.metalness = 0.02;
    } else if (name.includes('CabPaint')) {
      mat.roughness = 0.42;
      mat.metalness = 0.34;
    } else if (name.includes('CargoBody')) {
      mat.roughness = 0.76;
      mat.metalness = 0.16;
    } else if (name.includes('Chrome')) {
      mat.roughness = 0.22;
      mat.metalness = 0.92;
    }

    this.updateTextureAnisotropy(mat, profile.maxAnisotropy);
  }

  public applyQuality(profile: QualityProfile): void {
    const envScale =
      profile.preset === 'LOW'
        ? 0.45
        : profile.preset === 'MEDIUM'
          ? 0.65
          : profile.preset === 'HIGH'
            ? 0.82
            : 0.92;

    for (const mat of this.managedMaterials) {
      if (mat.name.includes('Glass') || mat.name.includes('Windshield')) {
        mat.envMapIntensity = 0.08;
      } else if (mat.name.includes('Mirror')) {
        mat.envMapIntensity = Math.min(1.0, envScale + 0.15);
      } else {
        mat.envMapIntensity = envScale;
      }
      this.updateTextureAnisotropy(mat, profile.maxAnisotropy);
    }

    const castExteriorShadow = profile.shadowsEnabled && profile.preset !== 'LOW';
    for (const mesh of this.managedMeshes) {
      const isTransparent =
        mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.transparent;
      const isContactPlane = mesh.name === 'VehicleContactShadow';
      mesh.castShadow = castExteriorShadow && !isTransparent && !isContactPlane;
      mesh.receiveShadow = profile.shadowsEnabled && !isContactPlane;
    }
  }

  private updateTextureAnisotropy(mat: THREE.MeshStandardMaterial, anisotropy: number): void {
    const clamped = Math.max(1, anisotropy);
    const apply = (tex: THREE.Texture | null): void => {
      if (!tex) return;
      if (tex.anisotropy !== clamped) {
        tex.anisotropy = clamped;
        tex.needsUpdate = true;
      }
    };
    apply(mat.map);
    apply(mat.normalMap);
    apply(mat.roughnessMap);
    apply(mat.metalnessMap);
    apply(mat.aoMap);
    apply(mat.emissiveMap);
  }

  public setWeatherConditions(wetness01: number, snow01: number): void {
    const wet = Math.max(0, Math.min(1, wetness01));
    const snow = Math.max(0, Math.min(1, snow01));
    if (Math.abs(wet - this.lastWetness) < 0.01 && Math.abs(snow - this.lastSnow) < 0.01) {
      return;
    }
    this.lastWetness = wet;
    this.lastSnow = snow;

    for (const mat of this.managedMaterials) {
      const name = mat.name;
      if (name.includes('Glass') || name.includes('Mirror') || name.includes('Headlight')) continue;
      const baseR = this.baseRoughness.get(mat) ?? mat.roughness;
      if (name.includes('CabPaint') || name.includes('CargoBody') || name.includes('Tarpaulin')) {
        mat.roughness = Math.max(0.14, baseR * (1 - wet * 0.56) + snow * 0.08);
      } else if (name.includes('Tire')) {
        mat.roughness = Math.max(0.45, baseR * (1 - wet * 0.35));
      }
    }
  }

  public applyPaintLivery(hexColor: number): void {
    for (const mat of this.managedMaterials) {
      if (mat.name.includes('CabPaint')) {
        mat.color.setHex(hexColor);
        mat.needsUpdate = true;
      }
    }
  }

  public clear(): void {
    this.managedMaterials.clear();
    this.baseRoughness.clear();
    this.managedMeshes.clear();
  }
}
