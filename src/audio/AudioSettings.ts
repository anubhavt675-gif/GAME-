import { clamp } from '@utils/math';
import type { AudioSettings } from '@/types/engine';
import { DEFAULT_AUDIO_SETTINGS } from './AudioConfig';

/**
 * Normalizes persisted local audio settings so legacy saves missing Phase 10 fields
 * upgrade seamlessly without NaN or undefined category gains.
 */
export function normalizeAudioSettings(
  raw: Partial<AudioSettings> | undefined | null,
): AudioSettings {
  const baseAmbient = clamp(raw?.ambient ?? DEFAULT_AUDIO_SETTINGS.ambient, 0, 1);
  return {
    master: clamp(raw?.master ?? DEFAULT_AUDIO_SETTINGS.master, 0, 1),
    engine: clamp(raw?.engine ?? DEFAULT_AUDIO_SETTINGS.engine, 0, 1),
    effects: clamp(raw?.effects ?? DEFAULT_AUDIO_SETTINGS.effects, 0, 1),
    environment: clamp(raw?.environment ?? baseAmbient, 0, 1),
    weather: clamp(raw?.weather ?? baseAmbient, 0, 1),
    traffic: clamp(raw?.traffic ?? DEFAULT_AUDIO_SETTINGS.traffic, 0, 1),
    music: clamp(raw?.music ?? DEFAULT_AUDIO_SETTINGS.music, 0, 1),
    ui: clamp(raw?.ui ?? DEFAULT_AUDIO_SETTINGS.ui, 0, 1),
    ambient: baseAmbient,
    muted: Boolean(raw?.muted ?? DEFAULT_AUDIO_SETTINGS.muted),
    interiorEffects: Boolean(raw?.interiorEffects ?? DEFAULT_AUDIO_SETTINGS.interiorEffects),
    spatialAudio: Boolean(raw?.spatialAudio ?? DEFAULT_AUDIO_SETTINGS.spatialAudio),
    hornStyle: raw?.hornStyle === 'city' ? 'city' : 'air',
  };
}
