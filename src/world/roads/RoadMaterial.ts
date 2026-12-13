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

  private readonly roadWetnessUniform = { value: 0 };
  private readonly roadSnowUniform = { value: 0 };
  private readonly puddleDetailUniform = { value: 0.7 };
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
      normalScale: new THREE.Vector2(1.18, 1.18),
      roughnessMap: textures.asphaltRoughness,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.72,
      side: THREE.FrontSide,
    });
    const roadWetU = this.roadWetnessUniform;
    const roadSnowU = this.roadSnowUniform;
    const puddleDetailU = this.puddleDetailUniform;
    this.asphaltMaterial.customProgramCacheKey = () => 'himalayan-asphalt-weather-v1';
    this.asphaltMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uRoadWetness = roadWetU;
      shader.uniforms.uRoadSnow = roadSnowU;
      shader.uniforms.uPuddleDetail = puddleDetailU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorldPos;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uRoadWetness;
uniform float uRoadSnow;
uniform float uPuddleDetail;
varying vec3 vRoadWorldPos;
float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
float puddleMacro = rNoise(vRoadWorldPos.xz * 0.22);
float puddleMicro = rNoise(vRoadWorldPos.xz * 0.85 + 7.3);
float puddleMask = smoothstep(0.46, 0.78, puddleMacro * 0.72 + puddleMicro * 0.28) * uPuddleDetail;
float wetFactor = clamp(uRoadWetness, 0.0, 1.0);
// Realistic Indian highway wheel-track darkening, subtle bitumen repair patches, fine cracks & dusty edges
float wheelTrack = exp(-pow((abs(vMapUv.x - 0.5) - 0.24) * 9.0, 2.0));
float aggVar = (puddleMicro - 0.5) * 0.09;
float repairPatch = smoothstep(0.74, 0.84, rNoise(vRoadWorldPos.xz * 0.14 + vec2(3.1, -5.2)));
float crackLine = smoothstep(0.95, 0.99, abs(rNoise(vRoadWorldPos.xz * 1.9 + puddleMacro * 2.2) * 2.0 - 1.0));
float edgeDust = smoothstep(0.36, 0.49, abs(vMapUv.x - 0.5)) * (0.45 + 0.55 * puddleMicro);
diffuseColor.rgb *= (0.95 + aggVar - wheelTrack * 0.10 - repairPatch * 0.14 - crackLine * 0.18);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.28), edgeDust * 0.38 * (1.0 - wetFactor * 0.6));
diffuseColor.rgb *= mix(1.0, 0.62 - 0.14 * puddleMask, wetFactor);
float edgeTrack = smoothstep(0.08, 0.42, abs(vMapUv.x - 0.5) * 2.0);
float snowPatch = smoothstep(0.28, 0.74, rNoise(vRoadWorldPos.xz * 0.35) * 0.6 + edgeTrack * 0.7);
float roadSnowMask = clamp(uRoadSnow * snowPatch * 0.78, 0.0, 0.82);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.95), roadSnowMask);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
float targetWetRough = mix(0.46, 0.16, smoothstep(0.46, 0.78, (rNoise(vRoadWorldPos.xz * 0.22) * 0.72 + rNoise(vRoadWorldPos.xz * 0.85 + 7.3) * 0.28)) * uPuddleDetail);
roughnessFactor = mix(roughnessFactor, targetWetRough, clamp(uRoadWetness, 0.0, 1.0));
roughnessFactor = mix(roughnessFactor, 0.55, clamp(uRoadSnow * 0.65, 0.0, 0.7));`,
        );
    };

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
    // Feather outer shoulder skirt edges into adjacent alpine grass/soil + wet/snow shoulder tint
    this.shoulderMaterial.customProgramCacheKey = () => 'himalayan-shoulder-feather-v2';
    this.shoulderMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uRoadWetness = roadWetU;
      shader.uniforms.uRoadSnow = roadSnowU;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uRoadWetness;\nuniform float uRoadSnow;',
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
diffuseColor.rgb *= mix(1.0, 0.68, clamp(uRoadWetness, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.96), clamp(uRoadSnow * 0.88, 0.0, 0.88));`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.42, clamp(uRoadWetness * 0.75, 0.0, 0.8));`,
        )
        .replace(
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

  public setWeatherConditions(wetness01: number, snow01: number, puddleDetail01: number): void {
    const wet = Math.max(0, Math.min(1, wetness01));
    const snow = Math.max(0, Math.min(1, snow01));
    this.roadWetnessUniform.value = wet;
    this.roadSnowUniform.value = snow;
    this.puddleDetailUniform.value = Math.max(0.15, Math.min(1, puddleDetail01));

    // React concrete barriers & steel guardrails cleanly to rain moisture without over-reflecting
    this.concreteBarrierMaterial.roughness = 0.88 - wet * 0.34;
    this.guardrailMaterial.roughness = 0.56 - wet * 0.24;
    const tone = 1 - wet * 0.16 + snow * 0.08;
    this.markingWhiteMaterial.color.setRGB(0.71 * tone, 0.7 * tone, 0.65 * tone);
    this.markingAmberMaterial.color.setRGB(0.72 * tone, 0.51 * tone, 0.15 * tone);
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
