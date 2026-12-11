import * as THREE from 'three';

const SNOW_VERT_SHADER = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uSnowIntensity;
  uniform float uWindStrength;
  uniform vec2 uWindDir;
  uniform vec3 uBoxOrigin;
  uniform vec3 uBoxSize;
  uniform mat4 uInvTruckMatrix;
  uniform float uExcludeCab;

  varying float vAlpha;
  varying vec2 vQuadUv;

  void main() {
    vQuadUv = uv;
    float activeMask = step(aSeed.x, max(0.0, uSnowIntensity));
    float fallSpeed = 2.6 + aSeed.y * 1.9;
    float windSpeed = uWindStrength * 4.2;

    float flutterX = sin(uTime * (1.2 + aSeed.z * 1.4) + aSeed.x * 19.0) * (0.45 + 0.55 * uWindStrength);
    float flutterZ = cos(uTime * (1.1 + aSeed.x * 1.2) + aSeed.z * 17.0) * (0.45 + 0.55 * uWindStrength);

    vec3 localPos;
    localPos.x = mod(aSeed.x * uBoxSize.x + uTime * uWindDir.x * windSpeed + flutterX + aSeed.z * 11.1, uBoxSize.x) - uBoxSize.x * 0.5;
    localPos.z = mod(aSeed.z * uBoxSize.z + uTime * uWindDir.y * windSpeed + flutterZ + aSeed.x * 8.7, uBoxSize.z) - uBoxSize.z * 0.5;
    localPos.y = mod(aSeed.y * uBoxSize.y - uTime * fallSpeed + aSeed.x * 15.3, uBoxSize.y) - uBoxSize.y * 0.5;

    vec3 worldCenter = uBoxOrigin + localPos;

    if (uExcludeCab > 0.5) {
      vec3 truckLocal = (uInvTruckMatrix * vec4(worldCenter, 1.0)).xyz;
      if (
        truckLocal.x > -1.35 && truckLocal.x < 1.35 &&
        truckLocal.y > -0.25 && truckLocal.y < 2.25 &&
        truckLocal.z > -3.15 && truckLocal.z < -1.15
      ) {
        activeMask = 0.0;
      }
    }

    vec3 rightVec = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
    vec3 upVec = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
    float radius = 0.042 + aSeed.z * 0.046;
    vec3 worldVertex = worldCenter + (rightVec * position.x + upVec * position.y) * radius;

    float dist = length(worldCenter - cameraPosition);
    float nearFade = smoothstep(1.2, 3.6, dist);
    float farFade = 1.0 - smoothstep(uBoxSize.x * 0.28, uBoxSize.x * 0.48, dist);
    vAlpha = activeMask * nearFade * farFade * (0.48 + 0.38 * uSnowIntensity);

    gl_Position = projectionMatrix * viewMatrix * vec4(worldVertex, 1.0);
  }
`;

const SNOW_FRAG_SHADER = /* glsl */ `
  uniform vec3 uSnowColor;
  varying float vAlpha;
  varying vec2 vQuadUv;

  void main() {
    if (vAlpha <= 0.005) discard;
    float r = length(vQuadUv - 0.5) * 2.0;
    float softDisc = 1.0 - smoothstep(0.2, 1.0, r);
    float alpha = vAlpha * softDisc;
    if (alpha <= 0.01) discard;
    gl_FragColor = vec4(uSnowColor, alpha);
  }
`;

/**
 * Single-draw-call GPU instanced snowflake particle volume with sinusoidal flutter & wind drift.
 */
export class SnowSystem {
  public readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly boxSize = new THREE.Vector3(44, 24, 44);
  private readonly invTruckScratch = new THREE.Matrix4();
  private maxBudget = 2400;
  private activeCount = 900;

  constructor(maxInstances = 2400) {
    this.maxBudget = Math.max(200, maxInstances);

    const basePlane = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = basePlane.index;
    const posAttr = basePlane.getAttribute('position');
    const uvAttr = basePlane.getAttribute('uv');
    if (posAttr) this.geometry.setAttribute('position', posAttr);
    if (uvAttr) this.geometry.setAttribute('uv', uvAttr);
    basePlane.dispose();

    const seeds = new Float32Array(this.maxBudget * 3);
    let seed = 884217;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < this.maxBudget; i++) {
      seeds[i * 3] = rand();
      seeds[i * 3 + 1] = rand();
      seeds[i * 3 + 2] = rand();
    }
    this.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    this.geometry.instanceCount = 0;

    this.material = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT_SHADER,
      fragmentShader: SNOW_FRAG_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uSnowIntensity: { value: 0 },
        uWindStrength: { value: 0.25 },
        uWindDir: { value: new THREE.Vector2(1, 0) },
        uBoxOrigin: { value: new THREE.Vector3() },
        uBoxSize: { value: this.boxSize },
        uInvTruckMatrix: { value: new THREE.Matrix4() },
        uExcludeCab: { value: 0 },
        uSnowColor: { value: new THREE.Color(0xf0f5fc) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'WeatherSnowSystem';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  public setParticleBudget(count: number): void {
    this.activeCount = Math.max(0, Math.min(this.maxBudget, Math.round(count)));
  }

  public update(params: {
    timeS: number;
    intensity: number;
    windStrength: number;
    windDirX: number;
    windDirZ: number;
    cameraPos: THREE.Vector3;
    truckMatrixWorld: THREE.Matrix4 | null;
    daylightFactor: number;
  }): void {
    if (params.intensity <= 0.01 || this.activeCount <= 0) {
      this.mesh.visible = false;
      this.geometry.instanceCount = 0;
      return;
    }

    this.mesh.visible = true;
    this.geometry.instanceCount = this.activeCount;
    this.material.uniforms.uTime!.value = params.timeS;
    this.material.uniforms.uSnowIntensity!.value = params.intensity;
    this.material.uniforms.uWindStrength!.value = params.windStrength;
    (this.material.uniforms.uWindDir!.value as THREE.Vector2).set(params.windDirX, params.windDirZ);
    (this.material.uniforms.uBoxOrigin!.value as THREE.Vector3).copy(params.cameraPos);

    if (params.truckMatrixWorld) {
      this.invTruckScratch.copy(params.truckMatrixWorld).invert();
      (this.material.uniforms.uInvTruckMatrix!.value as THREE.Matrix4).copy(this.invTruckScratch);
      this.material.uniforms.uExcludeCab!.value = 1;
    } else {
      this.material.uniforms.uExcludeCab!.value = 0;
    }

    const col = this.material.uniforms.uSnowColor!.value as THREE.Color;
    const tone = 0.42 + params.daylightFactor * 0.58;
    col.setRGB(0.92 * tone, 0.95 * tone, 1.0 * tone);
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
