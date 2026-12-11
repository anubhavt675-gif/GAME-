import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { env } from '@utils/env';
import { disposeObject3D } from '@utils/disposal';
import type { EventBus } from './EventBus';

export type CachedAssetType = 'gltf' | 'texture' | 'ktx2' | 'envmap';

interface CachedAsset {
  type: CachedAssetType;
  value: unknown;
  renderTarget?: THREE.WebGLRenderTarget;
}

export class ResourceManager {
  private readonly cache = new Map<string, CachedAsset>();
  private readonly eventBus: EventBus | null;

  private gltfLoader: GLTFLoader | null = null;
  private dracoLoader: DRACOLoader | null = null;
  private ktx2Loader: KTX2Loader | null = null;
  private textureLoader: THREE.TextureLoader | null = null;
  private rgbeLoader: RGBELoader | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;

  private totalQueued = 0;
  private totalLoaded = 0;

  constructor(eventBus: EventBus | null = null) {
    this.eventBus = eventBus;
  }

  private getTextureLoader(): THREE.TextureLoader {
    if (!this.textureLoader) {
      this.textureLoader = new THREE.TextureLoader();
    }
    return this.textureLoader;
  }

  private getGLTFLoader(): GLTFLoader {
    if (!this.gltfLoader) {
      this.dracoLoader = new DRACOLoader();
      this.dracoLoader.setDecoderPath(env.dracoDecoderPath);
      this.gltfLoader = new GLTFLoader();
      this.gltfLoader.setDRACOLoader(this.dracoLoader);
      this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    }
    return this.gltfLoader;
  }

  private getKTX2Loader(renderer: THREE.WebGLRenderer): KTX2Loader {
    if (!this.ktx2Loader) {
      this.ktx2Loader = new KTX2Loader();
      this.ktx2Loader.setTranscoderPath(env.ktx2TranscoderPath);
      this.ktx2Loader.detectSupport(renderer);
    }
    return this.ktx2Loader;
  }

  private getRGBELoader(): RGBELoader {
    if (!this.rgbeLoader) {
      this.rgbeLoader = new RGBELoader();
    }
    return this.rgbeLoader;
  }

  public attachKTX2(renderer: THREE.WebGLRenderer): void {
    const loader = this.getGLTFLoader();
    loader.setKTX2Loader(this.getKTX2Loader(renderer));
  }

  public getCached<T>(key: string): T | undefined {
    return this.cache.get(key)?.value as T | undefined;
  }

  public hasCached(key: string): boolean {
    return this.cache.has(key);
  }

  public async loadGLTF(url: string, onProgress?: (ratio: number) => void): Promise<GLTF> {
    const existing = this.getCached<GLTF>(url);
    if (existing) {
      onProgress?.(1);
      return existing;
    }

    this.beginLoad(url);
    try {
      const gltf = await this.getGLTFLoader().loadAsync(url, (event) => {
        if (onProgress && event.lengthComputable && event.total > 0) {
          onProgress(Math.min(1, Math.max(0, event.loaded / event.total)));
        }
      });
      onProgress?.(1);
      this.cache.set(url, { type: 'gltf', value: gltf });
      this.finishLoad(url);
      return gltf;
    } catch (error) {
      this.finishLoad(url);
      throw new Error(
        `Failed to load GLTF asset "${url}": ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  public async loadTexture(url: string, fallbackColor = '#5d6670'): Promise<THREE.Texture> {
    const existing = this.getCached<THREE.Texture>(url);
    if (existing) return existing;

    this.beginLoad(url);
    try {
      const texture = await this.getTextureLoader().loadAsync(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.cache.set(url, { type: 'texture', value: texture });
      this.finishLoad(url);
      return texture;
    } catch (error) {
      console.warn(`[ResourceManager] Texture "${url}" failed to load, using fallback:`, error);
      const fallback = this.createFallbackTexture(fallbackColor);
      this.cache.set(url, { type: 'texture', value: fallback });
      this.finishLoad(url);
      return fallback;
    }
  }

  public async loadKTX2Texture(
    url: string,
    renderer: THREE.WebGLRenderer,
  ): Promise<THREE.CompressedTexture | THREE.Texture> {
    const existing = this.getCached<THREE.CompressedTexture>(url);
    if (existing) return existing;

    this.beginLoad(url);
    try {
      const texture = await this.getKTX2Loader(renderer).loadAsync(url);
      this.cache.set(url, { type: 'ktx2', value: texture });
      this.finishLoad(url);
      return texture;
    } catch (error) {
      console.warn(`[ResourceManager] KTX2 "${url}" failed to load, using fallback:`, error);
      const fallback = this.createFallbackTexture('#4b525a');
      this.cache.set(url, { type: 'texture', value: fallback });
      this.finishLoad(url);
      return fallback;
    }
  }

  public async loadEnvironmentMap(
    url: string,
    renderer: THREE.WebGLRenderer,
  ): Promise<THREE.Texture> {
    const existing = this.getCached<THREE.Texture>(url);
    if (existing) return existing;

    this.beginLoad(url);
    try {
      const hdrTexture = await this.getRGBELoader().loadAsync(url);
      if (!this.pmremGenerator) {
        this.pmremGenerator = new THREE.PMREMGenerator(renderer);
        this.pmremGenerator.compileEquirectangularShader();
      }
      const envRT = this.pmremGenerator.fromEquirectangular(hdrTexture);
      const envMap = envRT.texture;
      hdrTexture.dispose();
      this.cache.set(url, { type: 'envmap', value: envMap, renderTarget: envRT });
      this.finishLoad(url);
      return envMap;
    } catch (error) {
      this.finishLoad(url);
      throw new Error(
        `Failed to load environment map "${url}": ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  public createProceduralEnvironmentMap(
    renderer: THREE.WebGLRenderer,
    sunDirection: THREE.Vector3,
  ): THREE.Texture {
    const cacheKey = '__procedural-himalayan-ibl__';
    const existing = this.getCached<THREE.Texture>(cacheKey);
    if (existing) return existing;

    if (!this.pmremGenerator) {
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
      this.pmremGenerator.compileEquirectangularShader();
    }

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x7fb4e4);
    const domeGeo = new THREE.SphereGeometry(50, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uSunDir: { value: sunDirection.clone().normalize() } },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          float up = vDir.y;
          vec3 sky = mix(vec3(0.82, 0.90, 0.96), vec3(0.18, 0.44, 0.78), clamp(up, 0.0, 1.0));
          vec3 ground = mix(vec3(0.82, 0.90, 0.96), vec3(0.28, 0.31, 0.25), clamp(-up * 2.5, 0.0, 1.0));
          vec3 col = up >= 0.0 ? sky : ground;
          float sun = pow(max(dot(normalize(vDir), uSunDir), 0.0), 32.0);
          col += vec3(1.0, 0.92, 0.78) * sun * 2.0;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);

    const envRT = this.pmremGenerator.fromScene(envScene, 0.04);
    domeGeo.dispose();
    domeMat.dispose();
    this.cache.set(cacheKey, { type: 'envmap', value: envRT.texture, renderTarget: envRT });
    return envRT.texture;
  }

  public createFallbackTexture(hexColor = '#5d6670'): THREE.DataTexture {
    const color = new THREE.Color(hexColor);
    const r = Math.round(color.r * 255);
    const g = Math.round(color.g * 255);
    const b = Math.round(color.b * 255);
    const data = new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);
    const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public release(key: string): void {
    const entry = this.cache.get(key);
    if (!entry) return;
    this.disposeEntry(entry);
    this.cache.delete(key);
  }

  public getCacheCount(): number {
    return this.cache.size;
  }

  public disposeAll(): void {
    for (const entry of this.cache.values()) {
      this.disposeEntry(entry);
    }
    this.cache.clear();

    this.dracoLoader?.dispose();
    this.dracoLoader = null;
    this.ktx2Loader?.dispose();
    this.ktx2Loader = null;
    this.pmremGenerator?.dispose();
    this.pmremGenerator = null;
    this.gltfLoader = null;
    this.textureLoader = null;
    this.rgbeLoader = null;
  }

  private disposeEntry(entry: CachedAsset): void {
    if (entry.renderTarget) {
      entry.renderTarget.dispose();
    }
    if (entry.type === 'gltf') {
      const gltf = entry.value as GLTF;
      disposeObject3D(gltf.scene);
    } else if (entry.value instanceof THREE.Texture) {
      entry.value.dispose();
    }
  }

  private beginLoad(item: string): void {
    this.totalQueued++;
    this.emitProgress(item);
  }

  private finishLoad(item: string): void {
    this.totalLoaded++;
    this.emitProgress(item);
  }

  private emitProgress(item: string): void {
    const ratio = this.totalQueued > 0 ? Math.min(1, this.totalLoaded / this.totalQueued) : 1;
    this.eventBus?.emit('loading:progress', {
      stage: 'environment',
      loaded: this.totalLoaded,
      total: this.totalQueued,
      ratio,
      label: `Loading ${item}`,
    });
  }
}
