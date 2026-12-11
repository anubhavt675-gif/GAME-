import { Howl } from 'howler';
import { PHASE10_AUDIO_MANIFEST } from './AudioConfig';
import type { AudioAssetEntry, AudioAssetGroup, LoadedHowlRecord } from './AudioTypes';

/**
 * Lazy-loads and caches Howler sound instances by lifecycle group ('menu', 'vehicle',
 * 'environment', 'weather') so the initial menu appears instantly and failed assets
 * never block gameplay.
 */
export class AudioAssetLoader {
  private readonly records = new Map<string, LoadedHowlRecord>();
  private readonly loadedGroups = new Set<AudioAssetGroup>();

  public registerManifest(entries: readonly AudioAssetEntry[] = PHASE10_AUDIO_MANIFEST): void {
    for (const entry of entries) {
      if (!this.records.has(entry.id)) {
        this.records.set(entry.id, {
          entry,
          howls: [],
          loaded: false,
          failed: false,
        });
      }
    }
  }

  public preloadGroup(group: AudioAssetGroup): void {
    if (this.loadedGroups.has(group)) return;
    this.loadedGroups.add(group);
    if (this.records.size === 0) {
      this.registerManifest();
    }

    for (const record of this.records.values()) {
      if (record.entry.group === group) {
        this.ensureInstantiated(record);
      }
    }
  }

  public getHowls(id: string): Howl[] {
    if (this.records.size === 0) {
      this.registerManifest();
    }
    const record = this.records.get(id);
    if (!record) return [];
    this.ensureInstantiated(record);
    return record.howls;
  }

  public getPrimaryHowl(id: string): Howl | null {
    return this.getHowls(id)[0] ?? null;
  }

  public getStats(): { registered: number; loaded: number; failed: number } {
    let loaded = 0;
    let failed = 0;
    for (const r of this.records.values()) {
      if (r.loaded) loaded++;
      if (r.failed) failed++;
    }
    return { registered: this.records.size, loaded, failed };
  }

  public dispose(): void {
    for (const record of this.records.values()) {
      for (const h of record.howls) {
        try {
          h.unload();
        } catch {
          // safe cleanup
        }
      }
      record.howls.length = 0;
      record.loaded = false;
    }
    this.loadedGroups.clear();
    this.records.clear();
  }

  private ensureInstantiated(record: LoadedHowlRecord): void {
    if (record.howls.length > 0 || record.failed) return;
    const count = Math.max(1, record.entry.poolSize ?? 1);
    try {
      for (let i = 0; i < count; i++) {
        const howl = new Howl({
          src: record.entry.src,
          loop: record.entry.loop,
          volume: 0,
          preload: true,
          onload: () => {
            record.loaded = true;
          },
          onloaderror: () => {
            record.failed = true;
          },
        });
        record.howls.push(howl);
      }
    } catch {
      record.failed = true;
    }
  }
}
