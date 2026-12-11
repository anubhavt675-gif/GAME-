import { clamp } from '@utils/math';
import type { CollisionEventPayload } from '@/types/physics';
import { AUDIO_COOLDOWNS_MS } from './AudioConfig';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { AudioMixer } from './AudioMixer';
import type { AudioPool } from './AudioPool';

/**
 * Triggers cooldown-protected non-graphic collision sounds (light bump, heavy thud,
 * metal/barrier scrape) from Rapier collision callbacks.
 */
export class CollisionAudio {
  private readonly loader: AudioAssetLoader;
  private readonly mixer: AudioMixer;
  private readonly pool: AudioPool;

  constructor(loader: AudioAssetLoader, mixer: AudioMixer, pool: AudioPool) {
    this.loader = loader;
    this.mixer = mixer;
    this.pool = pool;
  }

  public handleCollision(
    event: CollisionEventPayload,
    speedKmh: number,
    isCockpitCamera: boolean,
  ): void {
    if (!event.started || this.mixer.isGameplayAudioPaused() || !this.mixer.isUnlocked()) return;

    const tagPair = `${event.tagA}:${event.tagB}`.toLowerCase();
    // Ignore benign ground/road tyre resting contact reports
    if (tagPair.includes('terrain-chunk') && speedKmh < 6) return;
    if (tagPair.includes('road-') && speedKmh < 12) return;

    const involvesTruck = tagPair.includes('truck');
    if (!involvesTruck && !tagPair.includes('traffic')) return;

    if (tagPair.includes('barrier') || tagPair.includes('guardrail')) {
      const scrapeVol = this.mixer.getEffectiveVolume(
        'effects',
        clamp(0.28 + speedKmh / 65, 0.25, 0.85) * (isCockpitCamera ? 0.72 : 0.96),
      );
      this.pool.playPooled('barrier_scrape', this.loader.getHowls('barrier_scrape'), scrapeVol, {
        cooldownMs: AUDIO_COOLDOWNS_MS.barrierScrape,
      });
      return;
    }

    if (speedKmh < 2.2) return;
    const isHeavy = speedKmh >= 24;
    const key = isHeavy ? 'impact_heavy' : 'impact_light';
    const cooldownMs = isHeavy
      ? AUDIO_COOLDOWNS_MS.collisionHeavy
      : AUDIO_COOLDOWNS_MS.collisionLight;
    const intensity = clamp(speedKmh / 48, 0.24, 1);
    const vol = this.mixer.getEffectiveVolume(
      'effects',
      intensity * (isCockpitCamera ? 0.78 : 0.95),
    );
    this.pool.playPooled(key, this.loader.getHowls(key), vol, {
      rate: clamp(0.88 + (1 - intensity) * 0.22, 0.84, 1.12),
      cooldownMs,
    });
  }
}
