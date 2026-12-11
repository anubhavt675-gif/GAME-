import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { TemporaryBoxVehiclePhysics } from '@physics/VehiclePhysics';
import { TEMP_TEST_TRUCK_CONFIG } from '@vehicles/VehicleConfig';
import { RoadBarrierManager } from '@world/roads/RoadBarrierManager';
import { RoadCollision } from '@world/roads/RoadCollision';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import { RoadMaterial } from '@world/roads/RoadMaterial';
import { RoadMeshBuilder } from '@world/roads/RoadMesh';
import { RoadPath } from '@world/roads/RoadPath';
import { RoadSampler } from '@world/roads/RoadSampler';
import { RoadTerrainIntegration } from '@world/roads/RoadTerrainIntegration';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { TerrainCollision } from '@world/terrain/TerrainCollision';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { TerrainSampler } from '@world/terrain/TerrainSampler';
import { disposeObject3D } from '@utils/disposal';
import { QUALITY_PROFILES } from '@optimization/QualityManager';

describe('Phase 03 Rapier Road Trimesh Collision & Vehicle Traversal', () => {
  it('aligns static Rapier trimesh colliders with visual road surfaces across straight, curved, and hairpin segments', async () => {
    const physics = new PhysicsWorld();
    await physics.init();

    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadSampler = new RoadSampler(roadPath);
    const integration = new RoadTerrainIntegration(roadPath);
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG, integration);
    const terrainSampler = new TerrainSampler(heightmap);
    const terrainCollision = new TerrainCollision(
      physics,
      heightmap,
      DEFAULT_TERRAIN_CONFIG.chunkSize,
    );

    const materials = await RoadMaterial.create(
      QUALITY_PROFILES.MEDIUM,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );
    const chunks = RoadMeshBuilder.buildAllChunks(
      roadPath,
      materials.asphaltMaterial,
      materials.shoulderMaterial,
      false,
    );
    const barriers = new RoadBarrierManager(
      roadPath,
      terrainSampler,
      materials,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );

    const roadCollision = new RoadCollision(physics);
    roadCollision.registerGeometry(
      chunks.map((c) => ({ chunk: c.chunk, colliderData: c.colliderData })),
      barriers.colliderSpecs,
    );

    // Mount Chunk 0 (start), Chunk 1, and the chunk containing Hairpin 1
    const hp1 = roadPath.hairpins[0]!;
    const hp1Chunk = roadPath.chunks.find(
      (c) => hp1.apexDistance >= c.startDistance && hp1.apexDistance <= c.endDistance,
    )!;
    roadCollision.ensureChunkCollider(0);
    roadCollision.ensureChunkCollider(1);
    roadCollision.ensureChunkCollider(hp1Chunk.index);
    expect(roadCollision.getActiveRoadColliderCount()).toBe(3);

    // Also add Base Camp terrain heightfield to prove zero fighting / road sits cleanly proud
    terrainCollision.ensureChunkCollider('0,0', 0, 0, 24);
    const rawWorld = physics.getRawWorld();
    rawWorld.step();

    const probeDistances = [
      24, // spawn road center
      80,
      chunks[0]!.chunk.endDistance, // exact chunk boundary
      chunks[0]!.chunk.endDistance + 35,
      hp1.apexDistance, // hairpin bend apex
    ];

    for (const d of probeDistances) {
      const center = roadSampler.getRoadPositionAt(d);
      const sample = roadSampler.getSampleAt(d);

      for (const lat of [0, -2.0, 2.0]) {
        const px = center.x + sample.rx * lat;
        const pz = center.z + sample.rz * lat;
        const ray = new RAPIER.Ray({ x: px, y: 700, z: pz }, { x: 0, y: -1, z: 0 });
        const hit = rawWorld.castRay(ray, 900, true);
        expect(hit).not.toBeNull();
        const hitY = 700 - hit!.timeOfImpact;
        // Center crown sits +0.04 m above edges
        expect(Math.abs(hitY - center.y)).toBeLessThan(0.08);
      }
    }

    roadCollision.dispose();
    expect(roadCollision.getActiveRoadColliderCount()).toBe(0);
    expect(roadCollision.getActiveBarrierColliderCount()).toBe(0);
    terrainCollision.dispose();
    for (const c of chunks) disposeObject3D(c.group);
    disposeObject3D(barriers.group);
    materials.dispose();
    physics.dispose();
  });

  it('spawns the temporary vehicle aligned to the starting road, drives smoothly across chunk 0->1 seam, and resets cleanly', async () => {
    const physics = new PhysicsWorld();
    await physics.init();

    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadSampler = new RoadSampler(roadPath);
    const integration = new RoadTerrainIntegration(roadPath);
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG, integration);
    const terrainSampler = new TerrainSampler(heightmap);
    const terrainCollision = new TerrainCollision(
      physics,
      heightmap,
      DEFAULT_TERRAIN_CONFIG.chunkSize,
    );

    const materials = await RoadMaterial.create(
      QUALITY_PROFILES.MEDIUM,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );
    const chunks = RoadMeshBuilder.buildAllChunks(
      roadPath,
      materials.asphaltMaterial,
      materials.shoulderMaterial,
      false,
    );
    const barriers = new RoadBarrierManager(
      roadPath,
      terrainSampler,
      materials,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );

    const roadCollision = new RoadCollision(physics);
    roadCollision.registerGeometry(
      chunks.map((c) => ({ chunk: c.chunk, colliderData: c.colliderData })),
      barriers.colliderSpecs,
    );
    roadCollision.ensureChunkCollider(0);
    roadCollision.ensureChunkCollider(1);
    terrainCollision.ensureChunkCollider('0,0', 0, 0, 24);
    terrainCollision.ensureChunkCollider('0,-1', 0, -1, 24);

    const spawnPos = roadSampler.getRoadPositionAt(24);
    const spawnYaw = roadSampler.getRoadYawAt(24);
    const spawnTransformPos: [number, number, number] = [
      spawnPos.x,
      spawnPos.y + TEMP_TEST_TRUCK_CONFIG.height * 0.5 + 0.3,
      spawnPos.z,
    ];

    const vehicleMesh = new THREE.Group();
    const vehicle = new TemporaryBoxVehiclePhysics(
      physics,
      {
        ...TEMP_TEST_TRUCK_CONFIG,
        spawnPosition: spawnTransformPos,
        spawnYawRad: spawnYaw,
      },
      vehicleMesh,
    );

    // Let vehicle settle on road deck
    for (let i = 0; i < 30; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
      });
      physics.step(true);
    }

    const settledPos = new THREE.Vector3();
    vehicle.getPosition(settledPos);
    const surfaceAtSettled = roadSampler.getNearestRoadPoint(settledPos).surfaceY;
    expect(settledPos.y).toBeGreaterThan(surfaceAtSettled);
    expect(settledPos.y - surfaceAtSettled).toBeLessThan(1.5);

    // Accelerate along starting road for 2.5s
    for (let i = 0; i < 150; i++) {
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
    const nearestDriven = roadSampler.getNearestRoadPoint(drivenPos);
    expect(vehicle.getSpeedMs()).toBeGreaterThan(5.0);
    expect(nearestDriven.distance).toBeGreaterThan(32);
    expect(drivenPos.y).toBeGreaterThan(nearestDriven.surfaceY);
    expect(drivenPos.y - nearestDriven.surfaceY).toBeLessThan(1.6);

    // Also place vehicle just before Chunk 0 -> Chunk 1 seam and verify smooth seam traversal
    const seamStartDist = chunks[0]!.chunk.endDistance - 4;
    const seamStartPos = roadSampler.getRoadPositionAt(seamStartDist);
    const seamStartYaw = roadSampler.getRoadYawAt(seamStartDist);
    const seamCx = Math.round(seamStartPos.x / DEFAULT_TERRAIN_CONFIG.chunkSize);
    const seamCz = Math.round(seamStartPos.z / DEFAULT_TERRAIN_CONFIG.chunkSize);
    terrainCollision.ensureChunkCollider(`${seamCx},${seamCz}`, seamCx, seamCz, 24);
    vehicle.reset(
      [seamStartPos.x, seamStartPos.y + TEMP_TEST_TRUCK_CONFIG.height * 0.5 + 0.3, seamStartPos.z],
      seamStartYaw,
    );
    for (let i = 0; i < 150; i++) {
      vehicle.fixedUpdate(PhysicsWorld.FIXED_TIMESTEP, {
        throttle: 1,
        brake: 0,
        steer: 0,
        handbrake: false,
      });
      physics.step(true);
    }
    const postSeamPos = new THREE.Vector3();
    vehicle.getPosition(postSeamPos);
    const nearestPostSeam = roadSampler.getNearestRoadPoint(postSeamPos);
    expect(nearestPostSeam.distance).toBeGreaterThan(chunks[0]!.chunk.endDistance + 2);
    expect(postSeamPos.y).toBeGreaterThan(nearestPostSeam.surfaceY);

    // Verify clean reset back onto road spawn + heading
    vehicle.reset(spawnTransformPos, spawnYaw);
    const resetPos = new THREE.Vector3();
    vehicle.getPosition(resetPos);
    expect(
      Math.hypot(resetPos.x - spawnTransformPos[0], resetPos.z - spawnTransformPos[2]),
    ).toBeLessThan(0.01);
    expect(vehicle.getSpeedMs()).toBe(0);

    vehicle.dispose();
    roadCollision.dispose();
    terrainCollision.dispose();
    for (const c of chunks) disposeObject3D(c.group);
    disposeObject3D(barriers.group);
    materials.dispose();
    physics.dispose();
  });
});
