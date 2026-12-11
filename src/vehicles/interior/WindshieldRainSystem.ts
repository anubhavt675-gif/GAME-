import * as THREE from 'three';

const WINDSHIELD_RAIN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WINDSHIELD_RAIN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRainIntensity;
  uniform float uWetness;
  uniform float uDensityScale;
  uniform float uWiperNorm01;
  uniform float uWipedCleanFactor;
  uniform vec3 uLightTint;
  varying vec2 vUv;

  float wHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float dropletLayer(vec2 uv, float scale, float speed) {
    vec2 gridUv = uv * vec2(scale * 2.4, scale);
    float colId = floor(gridUv.x);
    float colRand = wHash(vec2(colId, scale));
    gridUv.y += uTime * speed * (0.65 + colRand * 0.7) + colRand * 12.0;

    vec2 cell = floor(gridUv);
    vec2 f = fract(gridUv) - 0.5;
    float rnd = wHash(cell + scale * 17.0);
    if (rnd < 0.42) return 0.0;

    vec2 offset = vec2((wHash(cell + 3.1) - 0.5) * 0.45, (rnd - 0.5) * 0.35);
    vec2 d = f - offset;
    d.y *= 0.62;
    float r = length(d);
    return smoothstep(0.28, 0.05, r);
  }

  void main() {
    if (uWetness <= 0.01 && uRainIntensity <= 0.01) discard;

    // Dual wiper arc geometry in windshield UV space (pivots at bottom quarter & three-quarter X)
    vec2 pLeft = vec2(vUv.x - 0.27, vUv.y + 0.06);
    vec2 pRight = vec2(vUv.x - 0.73, vUv.y + 0.06);
    float inLeftArc = step(length(pLeft), 0.76) * step(0.14, length(pLeft));
    float inRightArc = step(length(pRight), 0.76) * step(0.14, length(pRight));

    float angLeft = atan(pLeft.x, pLeft.y);
    float angRight = atan(pRight.x, pRight.y);
    float bladeAngle = mix(-1.25, 0.95, uWiperNorm01);

    float wipeSweepMask = max(inLeftArc, inRightArc);
    float bladeTrail =
      max(
        inLeftArc * exp(-abs(angLeft - bladeAngle) * 4.5),
        inRightArc * exp(-abs(angRight - bladeAngle) * 4.5)
      );

    float clearZone = clamp(wipeSweepMask * (uWipedCleanFactor * 0.92 + bladeTrail * 0.45), 0.0, 0.96);

    float density = clamp(uDensityScale, 0.35, 1.4);
    float dropsLarge = dropletLayer(vUv, 14.0 * density, 0.34);
    float dropsFine = dropletLayer(vUv + vec2(0.17, 0.41), 28.0 * density, 0.14);
    float trails = dropletLayer(vUv * vec2(1.4, 0.45), 18.0 * density, 0.68) * 0.55;

    float waterMask = clamp((dropsLarge * 0.85 + dropsFine * 0.55 + trails) * (0.25 + 0.95 * max(uRainIntensity, uWetness * 0.7)), 0.0, 1.0);
    waterMask *= (1.0 - clearZone);

    // Light edge refraction & glistening droplet beads inside windshield
    float specularGlint = smoothstep(0.55, 0.95, dropsLarge) * 0.42;
    float mist = (1.0 - wipeSweepMask * uWipedCleanFactor * 0.85) * uWetness * 0.14;
    float alpha = clamp(waterMask * 0.78 + mist, 0.0, 0.82);
    if (alpha <= 0.01) discard;

    vec3 dropColor = mix(vec3(0.68, 0.80, 0.92), uLightTint, 0.38) + vec3(specularGlint);
    gl_FragColor = vec4(dropColor, alpha);
  }
`;

/**
 * Lightweight windshield rain droplet & wiper-clearing shader mounted in cabin windshield plane.
 * Active only when cockpit camera is selected & rainfall / moisture exists.
 */
export class WindshieldRainSystem {
  public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.ShaderMaterial;
  private enabled = true;
  private qualityAllowed = true;
  private densityScale = 0.85;
  private wipedCleanFactor = 0;
  private surfaceDropletLoad = 0;
  private timeS = 0;

  constructor() {
    this.geometry = new THREE.PlaneGeometry(1.94, 0.68, 1, 1);
    this.material = new THREE.ShaderMaterial({
      vertexShader: WINDSHIELD_RAIN_VERT,
      fragmentShader: WINDSHIELD_RAIN_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uRainIntensity: { value: 0 },
        uWetness: { value: 0 },
        uDensityScale: { value: 0.85 },
        uWiperNorm01: { value: 0 },
        uWipedCleanFactor: { value: 0 },
        uLightTint: { value: new THREE.Color(0xdbe8f5) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'CockpitWindshieldRainOverlay';
    this.mesh.renderOrder = 5;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
  }

  public bindToRig(rigRoot: THREE.Object3D, visualOffsetY: number): void {
    // Matches cabin twin-pane windshield position & tilt angle facing +Z toward cockpit driver eye
    this.mesh.position.set(0, 2.34 + visualOffsetY, -2.755);
    this.mesh.rotation.set(-0.1, 0, 0);
    rigRoot.add(this.mesh);
  }

  public applyQuality(enabled: boolean, densityScale: number): void {
    this.qualityAllowed = enabled;
    this.densityScale = densityScale;
    this.material.uniforms.uDensityScale!.value = densityScale;
  }

  public setUserEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public update(params: {
    dt: number;
    cockpitActive: boolean;
    rainIntensity: number;
    wiperNorm01: number;
    wiperMoving: boolean;
    lightTintHex: number;
  }): void {
    const dt = Math.min(params.dt, 0.1);
    this.timeS += dt;

    // Accumulate droplets during rain, dry gradually after rain stops, and clear cleanly when wipers sweep
    if (params.rainIntensity > 0.02) {
      this.surfaceDropletLoad = Math.min(
        1,
        this.surfaceDropletLoad + dt * (0.18 + params.rainIntensity * 0.45),
      );
    } else {
      this.surfaceDropletLoad = Math.max(0, this.surfaceDropletLoad - dt * 0.22);
    }

    if (params.wiperMoving) {
      this.wipedCleanFactor = Math.min(1, this.wipedCleanFactor + dt * 4.5);
      this.surfaceDropletLoad = Math.max(0, this.surfaceDropletLoad - dt * 0.35);
    } else {
      const reDirtyRate = 0.08 + params.rainIntensity * 0.32;
      this.wipedCleanFactor = Math.max(0, this.wipedCleanFactor - dt * reDirtyRate);
    }

    const active =
      params.cockpitActive &&
      this.enabled &&
      this.qualityAllowed &&
      (params.rainIntensity > 0.01 || this.surfaceDropletLoad > 0.015);

    this.mesh.visible = active;
    if (!active) return;

    this.material.uniforms.uTime!.value = this.timeS;
    this.material.uniforms.uRainIntensity!.value = params.rainIntensity;
    this.material.uniforms.uWetness!.value = this.surfaceDropletLoad;
    this.material.uniforms.uWiperNorm01!.value = params.wiperNorm01;
    this.material.uniforms.uWipedCleanFactor!.value = this.wipedCleanFactor;
    (this.material.uniforms.uLightTint!.value as THREE.Color).setHex(params.lightTintHex);
  }

  public getSurfaceDropletLoad(): number {
    return this.surfaceDropletLoad;
  }

  public getWipedCleanFactor(): number {
    return this.wipedCleanFactor;
  }

  public getDensityScale(): number {
    return this.densityScale;
  }

  public reset(): void {
    this.surfaceDropletLoad = 0;
    this.wipedCleanFactor = 0;
    this.mesh.visible = false;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
