import { Howler } from 'howler';
import type { HornStyle } from '@/types/engine';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';

/**
 * Supports immediate single-press horn taps and continuous sustained horn holds across
 * selectable Indian dual-trumpet air horn and twin-tone city electric horn styles.
 */
export class HornAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private activeStyle: HornStyle = 'air';
  private activeSoundId: number | null = null;
  private burstUntilMs = 0;
  private isHeld = false;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer) {
    this.loader = loader;
    this.mixer = mixer;
  }

  public setStyle(style: HornStyle): void {
    if (this.activeStyle === style) return;
    this.stop();
    this.activeStyle = style;
  }

  public triggerShortBurst(durationMs = 340): void {
    this.burstUntilMs = Math.max(this.burstUntilMs, performance.now() + durationMs);
    this.mixer.unlock();
    this.syncPlayback(true);
  }

  public update(held: boolean, isCockpitCamera: boolean, paused: boolean): void {
    this.isHeld = held;
    if (paused || this.mixer.isGameplayAudioPaused()) {
      this.stop();
      return;
    }
    const wantPlaying = this.isHeld || performance.now() < this.burstUntilMs;
    this.syncPlayback(wantPlaying, isCockpitCamera);
  }

  public stop(): void {
    this.burstUntilMs = 0;
    this.isHeld = false;
    const howl = this.loader.getPrimaryHowl(this.getSoundKey());
    if (howl && this.activeSoundId !== null) {
      try {
        if (howl.playing(this.activeSoundId)) {
          howl.stop(this.activeSoundId);
        }
      } catch {
        // safe cleanup
      }
    }
    this.activeSoundId = null;
  }

  public dispose(): void {
    this.stop();
  }

  private getSoundKey(): string {
    return this.activeStyle === 'city' ? 'horn_city' : 'horn_air';
  }

  private syncPlayback(wantPlaying: boolean, isCockpitCamera = false): void {
    const vol = this.mixer.getEffectiveVolume('effects', isCockpitCamera ? 0.45 : 0.72);
    if (!wantPlaying || vol <= 0.004 || !this.mixer.isUnlocked()) {
      if (this.activeSoundId !== null) {
        const howl = this.loader.getPrimaryHowl(this.getSoundKey());
        try {
          if (howl && howl.playing(this.activeSoundId)) {
            howl.stop(this.activeSoundId);
          }
        } catch {
          // safe cleanup
        }
        this.activeSoundId = null;
      }
      return;
    }

    const howl = this.loader.getPrimaryHowl(this.getSoundKey());
    if (howl && howl.state() === 'loaded') {
      try {
        if (this.activeSoundId === null || !howl.playing(this.activeSoundId)) {
          this.activeSoundId = howl.play();
        }
        howl.volume(vol, this.activeSoundId);
        return;
      } catch {
        // fallback below
      }
    }

    // Immediate non-looping Web Audio horn fallback when MP3 buffer is still decoding
    if (this.activeSoundId === null) {
      this.playImmediateSynthFallback(vol);
      this.activeSoundId = -1;
    }
  }

  private playImmediateSynthFallback(level: number): void {
    try {
      const ctx = Howler.ctx;
      if (!ctx) return;
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);

      const safeGain = Math.min(0.24, level * 0.28);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(safeGain, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

      const f1 = this.activeStyle === 'city' ? 415.0 : 311.13;
      const f2 = this.activeStyle === 'city' ? 523.25 : 392.0;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(f1, now);
      osc2.frequency.setValueAtTime(f2, now);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.35);
      osc2.stop(now + 0.35);
    } catch {
      // safe no-op
    }
  }
}
