import type { AudioManager } from '@audio/AudioManager';
import type { ITrafficAudioEmitter, TrafficAudioVehicleKind } from '@audio/AudioTypes';
import type * as THREE from 'three';

/**
 * Integrates AI vehicles with Phase 10 SpatialAudio pooled traffic emitters cleanly,
 * activating positional engine/horn playback solely on the closest active vehicles.
 */
export class TrafficAudio {
  private readonly audioManager: AudioManager | null;

  constructor(audioManager: AudioManager | null) {
    this.audioManager = audioManager;
  }

  public acquire(id: string, kind: TrafficAudioVehicleKind): ITrafficAudioEmitter | null {
    return this.audioManager?.acquireTrafficEmitter(id, kind) ?? null;
  }

  public updateEmitter(
    emitter: ITrafficAudioEmitter | null,
    position: THREE.Vector3,
    speedKmh: number,
    braking: boolean,
  ): void {
    emitter?.updateTransform(position, speedKmh, braking);
  }

  public triggerPoliteHorn(emitter: ITrafficAudioEmitter | null): void {
    emitter?.triggerHorn(260);
  }

  public release(emitter: ITrafficAudioEmitter | null): void {
    emitter?.release();
  }
}
