import type {
  GraphicsTier,
  HardwareCapabilities,
  QualityPreset,
  QualityProfile,
} from '@/types/graphics';
import { detectHardwareCapabilities } from '@utils/webgl';

export const QUALITY_PRESET_ORDER: readonly QualityPreset[] = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

export const GRAPHICS_TIER_ORDER: readonly GraphicsTier[] = [
  'ULTRA_PERFORMANCE',
  'PERFORMANCE',
  'BALANCED',
  'HIGH',
  'ULTRA',
];

export interface GraphicsTierSpec {
  tier: GraphicsTier;
  label: string;
  shortLabel: string;
  basePreset: QualityPreset;
  renderScale: number;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  postProcessing: boolean;
}

export const GRAPHICS_TIER_SPECS: Record<GraphicsTier, GraphicsTierSpec> = {
  ULTRA_PERFORMANCE: {
    tier: 'ULTRA_PERFORMANCE',
    label: 'Ultra Performance (Max FPS · 65% Scale)',
    shortLabel: 'Ultra Perf',
    basePreset: 'LOW',
    renderScale: 0.65,
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: false,
    postProcessing: false,
  },
  PERFORMANCE: {
    tier: 'PERFORMANCE',
    label: 'Performance (Smooth · 78% Scale)',
    shortLabel: 'Performance',
    basePreset: 'LOW',
    renderScale: 0.78,
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: false,
    postProcessing: false,
  },
  BALANCED: {
    tier: 'BALANCED',
    label: 'Balanced (90% Scale · 1024 Shadows)',
    shortLabel: 'Balanced',
    basePreset: 'MEDIUM',
    renderScale: 0.9,
    pixelRatioCap: 1.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    postProcessing: false,
  },
  HIGH: {
    tier: 'HIGH',
    label: 'High (Intel Arc Target · 2048 Shadows)',
    shortLabel: 'High',
    basePreset: 'HIGH',
    renderScale: 1.0,
    pixelRatioCap: 1.25,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    postProcessing: false,
  },
  ULTRA: {
    tier: 'ULTRA',
    label: 'Ultra (2048 Shadows · Filmic Grade)',
    shortLabel: 'Ultra',
    basePreset: 'ULTRA',
    renderScale: 1.0,
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    postProcessing: true,
  },
};

export function presetToDefaultTier(preset: QualityPreset): GraphicsTier {
  if (preset === 'LOW') return 'PERFORMANCE';
  if (preset === 'MEDIUM') return 'BALANCED';
  if (preset === 'HIGH') return 'HIGH';
  return 'ULTRA';
}

export const QUALITY_PROFILES: Record<QualityPreset, QualityProfile> = {
  LOW: {
    preset: 'LOW',
    label: 'Performance (Integrated GPU)',
    renderScale: 0.75,
    pixelRatioCap: 1.0,
    antialias: false,
    shadowsEnabled: false,
    shadowQuality: 'off',
    shadowMapSize: 512,
    fogScale: 0.72,
    lodBias: 0.6,
    postProcessing: false,
    maxAnisotropy: 1,
  },
  MEDIUM: {
    preset: 'MEDIUM',
    label: 'Balanced (1024 Shadows)',
    renderScale: 0.9,
    pixelRatioCap: 1.0,
    antialias: true,
    shadowsEnabled: true,
    shadowQuality: 'low',
    shadowMapSize: 1024,
    fogScale: 0.95,
    lodBias: 0.95,
    postProcessing: false,
    maxAnisotropy: 4,
  },
  HIGH: {
    preset: 'HIGH',
    label: 'High (Intel Arc Recommended)',
    renderScale: 1.0,
    pixelRatioCap: 1.25,
    antialias: true,
    shadowsEnabled: true,
    shadowQuality: 'medium',
    shadowMapSize: 2048,
    fogScale: 1.25,
    lodBias: 1.3,
    postProcessing: false,
    maxAnisotropy: 8,
  },
  ULTRA: {
    preset: 'ULTRA',
    label: 'Ultra (Maximum Fidelity)',
    renderScale: 1.0,
    pixelRatioCap: 1.5,
    antialias: true,
    shadowsEnabled: true,
    shadowQuality: 'high',
    shadowMapSize: 2048,
    fogScale: 1.5,
    lodBias: 1.55,
    postProcessing: true,
    maxAnisotropy: 8,
  },
};

export class QualityManager {
  private readonly capabilities: HardwareCapabilities;
  private currentPreset: QualityPreset;
  private currentTier: GraphicsTier;
  private manualOverride: boolean;
  private autoAdaptive: boolean;

  constructor(initialPreset?: QualityPreset, autoAdaptive = true, manualOverride = false) {
    this.capabilities = detectHardwareCapabilities();
    this.currentPreset = initialPreset ?? this.capabilities.recommendedPreset;
    this.currentTier = initialPreset
      ? presetToDefaultTier(initialPreset)
      : this.capabilities.recommendedTier;
    this.autoAdaptive = autoAdaptive;
    this.manualOverride = manualOverride;
  }

  public getCapabilities(): HardwareCapabilities {
    return this.capabilities;
  }

  public getPreset(): QualityPreset {
    return this.currentPreset;
  }

  public getTier(): GraphicsTier {
    return this.currentTier;
  }

  public getProfile(): QualityProfile {
    const base = QUALITY_PROFILES[this.currentPreset];
    const tierSpec = GRAPHICS_TIER_SPECS[this.currentTier];
    if (tierSpec.basePreset !== this.currentPreset) {
      return base;
    }
    return {
      ...base,
      renderScale: tierSpec.renderScale,
      pixelRatioCap: tierSpec.pixelRatioCap,
      shadowsEnabled: tierSpec.shadowsEnabled,
      shadowMapSize: tierSpec.shadowMapSize,
      postProcessing: tierSpec.postProcessing,
    };
  }

  public isAutoAdaptive(): boolean {
    return this.autoAdaptive;
  }

  public isManualOverride(): boolean {
    return this.manualOverride;
  }

  public setAutoAdaptive(enabled: boolean): void {
    this.autoAdaptive = enabled;
    if (enabled) {
      this.manualOverride = false;
      this.currentPreset = this.capabilities.recommendedPreset;
      this.currentTier = this.capabilities.recommendedTier;
    }
  }

  public setPreset(preset: QualityPreset, manual = true): QualityProfile {
    this.currentPreset = preset;
    this.currentTier = presetToDefaultTier(preset);
    if (manual) {
      this.manualOverride = true;
    }
    return this.getProfile();
  }

  public setTier(tier: GraphicsTier, manual = true): QualityProfile {
    const spec = GRAPHICS_TIER_SPECS[tier];
    this.currentTier = tier;
    this.currentPreset = spec.basePreset;
    if (manual) {
      this.manualOverride = true;
    }
    return this.getProfile();
  }

  public stepDown(): QualityPreset | null {
    const idx = QUALITY_PRESET_ORDER.indexOf(this.currentPreset);
    if (idx <= 0) return null;
    const next = QUALITY_PRESET_ORDER[idx - 1];
    if (!next) return null;
    this.currentPreset = next;
    this.currentTier = presetToDefaultTier(next);
    return next;
  }

  public stepUp(): QualityPreset | null {
    const idx = QUALITY_PRESET_ORDER.indexOf(this.currentPreset);
    if (idx < 0 || idx >= QUALITY_PRESET_ORDER.length - 1) return null;
    const next = QUALITY_PRESET_ORDER[idx + 1];
    if (!next) return null;
    this.currentPreset = next;
    this.currentTier = presetToDefaultTier(next);
    return next;
  }
}
