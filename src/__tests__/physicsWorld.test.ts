import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '@core/EventBus';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { TemporaryBoxVehiclePhysics } from '@physics/VehiclePhysics';
import { CollisionGroup, type CollisionEventPayload } from '@/types/physics';
import { TEMP_TEST_TRUCK_CONFIG } from '@vehicles/VehicleConfig';

describe('Rapier PhysicsWorld Integration', () => {
  it('initializes WASM, simulates gravity and collisions, drives/steers/brakes/resets vehicle, and re-initializes cleanly', async () => {
    const bus = new EventBus();
    const collisions: CollisionEventPayload[] = [];
    bus.on('physics:collision', (payload) => {
      collisions.push(payload);
    });

    const physics = new PhysicsWorld(bus);
    await physics.init();
    expect(physics.getStatus()).toBe('ready');

    physics.createStaticBox({
      tag: 'ground',
      position: [0, -0.5, 0],
      halfExtents: [60, 0.5, 60],
      membershipGroup: CollisionGroup.GROUND,
      filterMask: CollisionGroup.ALL,
      enableCollisionEvents: true,
    });

    const crateMesh = new THREE.Group();
    const crate = physics.createDynamicBox({
      tag: 'test-crate',
      position: [5, 2.0, 0],
      halfExtents: [0.5, 0.5, 0.5],
      massKg: 50,
      mesh: crateMesh,
      membershipGroup: CollisionGroup.DYNAMIC_PROP,
      filterMask: CollisionGroup.ALL,
      enableCollisionEvents: true,
    });

    const initialY = crate.body.translation().y;
    for (let i = 0; i < 45; i++) {
      physics.step(true);
    }
    const fallenY = crate.body.translation().y;

    expect(fallenY).toBeLessThan(initialY);
    expect(fallenY).toBeGreaterThanOrEqual(0.45);
    expect(
      collisions.some((c) => c.started && (c.tagA === 'test-crate' || c.tagB === 'test-crate')),
    ).toBe(true);

    // Spawn temporary box vehicle and accelerate forward
    const vehicleMesh = new THREE.Group();
    const vehicle = new TemporaryBoxVehiclePhysics(physics, TEMP_TEST_TRUCK_CONFIG, vehicleMesh);

    const startPos = new THREE.Vector3();
    vehicle.getPosition(startPos);

    for (let i = 0; i < 45; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 1,
        brake: 0,
        steer: 0,
        handbrake: false,
      });
      physics.step(true);
    }

    const drivenPos = new THREE.Vector3();
    vehicle.getPosition(drivenPos);
    const speedAfterThrottle = vehicle.getSpeedMs();
    expect(speedAfterThrottle).toBeGreaterThan(3.0);
    expect(drivenPos.z).toBeLessThan(startPos.z);

    // Apply steering while moving -> heading quaternion changes from identity
    for (let i = 0; i < 20; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 1,
        brake: 0,
        steer: 1,
        handbrake: false,
      });
      physics.step(true);
    }
    const steeredQuat = new THREE.Quaternion();
    vehicle.getQuaternion(steeredQuat);
    expect(Math.abs(steeredQuat.y)).toBeGreaterThan(0.05);

    // Engage handbrake -> speed drops significantly
    const speedBeforeBrake = vehicle.getSpeedMs();
    for (let i = 0; i < 30; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: true,
      });
      physics.step(true);
    }
    expect(vehicle.getSpeedMs()).toBeLessThan(speedBeforeBrake * 0.5);

    // Reset restores spawn coordinates
    vehicle.reset(TEMP_TEST_TRUCK_CONFIG.spawnPosition);
    const resetPos = new THREE.Vector3();
    vehicle.getPosition(resetPos);
    expect(resetPos.x).toBeCloseTo(TEMP_TEST_TRUCK_CONFIG.spawnPosition[0], 3);
    expect(resetPos.y).toBeCloseTo(TEMP_TEST_TRUCK_CONFIG.spawnPosition[1], 3);
    expect(resetPos.z).toBeCloseTo(TEMP_TEST_TRUCK_CONFIG.spawnPosition[2], 3);
    expect(vehicle.getSpeedMs()).toBe(0);

    vehicle.dispose();
    physics.dispose();
    expect(physics.getStatus()).toBe('uninitialized');

    // Verify clean second initialization cycle (Menu -> Start Game -> Menu -> Start Game)
    const physicsSecond = new PhysicsWorld();
    await physicsSecond.init();
    expect(physicsSecond.getStatus()).toBe('ready');
    physicsSecond.dispose();
  });
});
