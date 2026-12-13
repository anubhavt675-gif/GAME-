import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityPreset, QualityProfile } from '@/types/graphics';
import type { Renderer } from './Renderer';

export type PostFxActiveMode = 'off' | 'high-cinematic' | 'ultra-filmic';

const HIMALAYAN_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.1 },
    uSaturation: { value: 1.14 },
    uVignette: { value: 0.1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      col = (col - 0.5) * uContrast + 0.5;
      col = clamp(col, 0.0, 4.0);

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      vec3 shadowCool = vec3(0.97, 0.99, 1.03);
      vec3 highlightWarm = vec3(1.02, 1.00, 0.97);
      float lumT = smoothstep(0.08, 0.85, luma);
      col *= mix(shadowCool, highlightWarm, lumT);

      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette;
      col *= clamp(vig, 0.80, 1.0);

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

export class PostProcessing {
  private readonly renderer: Renderer;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;

  private activeMode: PostFxActiveMode = 'off';
  private builtPreset: QualityPreset | null = null;

  constructor(
    renderer: Renderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    profile: QualityProfile,
  ) {
    this.renderer = renderer;
    this.applyQuality(profile, scene, camera);
  }

  public isEnabled(): boolean {
    return this.activeMode !== 'off';
  }

  public getActiveMode(): PostFxActiveMode {
    return this.activeMode;
  }

  public applyQuality(profile: QualityProfile, scene: THREE.Scene, camera: THREE.Camera): void {
    const desiredMode: PostFxActiveMode = !profile.postProcessing
      ? 'off'
      : profile.preset === 'ULTRA'
        ? 'ultra-filmic'
        : 'high-cinematic';

    if (desiredMode === 'off') {
      this.dispose();
      this.activeMode = 'off';
      this.builtPreset = null;
      return;
    }

    if (this.composer && this.builtPreset === profile.preset) {
      return;
    }

    this.dispose();

    const { width, height } = this.renderer.getSize();
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);

    try {
      const renderTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
        type: desiredMode === 'ultra-filmic' ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: desiredMode === 'ultra-filmic' && profile.antialias ? 2 : 0,
      });
      this.composer = new EffectComposer(this.renderer.webgl, renderTarget);
      this.composer.setPixelRatio(this.renderer.webgl.getPixelRatio());
      this.renderPass = new RenderPass(scene, camera);
      this.composer.addPass(this.renderPass);

      if (desiredMode === 'ultra-filmic') {
        // Subtle bloom only on true highlights (> 1.18 linear) at half-res cost
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(
            Math.max(1, Math.floor(safeW * 0.5)),
            Math.max(1, Math.floor(safeH * 0.5)),
          ),
          0.07,
          0.25,
          1.18,
        );
        this.composer.addPass(this.bloomPass);
      }

      this.gradePass = new ShaderPass(HIMALAYAN_GRADE_SHADER);
      this.composer.addPass(this.gradePass);

      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);

      this.composer.setSize(safeW, safeH);
      this.activeMode = desiredMode;
      this.builtPreset = profile.preset;
    } catch (err) {
      console.warn('[PostProcessing] Composer init failed; falling back to direct render:', err);
      this.dispose();
      this.activeMode = 'off';
      this.builtPreset = null;
    }
  }

  public resize(width: number, height: number): void {
    if (!this.composer || this.activeMode === 'off') return;
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.composer.setPixelRatio(this.renderer.webgl.getPixelRatio());
    this.composer.setSize(safeW, safeH);
  }

  public syncRenderScale(): void {
    if (!this.composer || this.activeMode === 'off') return;
    const { width, height } = this.renderer.getSize();
    this.resize(width, height);
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.activeMode !== 'off' && this.composer) {
      if (this.renderPass) {
        this.renderPass.scene = scene;
        this.renderPass.camera = camera;
      }
      // Reset once per frame because renderer.info.autoReset is false (captures full scene stats)
      this.renderer.resetRenderStats();
      this.composer.render();
      return;
    }
    this.renderer.render(scene, camera);
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();

    this.bloomPass = null;
    this.gradePass = null;
    this.outputPass = null;
    this.renderPass = null;
    this.composer = null;
    this.activeMode = 'off';
    this.builtPreset = null;
  }
}
