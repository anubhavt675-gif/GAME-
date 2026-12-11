import type { Howl } from 'howler';
import { AUDIO_LIMITS } from './AudioConfig';

interface PooledSlot {
  howl: Howl;
  soundId: number | null;
  startedAtMs: number;
}

/**
 * Lightweight bounded audio voice pool with cooldown and concurrent playback enforcement
 * so physics collision cascades or rapid input toggles cannot spawn runaway sound stacks.
 */
export class AudioPool {
  private readonly lastTriggerMs = new Map<string, number>();
  private readonly voiceCursors = new Map<string, number>();
  private activeOneShots = 0;

  public canPlay(id: string, cooldownMs: number, nowMs: number = performance.now()): boolean {
    const prev = this.lastTriggerMs.get(id) ?? -Infinity;
    if (nowMs - prev < cooldownMs) return false;
    return this.activeOneShots < AUDIO_LIMITS.maxConcurrentSfxVoices;
  }

  public playPooled(
    id: string,
    howls: readonly Howl[],
    volume: number,
    options?: { rate?: number; cooldownMs?: number; stereo?: number },
  ): number | null {
    if (howls.length === 0 || volume <= 0.002) return null;
    const nowMs = performance.now();
    const cooldown = options?.cooldownMs ?? 0;
    if (!this.canPlay(id, cooldown, nowMs)) return null;

    const idx = (this.voiceCursors.get(id) ?? 0) % howls.length;
    this.voiceCursors.set(id, idx + 1);
    const howl = howls[idx];
    if (!howl) return null;

    if (howl.state() !== 'loaded') {
      return null;
    }

    this.lastTriggerMs.set(id, nowMs);
    const slot: PooledSlot = {
      howl,
      soundId: null,
      startedAtMs: nowMs,
    };

    try {
      howl.volume(volume);
      if (options?.rate !== undefined) {
        howl.rate(options.rate);
      }
      if (options?.stereo !== undefined) {
        howl.stereo(Math.max(-1, Math.min(1, options.stereo)));
      }
      this.activeOneShots++;
      const soundId = howl.play();
      slot.soundId = soundId;
      howl.once(
        'end',
        () => {
          this.activeOneShots = Math.max(0, this.activeOneShots - 1);
        },
        soundId,
      );
      return soundId;
    } catch {
      this.activeOneShots = Math.max(0, this.activeOneShots - 1);
      return null;
    }
  }

  public resetCooldowns(): void {
    this.lastTriggerMs.clear();
    this.activeOneShots = 0;
  }

  public getActiveOneShotCount(): number {
    return this.activeOneShots;
  }
}
