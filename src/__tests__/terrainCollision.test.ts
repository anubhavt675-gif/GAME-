import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { TemporaryBoxVehiclePhysics } from '@physics/VehiclePhysics';
import { TEMP_TEST_TRUCK_CONFIG } from '@vehicles/VehicleConfig';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { TerrainCollision } from '@world/terrain/TerrainCollision';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';

describe('Phase 02 Rapier Terrain Collision Integration', () => {
  it('aligns Rapier heightfield colliders accurately with HeightmapGenerator across asymmetric mountain slopes', async () => {
    const physics = new PhysicsWorld();
    await physics.init();
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const collision = new TerrainCollision(physics, heightmap, DEFAULT_TERRAIN_CONFIG.chunkSize);

    // Chunk (2, -3) sits on asymmetric mountain terrain away from flat Base Camp
    const cx = 2;
    const cz = -3;
    const collSegs = 64;
    const data = heightmap.buildChunkMeshData(cx, cz, 0, 64, 12, collSegs);
    collision.ensureChunkCollider(
      `${cx},${cz}`,
      cx,
      cz,
      data.collisionSegments,
      data.collisionHeights,
    );
    expect(collision.getActiveColliderCount()).toBe(1);

    const rawWorld = physics.getRawWorld();
    rawWorld.step();

    // Cast vertical downward rays at exact grid vertices AND mid-cell non-symmetric points
    // Chunk (2, -3) spans X in [384,640], Z in [-896,-640]; with 64 segs, vertex step = 4m
    const exactVertexOffsets: ReadonlyArray<readonly [number, number]> = [
      [-92, -72],
      [80, -60],
      [-56, 84],
      [96, 68],
      [12, -28],
      [-32, 16],
    ];

    const originX = cx * DEFAULT_TERRAIN_CONFIG.chunkSize;
    const originZ = cz * DEFAULT_TERRAIN_CONFIG.chunkSize;

    for (const [dx, dz] of exactVertexOffsets) {
      const wx = originX + dx;
      const wz = originZ + dz;
      const expectedY = heightmap.sampleHeight(wx, wz);

      const ray = new RAPIER.Ray({ x: wx, y: 950, z: wz }, { x: 0, y: -1, z: 0 });
      const hit = rawWorld.castRay(ray, 1200, true);
      expect(hit).not.toBeNull();
      const hitY = 950 - hit!.timeOfImpact;
      expect(Math.abs(hitY - expectedY)).toBeLessThan(0.05);
    }

    // Also verify mid-cell terrain triangle interpolation stays tight (< 1.5m)
    const midCellOffsets: ReadonlyArray<readonly [number, number]> = [
      [-90, -70],
      [78, -62],
      [-54, 82],
    ];
    for (const [dx, dz] of midCellOffsets) {
      const wx = originX + dx;
      const wz = originZ + dz;
      const expectedY = heightmap.sampleHeight(wx, wz);
      const ray = new RAPIER.Ray({ x: wx, y: 950, z: wz }, { x: 0, y: -1, z: 0 });
      const hit = rawWorld.castRay(ray, 1200, true);
      expect(hit).not.toBeNull();
      const hitY = 950 - hit!.timeOfImpact;
      expect(Math.abs(hitY - expectedY)).toBeLessThan(1.5);
    }

    collision.dispose();
    expect(collision.getActiveColliderCount()).toBe(0);
    physics.dispose();
  });

  it('spawns and drives the temporary box vehicle smoothly on Base Camp heightfield terrain without falling through', async () => {
    const physics = new PhysicsWorld();
    await physics.init();
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const collision = new TerrainCollision(physics, heightmap, DEFAULT_TERRAIN_CONFIG.chunkSize);

    // Create 3x3 Base Camp heightfield colliders
    for (let cz = -1; cz <= 1; cz++) {
      for (let cx = -1; cx <= 1; cx++) {
        collision.ensureChunkCollider(`${cx},${cz}`, cx, cz, 24);
      }
    }
    expect(collision.getActiveColliderCount()).toBe(9);

    const spawnPos = collision.validateSpawnPoint(0, 6, 1.45);
    const vehicleMesh = new THREE.Group();
    const vehicle = new TemporaryBoxVehiclePhysics(
      physics,
      { ...TEMP_TEST_TRUCK_CONFIG, spawnPosition: spawnPos },
      vehicleMesh,
    );

    // Let vehicle settle for 30 steps, then accelerate forward across Base Camp
    for (let i = 0; i < 30; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
      });
      physics.step(true);
    }

    const posSettled = new THREE.Vector3();
    vehicle.getPosition(posSettled);
    const terrainYAtSettled = heightmap.sampleHeight(posSettled.x, posSettled.z);
    expect(posSettled.y).toBeGreaterThan(terrainYAtSettled);
    expect(posSettled.y - terrainYAtSettled).toBeLessThan(2.5);

    for (let i = 0; i < 60; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 1,
        brake: 0,
        steer: 0,
        handbrake: false,
      });
      physics.step(true);
    }

    const posDriven = new THREE.Vector3();
    vehicle.getPosition(posDriven);
    const terrainYAtDriven = heightmap.sampleHeight(posDriven.x, posDriven.z);
    expect(vehicle.getSpeedMs()).toBeGreaterThan(3.0);
    expect(posDriven.z).toBeLessThan(posSettled.z);
    expect(posDriven.y).toBeGreaterThan(terrainYAtDriven);

    // Prune colliders outside radius 0 -> only center chunk (0,0) remains
    collision.pruneOutsideRadius(0, 0, 0);
    expect(collision.getActiveColliderCount()).toBe(1);

    vehicle.dispose();
    collision.dispose();
    physics.dispose();
  });
});
