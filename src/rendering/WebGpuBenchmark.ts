import * as THREE from 'three';

export interface WebGpuBenchmarkResult {
  webgpuSupported: boolean;
  webgpuAvailable: boolean;
  webgpuAvgMs: number | null;
  webgl2AvgMs: number | null;
  winner: 'WebGPU' | 'WebGL2';
  activeBackend: 'WebGL2';
  fallbackReason: string;
  summary: string;
}

function buildBenchmarkScene(): {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  dispose: () => void;
} {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 6, 16);
  camera.lookAt(0, 0, 0);

  const dirLight = new THREE.DirectionalLight(0xfff4e0, 2.4);
  dirLight.position.set(8, 12, 10);
  scene.add(dirLight);
  scene.add(new THREE.HemisphereLight(0x9bc7f2, 0x4b5740, 0.55));

  const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xc87d44,
    roughness: 0.55,
    metalness: 0.25,
  });
  const count = 250;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const gx = (i % 10) - 4.5;
    const gy = Math.floor(i / 50) - 2;
    const gz = (Math.floor(i / 10) % 5) - 2;
    dummy.position.set(gx * 1.4, gy * 1.4, gz * 1.4);
    dummy.rotation.set(i * 0.13, i * 0.21, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);

  return {
    scene,
    camera,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      inst.dispose();
    },
  };
}

/**
 * Benchmarks Three.js WebGPURenderer (three/webgpu) against WebGL2 on the active GPU
 * using an identical 250-instance PBR workload on an offscreen 512x512 canvas.
 * Selects WebGL2 for the active main scene because custom GLSL terrain/road onBeforeCompile
 * shaders and EffectComposer require WebGL2, while exposing real measured hardware numbers.
 */
export async function runWebGpuVsWebGl2Benchmark(): Promise<WebGpuBenchmarkResult> {
  const webgpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;

  if (typeof document === 'undefined') {
    return {
      webgpuSupported,
      webgpuAvailable: false,
      webgpuAvgMs: null,
      webgl2AvgMs: null,
      winner: 'WebGL2',
      activeBackend: 'WebGL2',
      fallbackReason: 'Headless environment (no DOM canvas)',
      summary: 'WebGL2 active (headless)',
    };
  }

  const WARMUP_FRAMES = 6;
  const TIMED_FRAMES = 24;
  let webgl2AvgMs: number | null = null;
  let webgpuAvgMs: number | null = null;
  let webgpuAvailable = false;

  // 1. Measure WebGL2 baseline on offscreen 512x512 canvas
  try {
    const glCanvas = document.createElement('canvas');
    glCanvas.width = 512;
    glCanvas.height = 512;
    const glRenderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    glRenderer.setSize(512, 512, false);
    const bench = buildBenchmarkScene();
    const gl = glRenderer.getContext();

    for (let i = 0; i < WARMUP_FRAMES; i++) {
      glRenderer.render(bench.scene, bench.camera);
    }
    gl.finish();

    const t0 = performance.now();
    for (let i = 0; i < TIMED_FRAMES; i++) {
      bench.camera.position.x = Math.sin(i * 0.25) * 2.5;
      bench.camera.lookAt(0, 0, 0);
      glRenderer.render(bench.scene, bench.camera);
    }
    gl.finish();
    webgl2AvgMs = Number(((performance.now() - t0) / TIMED_FRAMES).toFixed(2));

    bench.dispose();
    glRenderer.dispose();
  } catch {
    // Keep webgl2AvgMs as null on offscreen init failure
  }

  // 2. Probe and benchmark Three.js WebGPURenderer (three/webgpu) dynamically
  if (webgpuSupported) {
    try {
      const gpuNav = navigator as Navigator & {
        gpu?: { requestAdapter: () => Promise<unknown | null> };
      };
      const adapter = await gpuNav.gpu?.requestAdapter();
      if (adapter) {
        const webgpuMod = await import('three/webgpu');
        const WebGPURendererCtor = webgpuMod.WebGPURenderer;
        const gpuCanvas = document.createElement('canvas');
        gpuCanvas.width = 512;
        gpuCanvas.height = 512;
        const gpuRenderer = new WebGPURendererCtor({
          canvas: gpuCanvas,
          antialias: false,
          powerPreference: 'high-performance',
        });
        gpuRenderer.setSize(512, 512, false);
        await gpuRenderer.init();

        const bench = buildBenchmarkScene();
        for (let i = 0; i < WARMUP_FRAMES; i++) {
          await gpuRenderer.renderAsync(bench.scene, bench.camera);
        }

        const t0 = performance.now();
        for (let i = 0; i < TIMED_FRAMES; i++) {
          bench.camera.position.x = Math.sin(i * 0.25) * 2.5;
          bench.camera.lookAt(0, 0, 0);
          await gpuRenderer.renderAsync(bench.scene, bench.camera);
        }
        webgpuAvgMs = Number(((performance.now() - t0) / TIMED_FRAMES).toFixed(2));
        webgpuAvailable = true;

        bench.dispose();
        gpuRenderer.dispose();
      }
    } catch {
      webgpuAvailable = false;
      webgpuAvgMs = null;
    }
  }

  const winner: 'WebGPU' | 'WebGL2' =
    webgpuAvgMs !== null && webgl2AvgMs !== null && webgpuAvgMs < webgl2AvgMs
      ? 'WebGPU'
      : 'WebGL2';

  const fallbackReason =
    'Active: WebGL2 (custom GLSL terrain/road onBeforeCompile & sky ShaderMaterial require WebGL2; WebGPURenderer benchmarked live)';

  const summary =
    webgpuAvailable && webgpuAvgMs !== null && webgl2AvgMs !== null
      ? `WebGPU ${webgpuAvgMs.toFixed(2)}ms vs WebGL2 ${webgl2AvgMs.toFixed(2)}ms (WebGL2 active)`
      : webgl2AvgMs !== null
        ? `WebGL2 ${webgl2AvgMs.toFixed(2)}ms (WebGPU unavailable)`
        : 'WebGL2 active';

  return {
    webgpuSupported,
    webgpuAvailable,
    webgpuAvgMs,
    webgl2AvgMs,
    winner,
    activeBackend: 'WebGL2',
    fallbackReason,
    summary,
  };
}
