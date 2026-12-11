import { Howler } from 'howler';
import { clamp, damp } from '@utils/math';
import type { AudioSettings } from '@/types/engine';
import { AUDIO_LIMITS, DEFAULT_AUDIO_SETTINGS } from './AudioConfig';
import type { AudioCategory, CrazyGamesAudioBridge } from './AudioTypes';

/**
 * Centralized gain-staging mixer with anti-clipping compressor integration on Howler's
 * shared AudioContext, smooth cockpit interior acoustic filtering, and CrazyGames ad-mute hooks.
 */
export class AudioMixer implements CrazyGamesAudioBridge {
  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private unlocked = false;
  private externalMuted = false;
  private gameplayPaused = false;
  private lowpassHz: number = AUDIO_LIMITS.exteriorLowpassHz;
  private interiorFilterActive = false;

  private lowpassNode: BiquadFilterNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private graphAttached = false;

  public applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.syncMasterOutput();
  }

  public getSettings(): AudioSettings {
    return this.settings;
  }

  public unlock(): void {
    this.unlocked = true;
    try {
      const ctx = Howler.ctx;
      if (ctx) {
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        this.ensureMasterGraph(ctx);
      }
    } catch {
      // Headless or policy-restricted environment
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isGameplayAudioPaused(): boolean {
    return this.gameplayPaused;
  }

  public isExternallyMuted(): boolean {
    return this.externalMuted;
  }

  public updateCockpitAcousticFilter(dt: number, isCockpitCamera: boolean): void {
    const interiorEnabled = isCockpitCamera && this.settings.interiorEffects;
    this.interiorFilterActive = interiorEnabled;
    const targetHz = interiorEnabled
      ? AUDIO_LIMITS.cockpitLowpassHz
      : AUDIO_LIMITS.exteriorLowpassHz;
    this.lowpassHz = damp(this.lowpassHz, targetHz, 7.5, Math.min(dt, 0.1));

    if (this.lowpassNode && Howler.ctx) {
      try {
        this.lowpassNode.frequency.setTargetAtTime(this.lowpassHz, Howler.ctx.currentTime, 0.045);
      } catch {
        // Ignore invalid AudioParam state transitions
      }
    }
  }

  public getInteriorFilterInfo(): { active: boolean; lowpassHz: number } {
    return {
      active: this.interiorFilterActive,
      lowpassHz: Math.round(this.lowpassHz),
    };
  }

  /**
   * Computes category-scaled gain while attenuating exterior wind/environment gently inside cockpit.
   */
  public getEffectiveVolume(
    category: AudioCategory,
    baseVolume: number,
    options?: { applyGameplayPause?: boolean; isExteriorSource?: boolean },
  ): number {
    if (this.settings.muted || this.externalMuted) return 0;
    const pauseGate = options?.applyGameplayPause ?? (category !== 'music' && category !== 'ui');
    if (pauseGate && this.gameplayPaused) return 0;

    let categoryVol = this.settings[category];
    if (this.interiorFilterActive && options?.isExteriorSource) {
      categoryVol *= 0.48;
    }
    return clamp(baseVolume * categoryVol, 0, 1);
  }

  // CrazyGames SDK compatible lifecycle hooks
  public muteAll(): void {
    this.externalMuted = true;
    this.syncMasterOutput();
  }

  public unmuteAll(): void {
    this.externalMuted = false;
    this.syncMasterOutput();
  }

  public pauseGameplayAudio(): void {
    this.gameplayPaused = true;
  }

  public resumeGameplayAudio(): void {
    this.gameplayPaused = false;
    this.unlock();
  }

  public setMasterVolume(value: number): void {
    this.settings = { ...this.settings, master: clamp(value, 0, 1) };
    this.syncMasterOutput();
  }

  public dispose(): void {
    if (this.graphAttached && Howler.masterGain && Howler.ctx) {
      try {
        Howler.masterGain.disconnect();
        Howler.masterGain.connect(Howler.ctx.destination);
      } catch {
        // safe teardown
      }
    }
    this.lowpassNode?.disconnect();
    this.compressorNode?.disconnect();
    this.lowpassNode = null;
    this.compressorNode = null;
    this.graphAttached = false;
  }

  private syncMasterOutput(): void {
    try {
      const effectiveMuted = this.settings.muted || this.externalMuted;
      Howler.mute(effectiveMuted);
      Howler.volume(clamp(this.settings.master, 0, 1));
    } catch {
      // safe no-op in mocked environments
    }
  }

  private ensureMasterGraph(ctx: AudioContext): void {
    if (this.graphAttached || !Howler.masterGain) return;
    try {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(this.lowpassHz, ctx.currentTime);
      lowpass.Q.setValueAtTime(0.65, ctx.currentTime);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(4.5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.006, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      Howler.masterGain.disconnect();
      Howler.masterGain.connect(lowpass);
      lowpass.connect(compressor);
      compressor.connect(ctx.destination);

      this.lowpassNode = lowpass;
      this.compressorNode = compressor;
      this.graphAttached = true;
    } catch {
      this.graphAttached = false;
    }
  }
}
