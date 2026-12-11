import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';

/**
 * Plays calm original Himalayan menu music exclusively on the main menu screen,
 * fading cleanly when gameplay begins and resuming smoothly upon returning to the menu.
 */
export class MusicManager {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private active = false;
  private soundId: number | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer) {
    this.loader = loader;
    this.mixer = mixer;
  }

  public startMenuMusic(): void {
    this.active = true;
    this.loader.preloadGroup('menu');
    this.syncSettings();
  }

  public fadeOutForGameplay(durationMs = 900): void {
    this.active = false;
    const howl = this.loader.getPrimaryHowl('music_menu');
    if (!howl || this.soundId === null) return;
    try {
      const curVol = howl.volume(this.soundId) as number;
      howl.fade(typeof curVol === 'number' ? curVol : 0.4, 0, durationMs, this.soundId);
      if (this.fadeTimer) clearTimeout(this.fadeTimer);
      this.fadeTimer = setTimeout(() => {
        if (!this.active) {
          try {
            if (this.soundId !== null) howl.stop(this.soundId);
          } catch {
            // safe cleanup
          }
          this.soundId = null;
        }
      }, durationMs + 40);
    } catch {
      this.soundId = null;
    }
  }

  public syncSettings(): void {
    if (!this.active || !this.mixer.isUnlocked()) return;
    const vol = this.mixer.getEffectiveVolume('music', 0.56, { applyGameplayPause: false });
    const howl = this.loader.getPrimaryHowl('music_menu');
    if (!howl) return;

    if (vol <= 0.002) {
      if (this.soundId !== null) {
        try {
          howl.volume(0, this.soundId);
        } catch {
          // safe no-op
        }
      }
      return;
    }

    if (howl.state() === 'loaded') {
      this.beginLoop(howl, vol);
    } else {
      howl.once('load', () => {
        if (this.active && this.mixer.isUnlocked()) {
          const v = this.mixer.getEffectiveVolume('music', 0.56, { applyGameplayPause: false });
          if (v > 0.002) this.beginLoop(howl, v);
        }
      });
    }
  }

  public dispose(): void {
    this.active = false;
    if (this.fadeTimer) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    const howl = this.loader.getPrimaryHowl('music_menu');
    if (howl && this.soundId !== null) {
      try {
        howl.stop(this.soundId);
      } catch {
        // safe cleanup
      }
    }
    this.soundId = null;
  }

  private beginLoop(
    howl: NonNullable<ReturnType<AudioAssetLoader['getPrimaryHowl']>>,
    vol: number,
  ): void {
    try {
      if (this.fadeTimer) {
        clearTimeout(this.fadeTimer);
        this.fadeTimer = null;
      }
      if (this.soundId === null || !howl.playing(this.soundId)) {
        howl.volume(0);
        this.soundId = howl.play();
        howl.fade(0, vol, 850, this.soundId);
      } else {
        howl.volume(vol, this.soundId);
      }
    } catch {
      // safe no-op
    }
  }
}
