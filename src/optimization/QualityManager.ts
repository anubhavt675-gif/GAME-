import type { HardwareCapabilities, QualityPreset, QualityProfile } from '@/types/graphics';
import { detectHardwareCapabilities } from '@utils/webgl';

export const QUALITY_PRESET_ORDER: readonly QualityPreset[] = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

export const QUALITY_PROFILES: Record<QualityPreset, QualityProfile> = {
  LOW: {
    preset: 'LOW',
    label: 'Low (Integrated GPU / Smooth)',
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
    label: 'Medium (Balanced)',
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
    label: 'High (Enhanced Detail)',
    renderScale: 1.0,
    pixelRatioCap: 1.25,
    antialias: true,
    shadowsEnabled: true,
    shadowQuality: 'medium',
    shadowMapSize: 1024,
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
  private manualOverride: boolean;
  private autoAdaptive: boolean;

  constructor(initialPreset?: QualityPreset, autoAdaptive = true, manualOverride = false) {
    this.capabilities = detectHardwareCapabilities();
    this.currentPreset = initialPreset ?? this.capabilities.recommendedPreset;
    this.autoAdaptive = autoAdaptive;
    this.manualOverride = manualOverride;
  }

  public getCapabilities(): HardwareCapabilities {
    return this.capabilities;
  }

  public getPreset(): QualityPreset {
    return this.currentPreset;
  }

  public getProfile(): QualityProfile {
    return QUALITY_PROFILES[this.currentPreset];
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
    }
  }

  public setPreset(preset: QualityPreset, manual = true): QualityProfile {
    this.currentPreset = preset;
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
    return next;
  }

  public stepUp(): QualityPreset | null {
    const idx = QUALITY_PRESET_ORDER.indexOf(this.currentPreset);
    if (idx < 0 || idx >= QUALITY_PRESET_ORDER.length - 1) return null;
    const next = QUALITY_PRESET_ORDER[idx + 1];
    if (!next) return null;
    this.currentPreset = next;
    return next;
  }
}
