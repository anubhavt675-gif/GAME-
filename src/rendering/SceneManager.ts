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

      // Two-layer procedural Himalayan cumulus & high cirrus cloud banks
      if (elevation > 0.02) {
        vec2 cloudUv = dir.xz / (elevation + 0.15) * 0.82;
        float cBase = skyFbm(cloudUv + vec2(1.4, -0.6));
        float cDetail = skyFbm(cloudUv * 2.6 + vec2(4.7, 2.1));
        float cumulusDensity = smoothstep(0.47, 0.78, cBase * 0.70 + cDetail * 0.30);

        float cirrusFbm = skyFbm(cloudUv * vec2(1.9, 0.55) + vec2(9.2, -3.4));
        float cirrusDensity = smoothstep(0.56, 0.84, cirrusFbm) * 0.34;

        float horizonFade = smoothstep(0.02, 0.18, elevation);
        float silverLining = pow(sunDot, 5.0) * 0.24;

        vec3 cloudLit = vec3(1.0, 0.97, 0.92) + vec3(0.14, 0.10, 0.05) * silverLining;
        vec3 cloudShade = vec3(0.68, 0.77, 0.89);
        vec3 cumulusCol = mix(cloudShade, cloudLit, smoothstep(0.32, 0.78, cBase));

        skyColor = mix(skyColor, vec3(0.94, 0.96, 0.99), cirrusDensity * horizonFade);
        skyColor = mix(skyColor, cumulusCol, cumulusDensity * horizonFade * 0.78);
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
        uZenithColor: { value: new THREE.Color(0x1f5ca0) },
        uMidSkyColor: { value: new THREE.Color(0x69a5dc) },
        uHorizonColor: { value: new THREE.Color(0xd2e5f5) },
        uGroundHazeColor: { value: new THREE.Color(0x8faac2) },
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

  public buildBaseCampProps(
    sampler: TerrainSampler,
    profile: QualityProfile,
    lodManager: LODManager,
    includeDevCrates = false,
  ): BaseCampPropsLayout {
    const staticColliders: StaticBoxDescriptor[] = [];
    const dynamicCrates: DynamicCrateVisual[] = [];

    const postMat = new THREE.MeshStandardMaterial({
      color: 0xd98a2b,
      roughness: 0.65,
      metalness: 0.15,
    });

    // Base Camp survey markers seated cleanly off the starting road corridor (|x| >= 30 m)
    const markerGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.4, 10);
    const markerPositions: Array<[number, number]> = [
      [-36, -36],
      [36, -36],
      [-36, 36],
      [36, 36],
      [-48, 0],
      [48, 0],
    ];

    const markerInstanced = new THREE.InstancedMesh(markerGeo, postMat, markerPositions.length);
    markerInstanced.castShadow = true;
    markerInstanced.receiveShadow = true;
    markerInstanced.name = 'BaseCampBoundaryMarkers';

    const dummy = new THREE.Object3D();
    markerPositions.forEach(([mx, mz], idx) => {
      const groundY = sampler.getHeightAt(mx, mz);
      dummy.position.set(mx, groundY + 0.7, mz);
      dummy.updateMatrix();
      markerInstanced.setMatrixAt(idx, dummy.matrix);
    });
    markerInstanced.instanceMatrix.needsUpdate = true;
    this.environmentGroup.add(markerInstanced);
    lodManager.registerCullTarget({
      object: markerInstanced,
      maxDistance: 320,
      boundingRadius: 72,
    });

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
