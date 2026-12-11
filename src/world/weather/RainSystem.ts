import * as THREE from 'three';

const RAIN_VERT_SHADER = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uRainIntensity;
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
    float activeMask = step(aSeed.x, max(0.0, uRainIntensity));
    float fallSpeed = 24.0 + aSeed.y * 12.0;
    float windSpeed = uWindStrength * 6.5;

    // Seamless camera-relative box wrap without JS per-frame loops
    vec3 localPos;
    localPos.x = mod(aSeed.x * uBoxSize.x + uTime * uWindDir.x * windSpeed + aSeed.z * 9.3, uBoxSize.x) - uBoxSize.x * 0.5;
    localPos.z = mod(aSeed.z * uBoxSize.z + uTime * uWindDir.y * windSpeed + aSeed.x * 7.1, uBoxSize.z) - uBoxSize.z * 0.5;
    localPos.y = mod(aSeed.y * uBoxSize.y - uTime * fallSpeed + aSeed.x * 13.7, uBoxSize.y) - uBoxSize.y * 0.5;

    vec3 worldCenter = uBoxOrigin + localPos;

    // Exclude raindrops from inside enclosed truck cab volume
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

    vec3 fallDir = normalize(vec3(uWindDir.x * windSpeed, -fallSpeed, uWindDir.y * windSpeed));
    vec3 toCam = normalize(cameraPosition - worldCenter);
    vec3 side = normalize(cross(fallDir, toCam));
    if (length(side) < 0.001) side = vec3(1.0, 0.0, 0.0);

    float streakLen = (0.48 + 0.42 * aSeed.z) * (0.65 + 0.55 * uRainIntensity);
    float streakWidth = 0.016;
    vec3 worldVertex = worldCenter + side * (position.x * streakWidth) + fallDir * (position.y * streakLen);

    float dist = length(worldCenter - cameraPosition);
    float nearFade = smoothstep(1.2, 3.8, dist);
    float farFade = 1.0 - smoothstep(uBoxSize.x * 0.30, uBoxSize.x * 0.48, dist);
    vAlpha = activeMask * nearFade * farFade * (0.28 + 0.42 * uRainIntensity);

    gl_Position = projectionMatrix * viewMatrix * vec4(worldVertex, 1.0);
  }
`;

const RAIN_FRAG_SHADER = /* glsl */ `
  uniform vec3 uRainColor;
  varying float vAlpha;
  varying vec2 vQuadUv;

  void main() {
    if (vAlpha <= 0.005) discard;
    float edgeX = 1.0 - abs(vQuadUv.x - 0.5) * 2.0;
    float edgeY = sin(clamp(vQuadUv.y, 0.0, 1.0) * 3.14159265);
    float alpha = vAlpha * smoothstep(0.0, 0.7, edgeX) * edgeY;
    if (alpha <= 0.01) discard;
    gl_FragColor = vec4(uRainColor, alpha);
  }
`;

/**
 * Single-draw-call GPU instanced streak particle volume moving seamlessly around camera.
 */
export class RainSystem {
  public readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly boxSize = new THREE.Vector3(46, 26, 46);
  private readonly invTruckScratch = new THREE.Matrix4();
  private maxBudget = 3000;
  private activeCount = 1100;

  constructor(maxInstances = 3000) {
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
    let seed = 133791;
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
      vertexShader: RAIN_VERT_SHADER,
      fragmentShader: RAIN_FRAG_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uRainIntensity: { value: 0 },
        uWindStrength: { value: 0.2 },
        uWindDir: { value: new THREE.Vector2(1, 0) },
        uBoxOrigin: { value: new THREE.Vector3() },
        uBoxSize: { value: this.boxSize },
        uInvTruckMatrix: { value: new THREE.Matrix4() },
        uExcludeCab: { value: 0 },
        uRainColor: { value: new THREE.Color(0xcbd9e8) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'WeatherRainSystem';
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
    lightColorHex: number;
    daylightFactor: number;
    lightningFlash: number;
  }): void {
    if (params.intensity <= 0.01 || this.activeCount <= 0) {
      this.mesh.visible = false;
      this.geometry.instanceCount = 0;
      return;
    }

    this.mesh.visible = true;
    this.geometry.instanceCount = this.activeCount;
    this.material.uniforms.uTime!.value = params.timeS;
    this.material.uniforms.uRainIntensity!.value = params.intensity;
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

    const col = this.material.uniforms.uRainColor!.value as THREE.Color;
    col.setHex(params.lightColorHex).lerp(new THREE.Color(0xbcd0e4), 0.55);
    const brightness = 0.25 + params.daylightFactor * 0.65 + params.lightningFlash * 0.45;
    col.multiplyScalar(brightness);
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
