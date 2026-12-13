import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { clamp } from '@utils/math';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DISTANT_VERT_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DISTANT_FRAG_SHADER = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform vec3 uHorizonColor;
  uniform vec3 uHazeBlueColor;
  uniform vec3 uLightTint;
  uniform float uWeatherSnow;
  uniform float uDaylightFactor;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float dHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float dNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dHash(i);
    float b = dHash(i + vec2(1.0, 0.0));
    float c = dHash(i + vec2(0.0, 1.0));
    float d = dHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 sunDir = normalize(uSunDirection);
    float cragDetail = dNoise(vWorldPos.xz * 0.0085) * 0.65 + dNoise(vWorldPos.xz * 0.024) * 0.35;
    vec3 microNorm = normalize(n + vec3((cragDetail - 0.5) * 0.42, 0.0, (dNoise(vWorldPos.xz * 0.013 + 7.1) - 0.5) * 0.42));

    float ndotl = max(dot(microNorm, sunDir), 0.0);
    float backScatter = max(dot(microNorm, -sunDir), 0.0) * 0.24;
    float slope = 1.0 - clamp(n.y, 0.0, 1.0);

    vec3 forestSlate = vec3(0.18, 0.29, 0.16) * (0.86 + 0.28 * cragDetail);
    vec3 rockGrey = vec3(0.41, 0.43, 0.47) * (0.82 + 0.34 * cragDetail);
    vec3 snowWhite = vec3(0.95, 0.97, 1.0);

    float rockBlend = smoothstep(0.10, 0.28, slope) + smoothstep(220.0, 490.0, vWorldPos.y + cragDetail * 45.0) * 0.68;
    vec3 baseCol = mix(forestSlate, rockGrey, clamp(rockBlend, 0.0, 1.0));

    // Crisp snow-capped Himalayan peaks above ~420m (+ dynamic snowfall lower boundary)
    float snowThresh = mix(415.0, 48.0, clamp(uWeatherSnow, 0.0, 1.0));
    float snowBlend = smoothstep(snowThresh, snowThresh + 155.0, vWorldPos.y + (cragDetail - 0.5) * 60.0) * (1.0 - smoothstep(0.35, 0.62, slope));
    baseCol = mix(baseCol, snowWhite * mix(vec3(0.48, 0.56, 0.70), vec3(1.0), uDaylightFactor), clamp(snowBlend, 0.0, 1.0));

    vec3 skyBounce = mix(vec3(0.40, 0.55, 0.74), vec3(0.60, 0.74, 0.88), clamp(microNorm.y * 0.5 + 0.5, 0.0, 1.0)) * (0.24 + 0.76 * uDaylightFactor);
    vec3 lit = baseCol * (skyBounce * (0.70 + backScatter) + uLightTint * ndotl * 1.02);

    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float mieDot = max(dot(viewDir, sunDir), 0.0);
    float mieGlow = pow(mieDot, 6.0) * 0.24 * uDaylightFactor;

    float dist = length(cameraPosition - vWorldPos);
    float valleyMist = (1.0 - smoothstep(70.0, 290.0, vWorldPos.y)) * (0.38 + 0.22 * cragDetail);
    float hazeNear = smoothstep(980.0, 3800.0, dist);
    float hazeFar = smoothstep(3500.0, 7200.0, dist);

    vec3 outCol = mix(lit, uHazeBlueColor + vec3(0.14, 0.12, 0.08) * mieGlow, clamp(hazeNear * 0.58 + valleyMist * hazeNear * 0.85, 0.0, 0.88));
    outCol = mix(outCol, uHorizonColor + vec3(0.08, 0.05, 0.02) * mieGlow, hazeFar * 0.92);

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export class DistantMountainRing {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  constructor(seed: number, sunDirection: THREE.Vector3) {
    const radialSegments = 38;
    const angularSegments = 192;
    const innerRadius = 720;
    const outerRadius = 7400;

    const noiseWarpX = createNoise2D(mulberry32(seed + 433));
    const noiseWarpZ = createNoise2D(mulberry32(seed + 467));
    const noiseMain = createNoise2D(mulberry32(seed + 501));
    const noiseDetail = createNoise2D(mulberry32(seed + 709));

    const ringCount = radialSegments + 1;
    const sectorCount = angularSegments + 1;
    const vertexCount = ringCount * sectorCount;

    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(radialSegments * angularSegments * 6);

    const sampleDistantHeight = (x: number, z: number, ir: number): number => {
      if (ir === 0) {
        return -220;
      }
      if (ir === 1) {
        return 68 + (noiseDetail(x * 0.00045, z * 0.00045) * 0.5 + 0.5) * 26;
      }

      const rNorm = (ir - 1) / (radialSegments - 1);
      const wx = x + noiseWarpX(x * 0.00022, z * 0.00022) * 320;
      const wz = z + noiseWarpZ(x * 0.00022, z * 0.00022) * 320;

      let amp = 0.54;
      let freq = 0.00034;
      let ridgeSum = 0;
      let norm = 0;

      for (let i = 0; i < 5; i++) {
        const n = noiseMain(wx * freq, wz * freq);
        const s = Math.pow(1.0 - Math.abs(n), 1.62);
        ridgeSum += s * amp;
        norm += amp;
        amp *= 0.48;
        freq *= 2.04;
      }

      const ridged = ridgeSum / norm;
      const mass = noiseDetail(wx * 0.00018, wz * 0.00018) * 0.5 + 0.5;
      const valleyDip = Math.abs(noiseDetail(wx * 0.00045 + 3.1, wz * 0.00045 - 1.7));

      const envelope = Math.pow(rNorm, 0.9);
      const baseHeight =
        48 +
        envelope * (390 + mass * 360) +
        ridged * (180 + envelope * 780) * (0.45 + 0.55 * valleyDip);
      const outerTaper = 1.0 - Math.pow(clamp((rNorm - 0.87) / 0.13, 0, 1), 2) * 0.34;
      return baseHeight * outerTaper;
    };

    for (let ir = 0; ir < ringCount; ir++) {
      let radius: number;
      if (ir === 0) {
        radius = innerRadius;
      } else if (ir === 1) {
        radius = 940;
      } else {
        const t = (ir - 1) / (radialSegments - 1);
        radius = 940 + (outerRadius - 940) * Math.pow(t, 1.32);
      }

      for (let ia = 0; ia < sectorCount; ia++) {
        const angle = (ia / angularSegments) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = sampleDistantHeight(x, z, ir);

        const idx = (ir * sectorCount + ia) * 3;
        positions[idx] = x;
        positions[idx + 1] = y;
        positions[idx + 2] = z;
      }
    }

    let ptr = 0;
    for (let ir = 0; ir < radialSegments; ir++) {
      for (let ia = 0; ia < angularSegments; ia++) {
        const a = ir * sectorCount + ia;
        const b = a + 1;
        const c = (ir + 1) * sectorCount + ia;
        const d = c + 1;

        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = c;

        indices[ptr++] = b;
        indices[ptr++] = d;
        indices[ptr++] = c;
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geometry.computeVertexNormals();

    this.material = new THREE.ShaderMaterial({
      vertexShader: DISTANT_VERT_SHADER,
      fragmentShader: DISTANT_FRAG_SHADER,
      uniforms: {
        uSunDirection: { value: sunDirection.clone() },
        uHorizonColor: { value: new THREE.Color(0xc4daec) },
        uHazeBlueColor: { value: new THREE.Color(0x90b2d1) },
        uLightTint: { value: new THREE.Color(0xfff0d4) },
        uWeatherSnow: { value: 0 },
        uDaylightFactor: { value: 1 },
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'DistantHimalayanHorizon';
    this.mesh.frustumCulled = false;
  }

  public setWireframe(enabled: boolean): void {
    this.material.wireframe = enabled;
  }

  public setWeatherAtmosphere(params: {
    sunDirection: THREE.Vector3;
    horizonHex: number;
    sunColorHex: number;
    daylightFactor: number;
    snow01: number;
  }): void {
    (this.material.uniforms.uSunDirection!.value as THREE.Vector3)
      .copy(params.sunDirection)
      .normalize();
    (this.material.uniforms.uHorizonColor!.value as THREE.Color).setHex(params.horizonHex);
    (this.material.uniforms.uHazeBlueColor!.value as THREE.Color)
      .setHex(params.horizonHex)
      .lerp(new THREE.Color(0x6b88a6), 0.35);
    (this.material.uniforms.uLightTint!.value as THREE.Color)
      .setHex(params.sunColorHex)
      .multiplyScalar(0.18 + 0.88 * params.daylightFactor);
    this.material.uniforms.uDaylightFactor!.value = params.daylightFactor;
    this.material.uniforms.uWeatherSnow!.value = params.snow01;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
