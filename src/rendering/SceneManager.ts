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
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundHazeColor;
  varying vec3 vWorldDirection;

  float skyHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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
    for (int i = 0; i < 4; i++) {
      v += a * skyNoise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    vec3 sunDir = normalize(uSunDirection);
    float elevation = dir.y;
    float sunDot = max(dot(dir, sunDir), 0.0);

    vec3 skyColor;
    if (elevation >= 0.0) {
      float lowMix = smoothstep(0.0, 0.26, elevation);
      float highMix = smoothstep(0.14, 0.86, elevation);
      vec3 rayleighSky = mix(uHorizonColor, uMidSkyColor, lowMix);
      rayleighSky = mix(rayleighSky, uZenithColor, highMix);

      // Forward Mie atmospheric scattering warm glow near solar azimuth
      float horizonGlow = (1.0 - smoothstep(0.0, 0.42, elevation)) * pow(sunDot, 3.0);
      rayleighSky += vec3(0.22, 0.16, 0.09) * horizonGlow;
      skyColor = rayleighSky;

      // Two-layer wispy Himalayan cumulus & high cirrus cloud banks
      if (elevation > 0.015) {
        vec2 cloudUv = dir.xz / (elevation + 0.19) * 0.72;
        vec2 warp = vec2(skyFbm(cloudUv * 0.55 + vec2(3.1, 1.2)), skyFbm(cloudUv * 0.55 + vec2(-2.4, 5.7)));
        vec2 warpedUv = cloudUv + (warp - 0.5) * 0.65;
        float cBase = skyFbm(warpedUv + vec2(1.4, -0.6));
        float cDetail = skyFbm(warpedUv * 2.9 + vec2(4.7, 2.1));
        float cumulusDensity = smoothstep(0.50, 0.80, cBase * 0.66 + cDetail * 0.34);

        float cirrusFbm = skyFbm(cloudUv * vec2(2.2, 0.45) + vec2(9.2, -3.4));
        float cirrusDensity = smoothstep(0.54, 0.84, cirrusFbm) * 0.36;

        float horizonFade = smoothstep(0.015, 0.16, elevation);
        float silverLining = pow(sunDot, 5.0) * 0.28;

        vec3 cloudLit = vec3(1.0, 0.97, 0.92) + vec3(0.14, 0.10, 0.05) * silverLining;
        vec3 cloudShade = vec3(0.70, 0.79, 0.90);
        vec3 cumulusCol = mix(cloudShade, cloudLit, smoothstep(0.35, 0.78, cBase));

        skyColor = mix(skyColor, vec3(0.94, 0.96, 0.99), cirrusDensity * horizonFade);
        skyColor = mix(skyColor, cumulusCol, cumulusDensity * horizonFade * 0.74);
      }
    } else {
      float belowMix = smoothstep(0.0, -0.25, elevation);
      skyColor = mix(uHorizonColor, uGroundHazeColor, belowMix);
    }

    float sunHalo = pow(sunDot, 16.0) * 0.36;
    float sunCorona = pow(sunDot, 180.0) * 0.55;
    float sunDisc = smoothstep(0.9986, 0.9996, sunDot) * 1.45;
    skyColor += vec3(1.0, 0.93, 0.80) * (sunHalo + sunCorona + sunDisc);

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
        uZenithColor: { value: new THREE.Color(0x2762a6) },
        uMidSkyColor: { value: new THREE.Color(0x6da8de) },
        uHorizonColor: { value: new THREE.Color(0xd7e8f6) },
        uGroundHazeColor: { value: new THREE.Color(0x9ab3c8) },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeometry, skyMaterial);
    this.skyMesh.name = 'AtmosphericSkyDome';
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    this.applyQuality(initialProfile);
  }

  public applyQuality(profile: QualityProfile): void {
    this.fog.density = this.baseFogDensity / Math.max(0.65, profile.fogScale);
    if (this.crateTexture) {
      this.crateTexture.anisotropy = profile.maxAnisotropy;
      this.crateTexture.needsUpdate = true;
    }
  }

  public updateSkyCenter(targetPos: THREE.Vector3): void {
    this.skyMesh.position.set(targetPos.x, targetPos.y, targetPos.z);
  }

  /** Hook prepared for Phase 09 dynamic day-night & weather sky atmosphere updates. */
  public setAtmosphereState(sunDirection: THREE.Vector3, fogDensityScale = 1.0): void {
    const mat = this.skyMesh.material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uSunDirection) {
      (mat.uniforms.uSunDirection.value as THREE.Vector3).copy(sunDirection).normalize();
    }
    this.fog.density = this.baseFogDensity * fogDensityScale;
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
