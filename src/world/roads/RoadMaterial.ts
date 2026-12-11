import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { RoadQualitySettings } from './RoadTypes';

export class RoadMaterial {
  public readonly asphaltMaterial: THREE.MeshStandardMaterial;
  public readonly shoulderMaterial: THREE.MeshStandardMaterial;
  public readonly markingWhiteMaterial: THREE.MeshStandardMaterial;
  public readonly markingAmberMaterial: THREE.MeshStandardMaterial;
  public readonly concreteBarrierMaterial: THREE.MeshStandardMaterial;
  public readonly guardrailMaterial: THREE.MeshStandardMaterial;
  public readonly postMaterial: THREE.MeshStandardMaterial;
  public readonly reflectorWhiteMaterial: THREE.MeshStandardMaterial;
  public readonly reflectorAmberMaterial: THREE.MeshStandardMaterial;
  public readonly signFaceMaterial: THREE.MeshStandardMaterial;
  public readonly signPoleMaterial: THREE.MeshStandardMaterial;

  private readonly loadedTextures: THREE.Texture[] = [];
  private readonly asphaltNormalMap: THREE.Texture;
  private readonly shoulderNormalMap: THREE.Texture;

  private constructor(
    textures: {
      all: THREE.Texture[];
      asphaltAlbedo: THREE.Texture;
      asphaltNormal: THREE.Texture;
      asphaltRoughness: THREE.Texture;
      shoulderAlbedo: THREE.Texture;
      shoulderNormal: THREE.Texture;
      shoulderRoughness: THREE.Texture;
      barrierAlbedo: THREE.Texture;
      signAlbedo: THREE.Texture;
    },
    profile: QualityProfile,
    roadQuality: RoadQualitySettings,
  ) {
    this.loadedTextures = textures.all;
    this.asphaltNormalMap = textures.asphaltNormal;
    this.shoulderNormalMap = textures.shoulderNormal;

    this.asphaltMaterial = new THREE.MeshStandardMaterial({
      name: 'HimalayanAsphaltPBR',
      map: textures.asphaltAlbedo,
      normalMap: roadQuality.enableNormalMaps ? textures.asphaltNormal : null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.asphaltRoughness,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.45,
      side: THREE.FrontSide,
    });

    this.shoulderMaterial = new THREE.MeshStandardMaterial({
      name: 'HimalayanShoulderGravelPBR',
      map: textures.shoulderAlbedo,
      normalMap: roadQuality.enableNormalMaps ? textures.shoulderNormal : null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: textures.shoulderRoughness,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.36,
      transparent: true,
      depthWrite: true,
      alphaTest: 0.04,
      side: THREE.FrontSide,
    });
    // Feather outer shoulder skirt edges into adjacent alpine grass/soil
    this.shoulderMaterial.customProgramCacheKey = () => 'himalayan-shoulder-feather-v1';
    this.shoulderMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `float outerEdgeDist = min(vMapUv.x, 1.0 - vMapUv.x);
float edgeNoise = fract(sin(dot(floor(vMapUv * 24.0), vec2(12.9898, 78.233))) * 43758.5453) * 0.14;
diffuseColor.a *= smoothstep(0.02, 0.30, outerEdgeDist + edgeNoise);
#include <alphatest_fragment>`,
      );
    };

    this.markingWhiteMaterial = new THREE.MeshStandardMaterial({
      name: 'RoadMarkingWhite',
      color: 0xb6b2a6,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.markingAmberMaterial = new THREE.MeshStandardMaterial({
      name: 'RoadMarkingAmber',
      color: 0xb88326,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.concreteBarrierMaterial = new THREE.MeshStandardMaterial({
      name: 'RedWhiteConcreteBarrier',
      map: textures.barrierAlbedo,
      roughness: 0.88,
      metalness: 0.03,
    });

    this.guardrailMaterial = new THREE.MeshStandardMaterial({
      name: 'MetalGuardrail',
      color: 0x9aa3ad,
      roughness: 0.44,
      metalness: 0.72,
    });

    this.postMaterial = new THREE.MeshStandardMaterial({
      name: 'DelineatorPost',
      color: 0xd8dad6,
      roughness: 0.62,
      metalness: 0.12,
    });

    this.reflectorWhiteMaterial = new THREE.MeshStandardMaterial({
      name: 'ReflectorWhite',
      color: 0xd0d4da,
      emissive: 0x70859c,
      emissiveIntensity: 0.06,
      roughness: 0.35,
      metalness: 0.15,
    });

    this.reflectorAmberMaterial = new THREE.MeshStandardMaterial({
      name: 'ReflectorAmber',
      color: 0xcc8e2a,
      emissive: 0xb86b14,
      emissiveIntensity: 0.12,
      roughness: 0.35,
      metalness: 0.15,
    });

    this.signFaceMaterial = new THREE.MeshStandardMaterial({
      name: 'CurveWarningSignFace',
      map: textures.signAlbedo,
      roughness: 0.52,
      metalness: 0.08,
    });

    this.signPoleMaterial = new THREE.MeshStandardMaterial({
      name: 'SignPoleMetal',
      color: 0x5c646d,
      roughness: 0.55,
      metalness: 0.65,
    });

    this.applyQuality(profile, roadQuality);
  }

  public static async create(
    profile: QualityProfile,
    roadQuality: RoadQualitySettings,
  ): Promise<RoadMaterial> {
    const loader = new THREE.TextureLoader();
    const allTextures: THREE.Texture[] = [];

    const makeFallback = (rgba: [number, number, number, number], isColor: boolean) => {
      const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      allTextures.push(tex);
      return tex;
    };

    const loadTex = async (
      url: string,
      isColor: boolean,
      clampU: boolean,
      fallbackRgba: [number, number, number, number],
      repeatX = 1,
      repeatY = 1,
    ): Promise<THREE.Texture> => {
      try {
        const tex = await loader.loadAsync(url);
        tex.wrapS = clampU ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = profile.maxAnisotropy;
        tex.needsUpdate = true;
        allTextures.push(tex);
        return tex;
      } catch {
        return makeFallback(fallbackRgba, isColor);
      }
    };

    const base = '/assets/textures/roads';
    const [
      asphaltAlbedo,
      asphaltNormal,
      asphaltRoughness,
      shoulderAlbedo,
      shoulderNormal,
      shoulderRoughness,
      barrierAlbedo,
      signAlbedo,
    ] = await Promise.all([
      loadTex(`${base}/asphalt_albedo.webp`, true, true, [58, 61, 66, 255]),
      loadTex(`${base}/asphalt_normal.webp`, false, true, [128, 128, 255, 255]),
      loadTex(`${base}/asphalt_roughness.webp`, false, true, [220, 220, 220, 255]),
      loadTex(`${base}/road_shoulder_albedo.webp`, true, false, [118, 108, 92, 255], 1, 1),
      loadTex(`${base}/road_shoulder_normal.webp`, false, false, [128, 128, 255, 255], 1, 1),
      loadTex(`${base}/road_shoulder_roughness.webp`, false, false, [235, 235, 235, 255], 1, 1),
      loadTex(`${base}/concrete_barrier_albedo.webp`, true, true, [180, 58, 48, 255]),
      loadTex(`${base}/curve_sign_albedo.webp`, true, true, [229, 162, 24, 255]),
    ]);

    return new RoadMaterial(
      {
        all: allTextures,
        asphaltAlbedo,
        asphaltNormal,
        asphaltRoughness,
        shoulderAlbedo,
        shoulderNormal,
        shoulderRoughness,
        barrierAlbedo,
        signAlbedo,
      },
      profile,
      roadQuality,
    );
  }

  public applyQuality(profile: QualityProfile, roadQuality: RoadQualitySettings): void {
    const targetAsphaltNormal = roadQuality.enableNormalMaps ? this.asphaltNormalMap : null;
    if (this.asphaltMaterial.normalMap !== targetAsphaltNormal) {
      this.asphaltMaterial.normalMap = targetAsphaltNormal;
      this.asphaltMaterial.needsUpdate = true;
    }

    const targetShoulderNormal = roadQuality.enableNormalMaps ? this.shoulderNormalMap : null;
    if (this.shoulderMaterial.normalMap !== targetShoulderNormal) {
      this.shoulderMaterial.normalMap = targetShoulderNormal;
      this.shoulderMaterial.needsUpdate = true;
    }

    for (let i = 0; i < this.loadedTextures.length; i++) {
      const tex = this.loadedTextures[i];
      if (tex) {
        tex.anisotropy = profile.maxAnisotropy;
        tex.needsUpdate = true;
      }
    }
  }

  public setWireframe(enabled: boolean): void {
    this.asphaltMaterial.wireframe = enabled;
    this.shoulderMaterial.wireframe = enabled;
  }

  public dispose(): void {
    for (const tex of this.loadedTextures) {
      tex.dispose();
    }
    this.loadedTextures.length = 0;

    this.asphaltMaterial.dispose();
    this.shoulderMaterial.dispose();
    this.markingWhiteMaterial.dispose();
    this.markingAmberMaterial.dispose();
    this.concreteBarrierMaterial.dispose();
    this.guardrailMaterial.dispose();
    this.postMaterial.dispose();
    this.reflectorWhiteMaterial.dispose();
    this.reflectorAmberMaterial.dispose();
    this.signFaceMaterial.dispose();
    this.signPoleMaterial.dispose();
  }
}
