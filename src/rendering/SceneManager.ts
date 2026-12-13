import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { LODManager } from '@optimization/LODManager';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import { disposeObject3D } from '@utils/disposal';

export interface StaticBoxDescriptor {
  tag: string;
  position: [number, number, number];
  halfExtents: [number, number, number];
  rotationEuler?: [number, number, number];
}

export interface DynamicCrateVisual {
  tag: string;
  mesh: THREE.Mesh;
  position: [number, number, number];
  halfExtents: [number, number, number];
  massKg: number;
}

export interface BaseCampPropsLayout {
  staticColliders: StaticBoxDescriptor[];
  dynamicCrates: DynamicCrateVisual[];
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDirection = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform vec3 uMoonDirection;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundHazeColor;
  uniform vec3 uCloudTint;
  uniform vec3 uSunColor;
  uniform float uCloudTime;
  uniform float uCloudCoverage;
  uniform float uCloudDarkness;
  uniform float uCloudDetailSteps;
  uniform float uStarVisibility;
  uniform float uMoonVisibility;
  uniform float uDaylightFactor;
  uniform float uLightningFlash;
  varying vec3 vWorldDirection;

  float skyHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float skyHash3(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
  }

  float skyNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = skyHash(i);
    float b = skyHash(i + vec2(1.0, 0.0));
    float c = skyHash(i + vec2(0.0, 1.0));
    float d = skyHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float skyFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    int maxSteps = int(clamp(uCloudDetailSteps, 1.0, 4.0));
    for (int i = 0; i < 4; i++) {
      if (i >= maxSteps) break;
      v += a * skyNoise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    vec3 sunDir = normalize(uSunDirection);
    vec3 moonDir = normalize(uMoonDirection);
    float elevation = dir.y;
    float sunDot = max(dot(dir, sunDir), 0.0);
    float moonDot = max(dot(dir, moonDir), 0.0);

    vec3 skyColor;
    if (elevation >= 0.0) {
      float lowMix = smoothstep(0.0, 0.28, elevation);
      float highMix = smoothstep(0.14, 0.86, elevation);
      vec3 rayleighSky = mix(uHorizonColor, uMidSkyColor, lowMix);
      rayleighSky = mix(rayleighSky, uZenithColor, highMix);

      // Forward Mie scattering warm glow near sun azimuth (modulated by cloud overcast)
      float skyClearness = 1.0 - uCloudDarkness * 0.75;
      float horizonGlow = (1.0 - smoothstep(0.0, 0.44, elevation)) * pow(sunDot, 3.0) * skyClearness;
      rayleighSky += uSunColor * (0.24 * horizonGlow);
      skyColor = rayleighSky;

      // Subtle sharp night starfield fading above horizon and behind clouds
      if (uStarVisibility > 0.01 && elevation > 0.04) {
        vec3 starCell = floor(dir * 260.0);
        float starRnd = skyHash3(starCell);
        if (starRnd > 0.9945) {
          float twinkle = 0.72 + 0.28 * sin(uCloudTime * 1.4 + starRnd * 80.0);
          float starFade = smoothstep(0.04, 0.28, elevation) * uStarVisibility * (1.0 - uCloudCoverage * 0.88);
          skyColor += vec3(0.84, 0.90, 1.0) * twinkle * starFade * 1.15;
        }
      }

      // Dynamic animated cloud decks controlled by WeatherManager (adaptive cost per preset)
      if (elevation > 0.015) {
        vec2 windShift = vec2(uCloudTime * 0.012, uCloudTime * 0.006);
        vec2 cloudUv = dir.xz / (elevation + 0.20) * 0.72 + windShift;
        vec2 warpedUv = cloudUv;
        if (uCloudDetailSteps >= 1.5) {
          vec2 warp = vec2(skyFbm(cloudUv * 0.55 + vec2(3.1, 1.2)), skyFbm(cloudUv * 0.55 + vec2(-2.4, 5.7)));
          warpedUv = cloudUv + (warp - 0.5) * 0.65;
        }
        float cBase = skyFbm(warpedUv + vec2(1.4, -0.6));
        float cloudField = cBase;
        if (uCloudDetailSteps > 2.5) {
          float cDetail = skyFbm(warpedUv * 2.7 + vec2(4.7, 2.1));
          cloudField = cBase * 0.66 + cDetail * 0.34;
        }

        float covStart = mix(0.68, 0.16, clamp(uCloudCoverage, 0.0, 1.0));
        float covEnd = covStart + 0.28;
        float cumulusDensity = smoothstep(covStart, covEnd, cloudField);

        float horizonFade = smoothstep(0.015, 0.16, elevation);
        float silverLining = pow(sunDot, 5.0) * (1.0 - uCloudDarkness * 0.85) * 0.30;

        vec3 litTone = uCloudTint * mix(1.0, 0.42, uCloudDarkness) + uSunColor * silverLining;
        vec3 shadeTone = mix(uHorizonColor * 0.78, vec3(0.18, 0.21, 0.26), uCloudDarkness * 0.85);
        vec3 cumulusCol = mix(shadeTone, litTone, smoothstep(0.32, 0.78, cBase));
        cumulusCol += vec3(0.45, 0.55, 0.75) * uLightningFlash * 0.65;

        if (uCloudDetailSteps >= 1.5) {
          float cirrusFbm = skyFbm(cloudUv * vec2(2.1, 0.46) + vec2(9.2, -3.4));
          float cirrusDensity = smoothstep(0.50 - uCloudCoverage * 0.18, 0.84, cirrusFbm) * 0.34;
          skyColor = mix(skyColor, litTone * 0.96, cirrusDensity * horizonFade * (1.0 - uCloudDarkness * 0.4));
        }
        skyColor = mix(skyColor, cumulusCol, cumulusDensity * horizonFade * mix(0.68, 0.94, uCloudCoverage));
      }

      // Moon disc & atmospheric cool glow
      if (uMoonVisibility > 0.01 && moonDir.y > -0.05) {
        float moonHalo = pow(moonDot, 20.0) * 0.22 * uMoonVisibility;
        float moonDisc = smoothstep(0.9988, 0.9995, moonDot) * 1.15 * uMoonVisibility * (1.0 - uCloudCoverage * 0.72);
        skyColor += vec3(0.80, 0.88, 1.0) * (moonHalo + moonDisc);
      }
    } else {
      float belowMix = smoothstep(0.0, -0.25, elevation);
      skyColor = mix(uHorizonColor, uGroundHazeColor, belowMix);
    }

    float solarFade = smoothstep(-0.04, 0.12, sunDir.y) * (1.0 - uCloudDarkness * 0.88);
    float sunHalo = pow(sunDot, 16.0) * 0.34 * solarFade;
    float sunCorona = pow(sunDot, 160.0) * 0.52 * solarFade;
    float sunDisc = smoothstep(0.9986, 0.9996, sunDot) * 1.45 * solarFade;
    skyColor += uSunColor * (sunHalo + sunCorona + sunDisc);
    skyColor += vec3(0.30, 0.36, 0.50) * uLightningFlash * 0.40;

    gl_FragColor = vec4(skyColor, 1.0);
  }
`;

export class SceneManager {
  public readonly scene: THREE.Scene;
  private readonly environmentGroup = new THREE.Group();
  private readonly skyMesh: THREE.Mesh;
  private readonly fog: THREE.FogExp2;
  private readonly baseFogDensity = 0.00021;

  private crateTexture: THREE.CanvasTexture | null = null;
  private readonly scratchStormZenith = new THREE.Color(0x3a4350);
  private readonly scratchStormHorizon = new THREE.Color(0x525d6b);
  private readonly scratchStormFog = new THREE.Color(0x4f5a67);

  constructor(sunDirection: THREE.Vector3, initialProfile: QualityProfile) {
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0xc4daec, this.baseFogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0xc4daec);

    this.environmentGroup.name = 'HimalayanBaseCampProps';
    this.scene.add(this.environmentGroup);

    const skyGeometry = new THREE.SphereGeometry(9000, 40, 24);
    const skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDirection: { value: sunDirection.clone() },
        uMoonDirection: { value: new THREE.Vector3(-0.6, 0.5, 0.5).normalize() },
        uZenithColor: { value: new THREE.Color(0x1b5eb8) },
        uMidSkyColor: { value: new THREE.Color(0x5ca4e6) },
        uHorizonColor: { value: new THREE.Color(0xdcebf7) },
        uGroundHazeColor: { value: new THREE.Color(0x9ab8d0) },
        uCloudTint: { value: new THREE.Color(0xffffff) },
        uSunColor: { value: new THREE.Color(0xfff2dc) },
        uCloudTime: { value: 0 },
        uCloudCoverage: { value: 0.25 },
        uCloudDarkness: { value: 0.05 },
        uCloudDetailSteps: { value: 3 },
        uStarVisibility: { value: 0 },
        uMoonVisibility: { value: 0 },
        uDaylightFactor: { value: 1 },
        uLightningFlash: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeometry, skyMaterial);
    this.skyMesh.name = 'AtmosphericSkyDome';
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    this.applyQuality(initialProfile);
  }

  private qualityFogScale = 1.0;

  public applyQuality(profile: QualityProfile): void {
    this.qualityFogScale = Math.max(0.65, profile.fogScale);
    this.fog.density = this.baseFogDensity / this.qualityFogScale;
    const mat = this.skyMesh.material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uCloudDetailSteps) {
      mat.uniforms.uCloudDetailSteps.value =
        profile.preset === 'LOW'
          ? 1
          : profile.preset === 'MEDIUM'
            ? 2
            : profile.preset === 'HIGH'
              ? 3
              : 4;
    }
    if (this.crateTexture) {
      this.crateTexture.anisotropy = profile.maxAnisotropy;
      this.crateTexture.needsUpdate = true;
    }
  }

  public updateSkyCenter(targetPos: THREE.Vector3): void {
    this.skyMesh.position.set(targetPos.x, targetPos.y, targetPos.z);
  }

  /** Updates sky dome, atmospheric fog, clouds, moon/stars, and storm lightning for Phase 09. */
  public setAtmosphereState(
    sunDirection: THREE.Vector3,
    fogDensityScale = 1.0,
    options?: {
      moonDirection?: THREE.Vector3;
      zenithHex?: number;
      horizonHex?: number;
      fogHex?: number;
      cloudTintHex?: number;
      sunHex?: number;
      cloudTime?: number;
      cloudCoverage?: number;
      cloudDarkness?: number;
      starVisibility?: number;
      moonVisibility?: number;
      daylightFactor?: number;
      lightningFlash?: number;
    },
  ): void {
    const mat = this.skyMesh.material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uSunDirection) {
      (mat.uniforms.uSunDirection.value as THREE.Vector3).copy(sunDirection).normalize();
      if (options) {
        if (options.moonDirection) {
          (mat.uniforms.uMoonDirection!.value as THREE.Vector3)
            .copy(options.moonDirection)
            .normalize();
        }
        const flash = options.lightningFlash ?? 0;
        const overcast = options.cloudDarkness ?? 0;
        if (options.zenithHex !== undefined) {
          const z = (mat.uniforms.uZenithColor!.value as THREE.Color).setHex(options.zenithHex);
          z.lerp(this.scratchStormZenith, overcast * 0.62);
        }
        if (options.horizonHex !== undefined) {
          const h = (mat.uniforms.uHorizonColor!.value as THREE.Color).setHex(options.horizonHex);
          h.lerp(this.scratchStormHorizon, overcast * 0.65);
          (mat.uniforms.uMidSkyColor!.value as THREE.Color)
            .copy(mat.uniforms.uZenithColor!.value as THREE.Color)
            .lerp(h, 0.56);
          (mat.uniforms.uGroundHazeColor!.value as THREE.Color).copy(h).multiplyScalar(0.84);
        }
        if (options.cloudTintHex !== undefined) {
          (mat.uniforms.uCloudTint!.value as THREE.Color).setHex(options.cloudTintHex);
        }
        if (options.sunHex !== undefined) {
          (mat.uniforms.uSunColor!.value as THREE.Color).setHex(options.sunHex);
        }
        if (options.cloudTime !== undefined) mat.uniforms.uCloudTime!.value = options.cloudTime;
        if (options.cloudCoverage !== undefined)
          mat.uniforms.uCloudCoverage!.value = options.cloudCoverage;
        mat.uniforms.uCloudDarkness!.value = overcast;
        if (options.starVisibility !== undefined)
          mat.uniforms.uStarVisibility!.value = options.starVisibility;
        if (options.moonVisibility !== undefined)
          mat.uniforms.uMoonVisibility!.value = options.moonVisibility;
        if (options.daylightFactor !== undefined)
          mat.uniforms.uDaylightFactor!.value = options.daylightFactor;
        mat.uniforms.uLightningFlash!.value = flash;
      }
    }

    if (options?.fogHex !== undefined) {
      const fogCol = this.fog.color.setHex(options.fogHex);
      const overcast = options.cloudDarkness ?? 0;
      if (overcast > 0.05) {
        this.scratchStormFog
          .setHex(0x4f5a67)
          .multiplyScalar(0.32 + 0.68 * (options.daylightFactor ?? 1));
        fogCol.lerp(this.scratchStormFog, overcast * 0.68);
      }
      if ((options.lightningFlash ?? 0) > 0.01) {
        fogCol.offsetHSL(0, -0.05, options.lightningFlash! * 0.14);
      }
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(fogCol);
      }
    }
    this.fog.density = (this.baseFogDensity * fogDensityScale) / this.qualityFogScale;
  }

  public buildBaseCampProps(
    sampler: TerrainSampler,
    profile: QualityProfile,
    _lodManager: LODManager,
    includeDevCrates = false,
  ): BaseCampPropsLayout {
    const staticColliders: StaticBoxDescriptor[] = [];
    const dynamicCrates: DynamicCrateVisual[] = [];

    if (includeDevCrates) {
      this.crateTexture = this.createCrateTexture(profile.maxAnisotropy);
      const crateMat = new THREE.MeshStandardMaterial({
        map: this.crateTexture,
        roughness: 0.78,
        metalness: 0.05,
      });
      const crateGeo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
      const crateCoords: Array<[number, number]> = [
        [-22, -16],
        [-20.4, -16],
        [22, -18],
        [23.6, -18.4],
      ];

      crateCoords.forEach(([cx, cz], idx) => {
        const groundY = sampler.getHeightAt(cx, cz);
        const crateMesh = new THREE.Mesh(crateGeo, crateMat);
        const pos: [number, number, number] = [cx, groundY + 0.65, cz];
        crateMesh.position.set(...pos);
        crateMesh.castShadow = true;
        crateMesh.receiveShadow = true;
        crateMesh.name = `BaseCampCrate-${idx + 1}`;
        this.environmentGroup.add(crateMesh);
        dynamicCrates.push({
          tag: `crate-${idx + 1}`,
          mesh: crateMesh,
          position: pos,
          halfExtents: [0.6, 0.6, 0.6],
          massKg: 65,
        });
      });
    }

    return {
      staticColliders,
      dynamicCrates,
    };
  }

  private createCrateTexture(anisotropy: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#8b6843';
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = '#5a4126';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, size - 14, size - 14);

      ctx.beginPath();
      ctx.moveTo(14, 14);
      ctx.lineTo(size - 14, size - 14);
      ctx.moveTo(size - 14, 14);
      ctx.lineTo(14, size - 14);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = anisotropy;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  public dispose(): void {
    disposeObject3D(this.environmentGroup);
    disposeObject3D(this.skyMesh);
    this.environmentGroup.clear();
    this.scene.clear();
    this.crateTexture?.dispose();
    this.crateTexture = null;
  }
}
