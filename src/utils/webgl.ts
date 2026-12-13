import type {
  GraphicsTier,
  HardwareCapabilities,
  HardwareTier,
  QualityPreset,
} from '@/types/graphics';

export function detectWebGL2Support(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      failIfMajorPerformanceCaveat: false,
    });
    return gl !== null;
  } catch {
    return false;
  }
}

export function detectHardwareCapabilities(): HardwareCapabilities {
  const wasmSupported =
    typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const workerSupported = typeof Worker !== 'undefined';
  const webgpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;

  if (typeof document === 'undefined' || typeof navigator === 'undefined') {
    return {
      webgl2Supported: false,
      webgpuSupported,
      wasmSupported,
      workerSupported,
      rendererName: 'Headless',
      vendorName: 'Node',
      maxTextureSize: 4096,
      hardwareConcurrency: 4,
      deviceMemoryGb: null,
      isMobile: false,
      isIntegratedGpu: false,
      isIntelArc: false,
      tier: 'medium',
      recommendedPreset: 'MEDIUM',
      recommendedTier: 'BALANCED',
    };
  }

  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const hardwareConcurrency = navigator.hardwareConcurrency || 4;
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof navWithMem.deviceMemory === 'number' ? navWithMem.deviceMemory : null;

  let webgl2Supported = false;
  let rendererName = 'Unknown GPU';
  let vendorName = 'Unknown';
  let maxTextureSize = 4096;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (gl) {
      webgl2Supported = true;
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || rendererName);
        vendorName = String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || vendorName);
      } else {
        rendererName = String(gl.getParameter(gl.RENDERER) || rendererName);
        vendorName = String(gl.getParameter(gl.VENDOR) || vendorName);
      }
      const loseCtx = gl.getExtension('WEBGL_lose_context');
      loseCtx?.loseContext();
    }
  } catch {
    webgl2Supported = false;
  }

  const lowerRenderer = rendererName.toLowerCase();
  const isSoftwareRenderer =
    lowerRenderer.includes('swiftshader') ||
    lowerRenderer.includes('llvmpipe') ||
    lowerRenderer.includes('software');
  const isIntelArc =
    /\bintel\b.*\barc\b|arc\s*\(tm\)|arc\s+graphics|intel\(r\)\s+arc/i.test(rendererName);
  const isIntegratedGpu =
    isSoftwareRenderer ||
    isIntelArc ||
    lowerRenderer.includes('intel') ||
    lowerRenderer.includes('uhd') ||
    lowerRenderer.includes('iris') ||
    lowerRenderer.includes('vega 8') ||
    lowerRenderer.includes('mali') ||
    lowerRenderer.includes('adreno') ||
    lowerRenderer.includes('apple gpu');
  const isDiscreteHighEnd =
    /rtx|rx 6[7-9]|rx 7[6-9]|radeon pro|gtx 10[78]0|gtx 1660|quadro|arc a7/i.test(rendererName);

  let tier: HardwareTier;
  let recommendedPreset: QualityPreset;
  let recommendedTier: GraphicsTier;

  if (isSoftwareRenderer || (isMobile && (deviceMemoryGb ?? 4) <= 3)) {
    tier = 'low';
    recommendedPreset = 'LOW';
    recommendedTier = 'ULTRA_PERFORMANCE';
  } else if (isDiscreteHighEnd && !isMobile && hardwareConcurrency >= 8 && maxTextureSize >= 8192) {
    tier = 'ultra';
    recommendedPreset = 'HIGH';
    recommendedTier = 'HIGH';
  } else if (isIntelArc && !isMobile) {
    // Intel Arc Integrated Graphics (DX12 FL 12.2 / hardware-accelerated Chrome):
    // Target crisp 1080p High with 1024 shadows & dynamic 65-100% scaling
    tier = 'high';
    recommendedPreset = 'HIGH';
    recommendedTier = 'HIGH';
  } else if (!isIntegratedGpu && !isMobile && hardwareConcurrency >= 6 && maxTextureSize >= 8192) {
    tier = 'high';
    recommendedPreset = 'HIGH';
    recommendedTier = 'HIGH';
  } else if (
    isMobile ||
    (isIntegratedGpu && (hardwareConcurrency <= 4 || (deviceMemoryGb ?? 8) <= 4))
  ) {
    tier = 'low';
    recommendedPreset = 'LOW';
    recommendedTier = 'PERFORMANCE';
  } else {
    tier = 'medium';
    recommendedPreset = 'MEDIUM';
    recommendedTier = 'BALANCED';
  }

  return {
    webgl2Supported,
    webgpuSupported,
    wasmSupported,
    workerSupported,
    rendererName,
    vendorName,
    maxTextureSize,
    hardwareConcurrency,
    deviceMemoryGb,
    isMobile,
    isIntegratedGpu,
    isIntelArc,
    tier,
    recommendedPreset,
    recommendedTier,
  };
}
