import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { QualityProfile } from '@/types/graphics';
import type { VegetationSpeciesId } from './VegetationTypes';

export interface LoadedPrimitiveAsset {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  isWindSway: boolean;
}

export type LoadedSpeciesId = VegetationSpeciesId | 'pine_deodar_lod1';

const SPECIES_GLB_URLS: Record<LoadedSpeciesId, string> = {
  pine_deodar_tall: '/models/environment/pine_deodar_tall.glb',
  pine_deodar_mid: '/models/environment/pine_deodar_mid.glb',
  pine_spruce_alpine: '/models/environment/pine_spruce_alpine.glb',
  pine_deodar_lod1: '/models/environment/pine_deodar_lod1.glb',
  rock_granite_01: '/models/environment/rock_granite_01.glb',
  boulder_alpine_02: '/models/environment/boulder_alpine_02.glb',
  stone_cluster_03: '/models/environment/stone_cluster_03.glb',
  grass_cluster_01: '/models/environment/grass_cluster_01.glb',
  alpine_bush_01: '/models/environment/alpine_bush_01.glb',
};

export class VegetationAssetLoader {
  public readonly windTimeUniform = { value: 0 };
  public readonly windStrengthUniform = { value: 0.25 };
  public readonly snowTintUniform = { value: 0 };
  private readonly loadedAssets = new Map<LoadedSpeciesId, LoadedPrimitiveAsset[]>();

  public async loadAll(
    resourceManager: ResourceManager,
    profile: QualityProfile,
  ): Promise<{ assets: Map<LoadedSpeciesId, LoadedPrimitiveAsset[]>; allFromGlb: boolean }> {
    let allFromGlb = true;
    const entries = Object.entries(SPECIES_GLB_URLS) as Array<[LoadedSpeciesId, string]>;

    await Promise.all(
      entries.map(async ([species, url]) => {
        try {
          const gltf = await resourceManager.loadGLTF(url);
          const primitives: LoadedPrimitiveAsset[] = [];

          gltf.scene.traverse((child) => {
            if (child instanceof THREE.Mesh && child.geometry) {
              const rawMat = Array.isArray(child.material) ? child.material[0] : child.material;
              const stdMat =
                rawMat instanceof THREE.MeshStandardMaterial
                  ? rawMat.clone()
                  : new THREE.MeshStandardMaterial({ color: 0x5c6e4b, roughness: 0.88 });

              const matName = stdMat.name.toLowerCase();
              const isFoliage =
                matName.includes('foliage') ||
                matName.includes('grass') ||
                matName.includes('bush') ||
                matName.includes('lod1') ||
                stdMat.alphaTest > 0;

              if (isFoliage) {
                stdMat.alphaTest = Math.max(0.36, stdMat.alphaTest || 0.38);
                stdMat.transparent = false;
                stdMat.side = THREE.DoubleSide;
                stdMat.envMapIntensity = 0.68;
              }
              stdMat.color.setHex(0xffffff);
              if (stdMat.map) {
                stdMat.map.colorSpace = THREE.SRGBColorSpace;
                stdMat.map.needsUpdate = true;
              }

              this.configureMaterialMapsAnisotropy(stdMat, profile.maxAnisotropy);

              const windStrength =
                species === 'grass_cluster_01'
                  ? 0.075
                  : species === 'alpine_bush_01'
                    ? 0.05
                    : isFoliage && species !== 'pine_deodar_lod1'
                      ? 0.04
                      : 0;

              if (isFoliage) {
                this.configureFoliageShader(stdMat, windStrength, species === 'grass_cluster_01');
              }

              primitives.push({
                geometry: child.geometry.clone(),
                material: stdMat,
                isWindSway: windStrength > 0,
              });
            }
          });

          if (primitives.length > 0) {
            this.loadedAssets.set(species, primitives);
            return;
          }
          allFromGlb = false;
          this.loadedAssets.set(species, this.buildFallbackAsset(species));
        } catch (err) {
          allFromGlb = false;
          console.warn(`[VegetationAssetLoader] Fallback used for "${species}":`, err);
          this.loadedAssets.set(species, this.buildFallbackAsset(species));
        }
      }),
    );

    return { assets: this.loadedAssets, allFromGlb };
  }

  public applyQuality(profile: QualityProfile): void {
    for (const primitives of this.loadedAssets.values()) {
      for (const p of primitives) {
        this.configureMaterialMapsAnisotropy(p.material, profile.maxAnisotropy);
      }
    }
  }

  private configureMaterialMapsAnisotropy(
    mat: THREE.MeshStandardMaterial,
    anisotropy: number,
  ): void {
    const maps = [mat.map, mat.normalMap, mat.roughnessMap];
    for (const tex of maps) {
      if (tex) {
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
      }
    }
  }

  private configureFoliageShader(
    mat: THREE.MeshStandardMaterial,
    amplitude: number,
    isGrass: boolean,
  ): void {
    const timeUniform = this.windTimeUniform;
    const strengthUniform = this.windStrengthUniform;
    const snowUniform = this.snowTintUniform;
    mat.customProgramCacheKey = () =>
      `hts-foliage-v3-${amplitude.toFixed(3)}-${isGrass ? 'g' : 't'}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = timeUniform;
      shader.uniforms.uWindStrength = strengthUniform;
      shader.uniforms.uSnowTint = snowUniform;
      shader.uniforms.uWindAmp = { value: amplitude };
      shader.uniforms.uHeightScale = { value: isGrass ? 2.0 : 0.25 };

      if (amplitude > 0) {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
uniform float uWindTime;
uniform float uWindStrength;
uniform float uWindAmp;
uniform float uHeightScale;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
float windHeightW = clamp(position.y * uHeightScale, 0.0, 1.0);
#ifdef USE_INSTANCING
  float windPhase = instanceMatrix[3][0] * 0.27 + instanceMatrix[3][2] * 0.31;
#else
  float windPhase = position.x + position.z;
#endif
float dynAmp = uWindAmp * (0.65 + uWindStrength * 2.15);
float gustSpeed = 1.45 + uWindStrength * 1.1;
transformed.x += sin(uWindTime * gustSpeed + windPhase + position.y * 0.35) * dynAmp * windHeightW;
transformed.z += cos(uWindTime * (gustSpeed * 0.78) + windPhase * 1.3) * (dynAmp * 0.65) * windHeightW;`,
          );
      }

      // Prevent DoubleSide backface normal flip + gentle sun scatter + winter frost dust
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnowTint;')
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
if (!gl_FrontFacing) {
  normal = -normal;
}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), clamp(uSnowTint * 0.42, 0.0, 0.42));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * 0.14;`,
        );
    };
  }

  private buildFallbackAsset(species: LoadedSpeciesId): LoadedPrimitiveAsset[] {
    const isRock =
      species === 'rock_granite_01' ||
      species === 'boulder_alpine_02' ||
      species === 'stone_cluster_03';
    const geo = isRock
      ? new THREE.DodecahedronGeometry(0.95, 1)
      : species === 'grass_cluster_01'
        ? new THREE.PlaneGeometry(0.6, 0.5)
        : new THREE.DodecahedronGeometry(1.4, 1);

    if (!isRock) {
      geo.translate(0, 1.2, 0);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: isRock ? 0x706e6a : 0x3b5934,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    return [{ geometry: geo, material: mat, isWindSway: false }];
  }

  public dispose(): void {
    for (const primitives of this.loadedAssets.values()) {
      for (const p of primitives) {
        p.geometry.dispose();
        p.material.dispose();
      }
    }
    this.loadedAssets.clear();
  }
}
