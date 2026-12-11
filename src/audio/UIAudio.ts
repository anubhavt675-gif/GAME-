import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

export type UiSoundType = 'click' | 'confirm' | 'toggle' | 'error';

/**
 * Unobtrusive UI interaction audio bound to the mixer `ui` volume category.
 */
export class UIAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public play(type: UiSoundType): void {
    this.mixer.unlock();
    this.loader.preloadGroup('menu');
    const id = `ui_${type}`;
    const vol = this.mixer.getEffectiveVolume('ui', 0.48, { applyGameplayPause: false });
    this.pool.playPooled(id, this.loader.getHowls(id), vol, { cooldownMs: 55 });
  }
}
