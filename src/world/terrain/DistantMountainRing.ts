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

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 sunDir = normalize(uSunDirection);
    float ndotl = max(dot(n, sunDir), 0.0);
    float backScatter = max(dot(n, -sunDir), 0.0) * 0.25;
    float slope = 1.0 - clamp(n.y, 0.0, 1.0);

    vec3 forestSlate = vec3(0.24, 0.30, 0.23);
    vec3 rockGrey = vec3(0.41, 0.44, 0.48);
    vec3 snowWhite = vec3(0.92, 0.95, 0.99);

    float rockBlend = smoothstep(0.12, 0.32, slope) + smoothstep(250.0, 540.0, vWorldPos.y) * 0.65;
    vec3 baseCol = mix(forestSlate, rockGrey, clamp(rockBlend, 0.0, 1.0));

    float snowBlend = smoothstep(495.0, 760.0, vWorldPos.y) * (1.0 - smoothstep(0.28, 0.50, slope));
    baseCol = mix(baseCol, snowWhite, clamp(snowBlend, 0.0, 1.0));

    vec3 skyBounce = mix(vec3(0.42, 0.52, 0.66), vec3(0.56, 0.66, 0.78), clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 lit = baseCol * (skyBounce * (0.72 + backScatter) + vec3(1.04, 0.94, 0.80) * ndotl * 0.88);

    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float mieDot = max(dot(viewDir, sunDir), 0.0);
    float mieGlow = pow(mieDot, 6.0) * 0.22;

    float dist = length(cameraPosition - vWorldPos);
    float hazeNear = smoothstep(950.0, 3800.0, dist);
    float hazeFar = smoothstep(3400.0, 7200.0, dist);

    vec3 outCol = mix(lit, uHazeBlueColor + vec3(0.18, 0.14, 0.08) * mieGlow, hazeNear * 0.68);
    outCol = mix(outCol, uHorizonColor + vec3(0.10, 0.07, 0.03) * mieGlow, hazeFar * 0.94);

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export class DistantMountainRing {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  constructor(seed: number, sunDirection: THREE.Vector3) {
    const radialSegments = 22;
    const angularSegments = 128;
    const innerRadius = 1020;
    const outerRadius = 7200;

    const noiseMain = createNoise2D(mulberry32(seed + 501));
    const noiseDetail = createNoise2D(mulberry32(seed + 709));

    const ringCount = radialSegments + 1;
    const sectorCount = angularSegments + 1;
    const vertexCount = ringCount * sectorCount;

    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(radialSegments * angularSegments * 6);

    const sampleDistantHeight = (x: number, z: number, ir: number): number => {
      // Ring 0 anchors deeply underground (-180m) so mountains are never seen floating from below
      if (ir === 0) {
        return -180;
      }
      // Ring 1 settles cleanly below valley ground (25..55m) beneath playable terrain chunks
      if (ir === 1) {
        return 35 + (noiseDetail(x * 0.0004, z * 0.0004) * 0.5 + 0.5) * 20;
      }

      const rNorm = (ir - 1) / (radialSegments - 1);
      let amp = 0.54;
      let freq = 0.00032;
      let ridgeSum = 0;
      let norm = 0;

      for (let i = 0; i < 4; i++) {
        const n = noiseMain(x * freq, z * freq);
        const s = Math.pow(1.0 - Math.abs(n), 1.55);
        ridgeSum += s * amp;
        norm += amp;
        amp *= 0.48;
        freq *= 2.05;
      }

      const ridged = ridgeSum / norm;
      const mass = noiseDetail(x * 0.00018, z * 0.00018) * 0.5 + 0.5;

      const envelope = Math.pow(rNorm, 0.92);
      const baseHeight = 55 + envelope * (440 + mass * 340) + ridged * (160 + envelope * 740);
      const outerTaper = 1.0 - Math.pow(clamp((rNorm - 0.86) / 0.14, 0, 1), 2) * 0.35;
      return baseHeight * outerTaper;
    };

    for (let ir = 0; ir < ringCount; ir++) {
      let radius: number;
      if (ir === 0) {
        radius = innerRadius;
      } else if (ir === 1) {
        radius = innerRadius + 110;
      } else {
        const t = (ir - 1) / (radialSegments - 1);
        radius = innerRadius + 110 + (outerRadius - (innerRadius + 110)) * Math.pow(t, 1.35);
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
        uHorizonColor: { value: new THREE.Color(0xdbeaf7) },
        uHazeBlueColor: { value: new THREE.Color(0x88a8c7) },
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'DistantHimalayanHorizon';
    this.mesh.frustumCulled = false;
  }

  public setWireframe(enabled: boolean): void {
    this.material.wireframe = enabled;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
