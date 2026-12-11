import { Howl, Howler } from 'howler';
import * as THREE from 'three';
import { clamp } from '@utils/math';
import { AUDIO_LIMITS } from './AudioConfig';
import type { AudioMixer } from './AudioMixer';
import type { ITrafficAudioEmitter, TrafficAudioVehicleKind } from './AudioTypes';

interface PooledTrafficSlot {
  active: boolean;
  id: string;
  kind: TrafficAudioVehicleKind;
  howl: Howl;
  soundId: number | null;
  hornHowl: Howl;
  lastHornMs: number;
}

/**
 * Pure distance-based spatial attenuation helper for lightweight positional audio
 * across roadside environmental cues and Phase 11 AI traffic emitters.
 */
export function computeSpatialAttenuation(distanceM: number, maxDistanceM = 110): number {
  if (distanceM <= 4) return 1;
  if (distanceM >= maxDistanceM) return 0;
  const norm = clamp((distanceM - 4) / (maxDistanceM - 4), 0, 1);
  return (1 - norm) * (1 - norm);
}

/**
 * Lightweight positional audio coordinator syncing the Howler 3D listener to the
 * active camera and maintaining a bounded pool of reusable AI traffic emitters (for Phase 11).
 */
export class SpatialAudio {
  private readonly mixer: AudioMixer;
  private readonly listenerPos = new THREE.Vector3();
  private readonly slots: PooledTrafficSlot[] = [];

  constructor(mixer: AudioMixer) {
    this.mixer = mixer;
  }

  public updateListener(
    cameraPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    cameraUp: THREE.Vector3,
  ): void {
    this.listenerPos.copy(cameraPos);
    if (!this.mixer.getSettings().spatialAudio) return;
    try {
      Howler.pos(cameraPos.x, cameraPos.y, cameraPos.z);
      Howler.orientation(
        cameraForward.x,
        cameraForward.y,
        cameraForward.z,
        cameraUp.x,
        cameraUp.y,
        cameraUp.z,
      );
    } catch {
      // safe no-op in test/mock environments
    }
  }

  /**
   * Acquires a distance-culled pooled traffic emitter ready for Phase 11 AI vehicles.
   */
  public acquireTrafficEmitter(
    id: string,
    kind: TrafficAudioVehicleKind,
  ): ITrafficAudioEmitter | null {
    if (!this.mixer.isUnlocked()) return null;

    let slot = this.slots.find((s) => !s.active && s.kind === kind);
    if (!slot) {
      if (this.slots.filter((s) => s.active).length >= AUDIO_LIMITS.maxConcurrentTrafficSources) {
        return null;
      }
      const engineSrc =
        kind === 'truck' || kind === 'bus'
          ? ['/assets/audio/engine/diesel_low.mp3']
          : ['/assets/audio/engine/diesel_med.mp3'];
      const hornSrc =
        kind === 'truck' || kind === 'bus'
          ? ['/assets/audio/horn/indian_air_horn.mp3']
          : ['/assets/audio/horn/city_horn.mp3'];

      slot = {
        active: true,
        id,
        kind,
        howl: new Howl({ src: engineSrc, loop: true, volume: 0, preload: true }),
        soundId: null,
        hornHowl: new Howl({ src: hornSrc, loop: false, volume: 0, preload: true }),
        lastHornMs: -Infinity,
      };
      this.slots.push(slot);
    } else {
      slot.active = true;
      slot.id = id;
    }

    const activeSlot = slot;
    const mixer = this.mixer;
    const listenerPos = this.listenerPos;

    return {
      id,
      kind,
      updateTransform: (position: THREE.Vector3, speedKmh: number, _braking: boolean) => {
        if (!activeSlot.active || mixer.isGameplayAudioPaused()) {
          if (activeSlot.soundId !== null) {
            try {
              activeSlot.howl.stop(activeSlot.soundId);
            } catch {
              // safe no-op
            }
            activeSlot.soundId = null;
          }
          return;
        }
        const dist = position.distanceTo(listenerPos);
        const atten = computeSpatialAttenuation(dist, 95);
        const speedScalar = 0.35 + clamp(speedKmh / 65, 0, 0.65);
        const vol = mixer.getEffectiveVolume('traffic', atten * speedScalar * 0.42, {
          isExteriorSource: true,
        });
        if (vol <= 0.004 || activeSlot.howl.state() !== 'loaded') {
          if (activeSlot.soundId !== null) {
            try {
              activeSlot.howl.stop(activeSlot.soundId);
            } catch {
              // safe no-op
            }
            activeSlot.soundId = null;
          }
          return;
        }
        try {
          if (activeSlot.soundId === null || !activeSlot.howl.playing(activeSlot.soundId)) {
            activeSlot.soundId = activeSlot.howl.play();
          }
          activeSlot.howl.volume(vol, activeSlot.soundId);
          activeSlot.howl.rate(clamp(0.75 + speedKmh / 75, 0.72, 1.32), activeSlot.soundId);
          if (mixer.getSettings().spatialAudio) {
            activeSlot.howl.pos(position.x, position.y, position.z, activeSlot.soundId);
          }
        } catch {
          // safe no-op
        }
      },
      triggerHorn: (_durationMs?: number) => {
        if (!activeSlot.active || mixer.isGameplayAudioPaused()) return;
        const now = performance.now();
        if (now - activeSlot.lastHornMs < 2400) return;
        if (activeSlot.hornHowl.state() !== 'loaded') return;
        const vol = mixer.getEffectiveVolume('traffic', 0.38, { isExteriorSource: true });
        if (vol <= 0.004) return;
        activeSlot.lastHornMs = now;
        try {
          activeSlot.hornHowl.volume(vol);
          activeSlot.hornHowl.play();
        } catch {
          // safe no-op
        }
      },
      release: () => {
        activeSlot.active = false;
        if (activeSlot.soundId !== null) {
          try {
            activeSlot.howl.stop(activeSlot.soundId);
          } catch {
            // safe cleanup
          }
          activeSlot.soundId = null;
        }
      },
    };
  }

  public getActiveTrafficVoiceCount(): number {
    let n = 0;
    for (const s of this.slots) {
      if (s.active && s.soundId !== null) n++;
    }
    return n;
  }

  public dispose(): void {
    for (const s of this.slots) {
      try {
        s.howl.unload();
        s.hornHowl.unload();
      } catch {
        // safe cleanup
      }
    }
    this.slots.length = 0;
  }
}
