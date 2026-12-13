import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import type { WeatherAudioEvents } from '@world/weather/WeatherTypes';
import type { CameraMode, EngineError, LoadingProgress } from '@/types/engine';
import type { QualityPreset, QualityProfile } from '@/types/graphics';
import type { CollisionEventPayload } from '@/types/physics';

export interface EngineEventMap {
  'engine:ready': undefined;
  'engine:error': EngineError;
  'engine:paused': { reason: 'user' | 'visibility' | 'context_lost' };
  'engine:resumed': undefined;
  'quality:changed': { preset: QualityPreset; profile: QualityProfile; manual: boolean };
  'camera:changed': { mode: CameraMode };
  'inspector:changed': { enabled: boolean };
  'physics:collision': CollisionEventPayload;
  'input:action': {
    action:
      | 'cameraSwitch'
      | 'cameraReset'
      | 'cameraPreset1'
      | 'cameraPreset2'
      | 'cameraPreset3'
      | 'cameraPreset4'
      | 'cameraPreset5'
      | 'cameraPreset6'
      | 'pause'
      | 'resetVehicle'
      | 'toggleDebug'
      | 'toggleInspector'
      | 'toggleIgnition'
      | 'gearUp'
      | 'gearDown'
      | 'horn'
      | 'toggleWipers'
      | 'toggleHeadlights'
      | 'indicatorLeft'
      | 'indicatorRight'
      | 'toggleHazards'
      | 'interact'
      | 'togglePerfPanel';
  };
  'renderer:contextlost': undefined;
  'renderer:contextrestored': undefined;
  'vehicle:reset': undefined;
  'vehicle:horn': undefined;
  'vehicle:wipers': { mode: WiperSpeedMode };
  'weather:audio': WeatherAudioEvents;
  'weather:thunder': { intensity: number };
  'loading:progress': LoadingProgress;
  'story:dialogue': { id: string; speaker: string; role: string; text: string; durationS: number };
  'mission:notification': { title: string; body: string; tone?: 'info' | 'success' | 'warning' };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<keyof EngineEventMap, Set<Listener<never>>>();

  public on<K extends keyof EngineEventMap>(
    event: K,
    listener: Listener<EngineEventMap[K]>,
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => this.off(event, listener);
  }

  public once<K extends keyof EngineEventMap>(
    event: K,
    listener: Listener<EngineEventMap[K]>,
  ): () => void {
    const wrapper: Listener<EngineEventMap[K]> = (payload) => {
      this.off(event, wrapper);
      listener(payload);
    };
    return this.on(event, wrapper);
  }

  public off<K extends keyof EngineEventMap>(
    event: K,
    listener: Listener<EngineEventMap[K]>,
  ): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(listener as Listener<never>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends keyof EngineEventMap>(
    event: K,
    ...args: EngineEventMap[K] extends undefined ? [] : [payload: EngineEventMap[K]]
  ): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;

    const payload = args[0] as EngineEventMap[K];
    const snapshot = Array.from(set);
    for (const listener of snapshot) {
      try {
        (listener as Listener<EngineEventMap[K]>)(payload);
      } catch (err) {
        console.error(`[EventBus] Listener error on "${String(event)}":`, err);
      }
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
