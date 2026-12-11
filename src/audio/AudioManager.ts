import { Howl, Howler } from 'howler';
import type { AudioSettings } from '@/types/engine';

export type AudioChannel = 'engine' | 'ambient' | 'ui';

interface RegisteredSound {
  channel: AudioChannel;
  howl: Howl;
  baseVolume: number;
}

export class AudioManager {
  private readonly sounds = new Map<string, RegisteredSound>();
  private settings: AudioSettings = {
    master: 0.8,
    engine: 0.8,
    ambient: 0.65,
    ui: 0.75,
    muted: false,
  };
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const ctx = Howler.ctx;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // Browser audio autoplay policy may defer unlock until user gesture
    }
  }

  public applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    Howler.mute(next.muted);
    Howler.volume(next.master);

    for (const entry of this.sounds.values()) {
      entry.howl.volume(this.computeChannelVolume(entry.channel, entry.baseVolume));
    }
  }

  public registerSound(
    id: string,
    src: string[],
    channel: AudioChannel,
    options?: { loop?: boolean; volume?: number },
  ): void {
    if (this.sounds.has(id)) return;
    const baseVolume = options?.volume ?? 1.0;
    const howl = new Howl({
      src,
      loop: options?.loop ?? false,
      volume: this.computeChannelVolume(channel, baseVolume),
      preload: false,
    });
    this.sounds.set(id, { channel, howl, baseVolume });
  }

  public play(id: string): number | null {
    const entry = this.sounds.get(id);
    if (!entry) return null;
    this.unlock();
    return entry.howl.play();
  }

  public stop(id: string): void {
    this.sounds.get(id)?.howl.stop();
  }

  public pauseAll(): void {
    for (const entry of this.sounds.values()) {
      if (entry.howl.playing()) {
        entry.howl.pause();
      }
    }
  }

  /**
   * Plays a synthesized dual-tone truck air-horn burst using Howler's AudioContext
   * when available so horn triggers produce crisp audible feedback with zero missing asset 404s.
   */
  public playHorn(): void {
    if (this.settings.muted || this.settings.master <= 0.01) return;
    this.unlock();
    try {
      const ctx = Howler.ctx;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1250, now);

      const level = Math.max(0.02, Math.min(0.28, this.settings.master * this.settings.ui * 0.24));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(level, now + 0.02);
      gain.gain.setValueAtTime(level * 0.9, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(349.2, now);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(440.0, now);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.37);
      osc2.stop(now + 0.37);
    } catch {
      // Safe no-op if AudioContext is unavailable in headless/test environment
    }
  }

  public dispose(): void {
    for (const entry of this.sounds.values()) {
      entry.howl.unload();
    }
    this.sounds.clear();
  }

  private computeChannelVolume(channel: AudioChannel, baseVolume: number): number {
    return baseVolume * this.settings[channel];
  }
}
