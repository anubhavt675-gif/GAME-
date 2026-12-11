import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@core/EventBus';
import { TimeManager } from '@core/TimeManager';
import { InputManager } from '@controls/InputManager';
import { LODManager } from '@optimization/LODManager';
import { ObjectPool } from '@optimization/ObjectPool';
import { PerformanceManager } from '@optimization/PerformanceManager';
import { QualityManager } from '@optimization/QualityManager';
import { packCollisionGroups } from '@physics/CollisionManager';
import { useGameStore } from '@stores/useGameStore';
import { CollisionGroup } from '@/types/physics';

describe('Core Engine Subsystems', () => {
  it('EventBus dispatches, unsubscribes, and isolates listener errors', () => {
    const bus = new EventBus();
    const calls: string[] = [];

    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bus.on('camera:changed', ({ mode }) => {
      calls.push(`first:${mode}`);
    });
    bus.on('camera:changed', () => {
      throw new Error('listener boom');
    });
    const unsub = bus.on('camera:changed', ({ mode }) => {
      calls.push(`third:${mode}`);
    });

    bus.emit('camera:changed', { mode: 'hood' });
    expect(calls).toEqual(['first:hood', 'third:hood']);

    unsub();
    bus.emit('camera:changed', { mode: 'orbit' });
    expect(calls).toEqual(['first:hood', 'third:hood', 'first:orbit']);
    warnSpy.mockRestore();
  });

  it('TimeManager enforces fixed 1/60s timestep and clamps huge frame spikes', () => {
    const tm = new TimeManager();
    const first = tm.advance(1000);
    expect(first.substeps).toBe(0);

    // Simulate a 2.5s tab switch spike -> clamped to MAX_FRAME_DELTA (0.1s), capped to 4 substeps
    const spike = tm.advance(3500);
    expect(spike.clampedDelta).toBe(TimeManager.MAX_FRAME_DELTA);
    expect(spike.substeps).toBe(TimeManager.MAX_SUBSTEPS);

    // Normal 16.67ms frame (~60Hz)
    const steady = tm.advance(3516.7);
    expect(steady.clampedDelta).toBeCloseTo(0.0167, 3);
    expect(steady.substeps).toBeGreaterThanOrEqual(1);
  });

  it('ObjectPool reuses instances without unbounded creation', () => {
    let created = 0;
    const pool = new ObjectPool<{ value: number }>({
      factory: () => {
        created++;
        return { value: 0 };
      },
      reset: (item) => {
        item.value = 0;
      },
      initialSize: 2,
      maxSize: 4,
    });

    expect(pool.getStats().availableCount).toBe(2);
    const a = pool.acquire();
    a.value = 42;
    const b = pool.acquire();
    expect(pool.getStats().activeCount).toBe(2);

    pool.release(a);
    expect(a.value).toBe(0);
    const reused = pool.acquire();
    expect(reused).toBe(a);
    expect(created).toBe(2);
    pool.release(b);
    pool.release(reused);
  });

  it('QualityManager steps presets up and down cleanly', () => {
    const qm = new QualityManager('MEDIUM', true, false);
    expect(qm.getPreset()).toBe('MEDIUM');
    expect(qm.stepDown()).toBe('LOW');
    expect(qm.stepDown()).toBeNull();
    expect(qm.stepUp()).toBe('MEDIUM');
    expect(qm.stepUp()).toBe('HIGH');
    expect(qm.stepUp()).toBe('ULTRA');
    expect(qm.stepUp()).toBeNull();
  });

  it('PerformanceManager adapts render scale and presets on sustained low FPS unless manually overridden', () => {
    const qm = new QualityManager('HIGH', true, false);
    const pm = new PerformanceManager(qm);

    // Sustained low FPS (< 28) for 4+ seconds triggers render scale step-down
    let adj = pm.update(2.0, 20);
    expect(adj.renderScaleChanged).toBe(false);
    adj = pm.update(2.2, 20);
    expect(adj.renderScaleChanged).toBe(true);
    expect(adj.newRenderScale).toBeLessThan(1.0);

    // Cooldown prevents immediate second downgrade
    const duringCooldown = pm.update(4.5, 18);
    expect(duringCooldown.renderScaleChanged).toBe(false);

    // Manual override disables adaptive downgrades
    qm.setPreset('HIGH', true);
    pm.syncFromProfile();
    const manualAdj = pm.update(10.0, 15);
    expect(manualAdj.renderScaleChanged).toBe(false);
    expect(manualAdj.presetChanged).toBeNull();
  });

  it('LODManager toggles visibility based on frustum and distance bias', () => {
    const lod = new LODManager();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 500);
    camera.position.set(0, 2, 0);
    camera.lookAt(0, 2, -20);

    const nearGroup = new THREE.Group();
    nearGroup.position.set(0, 2, -15);
    const farGroup = new THREE.Group();
    farGroup.position.set(0, 2, -200);

    lod.registerCullTarget({ object: nearGroup, maxDistance: 50, boundingRadius: 2 });
    lod.registerCullTarget({ object: farGroup, maxDistance: 50, boundingRadius: 2 });

    lod.update(camera, 1.0);
    expect(nearGroup.visible).toBe(true);
    expect(farGroup.visible).toBe(false);
  });

  it('InputManager initializes default bindings and updates safely in headless mode', () => {
    const bus = new EventBus();
    const input = new InputManager(bus);
    const state = input.update(1 / 60, true);
    expect(state.throttle).toBe(0);
    expect(state.brake).toBe(0);
    expect(state.steer).toBe(0);
    expect(state.handbrake).toBe(false);

    input.setTouchControl('throttle', true);
    const afterTouch = input.update(0.1, true);
    expect(afterTouch.throttle).toBeGreaterThan(0);
    input.detach();
  });

  it('packCollisionGroups encodes membership and filter masks into 32-bit Rapier groups', () => {
    const packed = packCollisionGroups(CollisionGroup.VEHICLE, CollisionGroup.GROUND);
    expect((packed >>> 16) & 0xffff).toBe(CollisionGroup.VEHICLE);
    expect(packed & 0xffff).toBe(CollisionGroup.GROUND);
  });

  it('useGameStore manages session lifecycle, presets, bindings, and error state', () => {
    const store = useGameStore.getState();
    store.returnToMenu();
    expect(useGameStore.getState().status).toBe('menu');

    store.startSession();
    expect(useGameStore.getState().status).toBe('loading');

    store.setPlaying();
    expect(useGameStore.getState().status).toBe('playing');

    store.setPaused(true);
    expect(useGameStore.getState().status).toBe('paused');

    store.setQualityPreset('ULTRA', true);
    expect(useGameStore.getState().qualityPreset).toBe('ULTRA');
    expect(useGameStore.getState().manualQualityOverride).toBe(true);

    store.setAutoQuality(true);
    expect(useGameStore.getState().autoQuality).toBe(true);
    expect(useGameStore.getState().manualQualityOverride).toBe(false);

    store.setError({
      code: 'RUNTIME_ERROR',
      title: 'Test Error',
      message: 'Simulated failure',
      recoverable: true,
    });
    expect(useGameStore.getState().status).toBe('error');

    store.returnToMenu();
    expect(useGameStore.getState().status).toBe('menu');
    expect(useGameStore.getState().error).toBeNull();
  });
});
