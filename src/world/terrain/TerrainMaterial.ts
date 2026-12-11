import * as THREE from 'three';
import terrainVertSource from '@/shaders/terrain/terrain.vert.glsl?raw';
import terrainFragSource from '@/shaders/terrain/terrain.frag.glsl?raw';
import type { QualityProfile } from '@/types/graphics';
import type { TerrainQualitySettings } from './TerrainTypes';

export const MAX_CUSTOM_TERRAIN_SAMPLERS = 8;

function extractSection(source: string, marker: string, nextMarker?: string): string {
  const startIdx = source.indexOf(marker);
  if (startIdx < 0) {
    throw new Error(`Shader marker "${marker}" not found.`);
  }
  const contentStart = startIdx + marker.length;
  const endIdx = nextMarker ? source.indexOf(nextMarker, contentStart) : source.length;
  return source.slice(contentStart, endIdx >= 0 ? endIdx : source.length).trim();
}

export function injectTerrainShader(
  baseVertexShader: string,
  baseFragmentShader: string,
): { vertexShader: string; fragmentShader: string } {
  const vertPars = extractSection(
    terrainVertSource,
    '// @TERRAIN_VERT_PARS',
    '// @TERRAIN_VERT_BODY',
  );
  const vertBody = extractSection(terrainVertSource, '// @TERRAIN_VERT_BODY');

  const fragPars = extractSection(
    terrainFragSource,
    '// @TERRAIN_FRAG_PARS',
    '// @TERRAIN_FRAG_ALBEDO',
  );
  const fragAlbedo = extractSection(
    terrainFragSource,
    '// @TERRAIN_FRAG_ALBEDO',
    '// @TERRAIN_FRAG_ROUGHNESS',
  );
  const fragRoughness = extractSection(
    terrainFragSource,
    '// @TERRAIN_FRAG_ROUGHNESS',
    '// @TERRAIN_FRAG_NORMAL',
  );
  const fragNormal = extractSection(
    terrainFragSource,
    '// @TERRAIN_FRAG_NORMAL',
    '// @TERRAIN_FRAG_HAZE',
  );
  const fragHaze = extractSection(terrainFragSource, '// @TERRAIN_FRAG_HAZE');

  const vertexShader = baseVertexShader
    .replace('#include <common>', `#include <common>\n${vertPars}`)
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${vertBody}`);

  const fragmentShader = baseFragmentShader
    .replace('#include <common>', `#include <common>\n${fragPars}`)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${fragAlbedo}`)
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>\n${fragRoughness}`,
    )
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${fragNormal}`)
    .replace('#include <fog_fragment>', `${fragHaze}\n#include <fog_fragment>`);

  return { vertexShader, fragmentShader };
}

export class TerrainMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly loadedTextures: THREE.Texture[] = [];
  private readonly usingFallback: boolean;
  private readonly uniforms: {
    uGrassAlbedo: { value: THREE.Texture };
    uSoilAlbedo: { value: THREE.Texture };
    uGravelAlbedo: { value: THREE.Texture };
    uRockAlbedo: { value: THREE.Texture };
    uSnowAlbedo: { value: THREE.Texture };
    uRoughnessPack: { value: THREE.Texture };
    uGroundNormal: { value: THREE.Texture };
    uRockNormal: { value: THREE.Texture };
    uEnableTriplanar: { value: number };
    uEnableNormals: { value: number };
    uDetailScale: { value: number };
    uWeatherWetness: { value: number };
    uWeatherSnow: { value: number };
    uHorizonFogColor: { value: THREE.Color };
  };

  private constructor(
    uniforms: TerrainMaterial['uniforms'],
    loadedTextures: THREE.Texture[],
    useFallbackMaterial: boolean,
  ) {
    this.uniforms = uniforms;
    this.loadedTextures = loadedTextures;
    this.usingFallback = useFallbackMaterial;

    if (useFallbackMaterial) {
      this.material = new THREE.MeshStandardMaterial({
        color: 0x627c44,
        roughness: 0.9,
        metalness: 0.0,
      });
      return;
    }

    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.material.customProgramCacheKey = () => 'himalayan-terrain-pbr-v3';
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      const patched = injectTerrainShader(shader.vertexShader, shader.fragmentShader);
      shader.vertexShader = patched.vertexShader;
      shader.fragmentShader = patched.fragmentShader;
    };
  }

  public isUsingFallback(): boolean {
    return this.usingFallback;
  }

  public static async create(
    profile: QualityProfile,
    terrainQuality: TerrainQualitySettings,
    maxFragmentTextures = 16,
  ): Promise<TerrainMaterial> {
    const loader = new THREE.TextureLoader();
    const textures: THREE.Texture[] = [];
    const useFallback = maxFragmentTextures < 12;

    if (useFallback) {
      console.warn(
        `[TerrainMaterial] GPU reports only ${maxFragmentTextures} fragment texture units; using safe solid PBR fallback material.`,
      );
      const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
      dummyTex.needsUpdate = true;
      textures.push(dummyTex);
      return new TerrainMaterial(
        {
          uGrassAlbedo: { value: dummyTex },
          uSoilAlbedo: { value: dummyTex },
          uGravelAlbedo: { value: dummyTex },
          uRockAlbedo: { value: dummyTex },
          uSnowAlbedo: { value: dummyTex },
          uRoughnessPack: { value: dummyTex },
          uGroundNormal: { value: dummyTex },
          uRockNormal: { value: dummyTex },
          uEnableTriplanar: { value: 0 },
          uEnableNormals: { value: 0 },
          uDetailScale: { value: 1.0 },
          uWeatherWetness: { value: 0 },
          uWeatherSnow: { value: 0 },
          uHorizonFogColor: { value: new THREE.Color(0xc4daec) },
        },
        textures,
        true,
      );
    }

    const loadTex = async (url: string, isColor: boolean): Promise<THREE.Texture> => {
      try {
        const tex = await loader.loadAsync(url);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = profile.maxAnisotropy;
        tex.needsUpdate = true;
        textures.push(tex);
        return tex;
      } catch (err) {
        console.warn(`[TerrainMaterial] Failed to load "${url}", using fallback:`, err);
        const fallback = new THREE.DataTexture(new Uint8Array([148, 148, 148, 255]), 1, 1);
        fallback.wrapS = THREE.RepeatWrapping;
        fallback.wrapT = THREE.RepeatWrapping;
        fallback.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        fallback.needsUpdate = true;
        textures.push(fallback);
        return fallback;
      }
    };

    const base = '/assets/textures/terrain';
    const [
      uGrassAlbedo,
      uSoilAlbedo,
      uGravelAlbedo,
      uRockAlbedo,
      uSnowAlbedo,
      uRoughnessPack,
      uGroundNormal,
      uRockNormal,
    ] = await Promise.all([
      loadTex(`${base}/alpine_grass_albedo.webp`, true),
      loadTex(`${base}/mountain_soil_albedo.webp`, true),
      loadTex(`${base}/mountain_gravel_albedo.webp`, true),
      loadTex(`${base}/himalayan_rock_albedo.webp`, true),
      loadTex(`${base}/alpine_snow_albedo.webp`, true),
      loadTex(`${base}/terrain_roughness_pack.webp`, false),
      loadTex(`${base}/alpine_grass_normal.webp`, false),
      loadTex(`${base}/himalayan_rock_normal.webp`, false),
    ]);

    const mat = new TerrainMaterial(
      {
        uGrassAlbedo: { value: uGrassAlbedo },
        uSoilAlbedo: { value: uSoilAlbedo },
        uGravelAlbedo: { value: uGravelAlbedo },
        uRockAlbedo: { value: uRockAlbedo },
        uSnowAlbedo: { value: uSnowAlbedo },
        uRoughnessPack: { value: uRoughnessPack },
        uGroundNormal: { value: uGroundNormal },
        uRockNormal: { value: uRockNormal },
        uEnableTriplanar: { value: terrainQuality.enableTriplanar ? 1 : 0 },
        uEnableNormals: { value: terrainQuality.enableNormalMaps ? 1 : 0 },
        uDetailScale: { value: 1.0 },
        uWeatherWetness: { value: 0 },
        uWeatherSnow: { value: 0 },
        uHorizonFogColor: { value: new THREE.Color(0xc4daec) },
      },
      textures,
      false,
    );

    mat.applyQuality(profile, terrainQuality);
    return mat;
  }

  public applyQuality(profile: QualityProfile, terrainQuality: TerrainQualitySettings): void {
    this.uniforms.uEnableTriplanar.value = terrainQuality.enableTriplanar ? 1 : 0;
    this.uniforms.uEnableNormals.value = terrainQuality.enableNormalMaps ? 1 : 0;

    for (let i = 0; i < this.loadedTextures.length; i++) {
      const tex = this.loadedTextures[i];
      if (tex) {
        tex.anisotropy = profile.maxAnisotropy;
        tex.needsUpdate = true;
      }
    }
  }

  public setWireframe(enabled: boolean): void {
    this.material.wireframe = enabled;
  }

  public setWeatherUniforms(wetness01: number, snow01: number, hazeColorHex: number): void {
    this.uniforms.uWeatherWetness.value = wetness01;
    this.uniforms.uWeatherSnow.value = snow01;
    this.uniforms.uHorizonFogColor.value.setHex(hazeColorHex);
  }

  public dispose(): void {
    for (const tex of this.loadedTextures) {
      tex.dispose();
    }
    this.loadedTextures.length = 0;
    this.material.dispose();
  }
}
