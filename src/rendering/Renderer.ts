import * as THREE from 'three';
import type { EventBus } from '@core/EventBus';
import type { EngineError } from '@/types/engine';
import type { QualityProfile } from '@/types/graphics';
import { detectWebGL2Support } from '@utils/webgl';

export class Renderer {
  public readonly webgl: THREE.WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly eventBus: EventBus;

  private width = 1;
  private height = 1;
  private effectiveRenderScale = 1.0;
  private currentProfile: QualityProfile;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  private readonly handleResize = (): void => {
    this.updateSize();
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.eventBus.emit('renderer:contextlost');
  };

  private readonly handleContextRestored = (): void => {
    this.configureRendererState(this.currentProfile);
    this.updateSize();
    this.eventBus.emit('renderer:contextrestored');
  };

  constructor(canvas: HTMLCanvasElement, initialProfile: QualityProfile, eventBus: EventBus) {
    this.canvas = canvas;
    this.currentProfile = initialProfile;
    this.eventBus = eventBus;
    this.effectiveRenderScale = initialProfile.renderScale;

    if (!detectWebGL2Support()) {
      const error: EngineError = {
        code: 'WEBGL_UNSUPPORTED',
        title: 'WebGL 2 Not Supported',
        message:
          'Your browser or graphics driver does not support WebGL 2, which is required for Himalayan Truck Simulator 3D.',
        recoverable: false,
      };
      throw error;
    }

    try {
      this.webgl = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: initialProfile.antialias,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
      });
    } catch (err) {
      const error: EngineError = {
        code: 'WEBGL_UNSUPPORTED',
        title: 'WebGL Initialization Failed',
        message: err instanceof Error ? err.message : 'Unable to create WebGL2 context.',
        recoverable: true,
      };
      throw error;
    }

    this.configureRendererState(initialProfile);
    this.updateSize();

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    window.addEventListener('resize', this.handleResize);

    if (typeof ResizeObserver !== 'undefined') {
      const parent = this.canvas.parentElement ?? this.canvas;
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(parent);
    }
  }

  private configureRendererState(profile: QualityProfile): void {
    this.webgl.info.autoReset = false;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.1;
    this.webgl.shadowMap.enabled = profile.shadowsEnabled;
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.webgl.shadowMap.autoUpdate = true;
  }

  public applyQuality(profile: QualityProfile, renderScaleOverride?: number): void {
    this.currentProfile = profile;
    this.effectiveRenderScale = renderScaleOverride ?? profile.renderScale;
    this.configureRendererState(profile);
    this.updatePixelRatio();
  }

  public setAdaptiveRenderScale(scale: number): void {
    this.effectiveRenderScale = scale;
    this.updatePixelRatio();
  }

  public getSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  public getAspect(): number {
    return this.height > 0 ? this.width / this.height : 16 / 9;
  }

  public resetRenderStats(): void {
    this.webgl.info.reset();
  }

  public getRenderStats(): { drawCalls: number; triangles: number } {
    return {
      drawCalls: this.webgl.info.render.calls,
      triangles: this.webgl.info.render.triangles,
    };
  }

  public getMemoryStats(): { textures: number; geometries: number } {
    return {
      textures: this.webgl.info.memory.textures,
      geometries: this.webgl.info.memory.geometries,
    };
  }

  public getRendererInfo(): { api: string; gpuName: string; webgpuSupported: boolean } {
    const gl = this.webgl.getContext();
    let gpuName = 'WebGL 2 GPU';
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        gpuName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || gpuName);
      } else {
        gpuName = String(gl.getParameter(gl.RENDERER) || gpuName);
      }
    } catch {
      // Ignore context query errors
    }
    const webgpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;
    return {
      api: 'WebGL 2',
      gpuName,
      webgpuSupported,
    };
  }

  public updateSize(): void {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    const rawW = parent ? parent.clientWidth : window.innerWidth;
    const rawH = parent ? parent.clientHeight : window.innerHeight;

    this.width = Math.max(1, Math.floor(rawW));
    this.height = Math.max(1, Math.floor(rawH));

    this.updatePixelRatio();
    this.webgl.setSize(this.width, this.height, false);
  }

  private updatePixelRatio(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const capped = Math.min(dpr, this.currentProfile.pixelRatioCap);
    const ratio = Math.max(0.5, capped * this.effectiveRenderScale);
    this.webgl.setPixelRatio(ratio);
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.disposed) return;
    this.webgl.info.reset();
    this.webgl.render(scene, camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('resize', this.handleResize);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.webgl.dispose();
  }
}
