export type QualityPreset = 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';

export type GraphicsTier = 'ULTRA_PERFORMANCE' | 'PERFORMANCE' | 'BALANCED' | 'HIGH' | 'ULTRA';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';

export type HardwareTier = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityProfile {
  preset: QualityPreset;
  label: string;
  renderScale: number;
  pixelRatioCap: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowQuality: ShadowQuality;
  shadowMapSize: number;
  fogScale: number;
  lodBias: number;
  postProcessing: boolean;
  maxAnisotropy: number;
}

export interface HardwareCapabilities {
  webgl2Supported: boolean;
  webgpuSupported: boolean;
  wasmSupported: boolean;
  workerSupported: boolean;
  rendererName: string;
  vendorName: string;
  maxTextureSize: number;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
  isMobile: boolean;
  isIntegratedGpu: boolean;
  isIntelArc: boolean;
  tier: HardwareTier;
  recommendedPreset: QualityPreset;
  recommendedTier: GraphicsTier;
}
