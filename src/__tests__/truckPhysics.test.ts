import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES } from '@optimization/QualityManager';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { BrakingSystem } from '@physics/vehicle/BrakingSystem';
import { DamageSystem } from '@physics/vehicle/DamageSystem';
import { EngineSimulation } from '@physics/vehicle/EngineSimulation';
import { FuelSystem } from '@physics/vehicle/FuelSystem';
import { PhysicsTestTrack } from '@physics/vehicle/PhysicsTestTrack';
import { SteeringSystem } from '@physics/vehicle/SteeringSystem';
import { SuspensionSystem } from '@physics/vehicle/SuspensionSystem';
import { TractionSystem } from '@physics/vehicle/TractionSystem';
import { TransmissionSystem } from '@physics/vehicle/TransmissionSystem';
import { TruckPhysics } from '@physics/vehicle/TruckPhysics';
import { DEFAULT_TRUCK_PHYSICS_CONFIG } from '@physics/vehicle/VehiclePhysicsConfig';
import { computeTyreForce, createTyreForceOutput } from '@physics/vehicle/WheelPhysics';
import { INDIAN_CARGO_TRUCK_SPEC } from '@vehicles/TruckConfig';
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
import { disposeObject3D } from '@utils/disposal';

describe('Phase 06 Advanced Truck Physics & Driving Simulation', () => {
  it('simulates diesel engine ignition, torque curve, optional stall, automatic & manual gears, fuel & damage', () => {
    const cfg = DEFAULT_TRUCK_PHYSICS_CONFIG;

    // 1. Engine ignition, torque curve, engine braking & stalling
    const engine = new EngineSimulation(cfg.engine);
    expect(engine.running).toBe(false);
    expect(engine.start()).toBe(true);
    expect(engine.running).toBe(true);

    const idleTq = engine.getTorqueAt(cfg.engine.idleRpm);
    const peakTq = engine.getTorqueAt(1300);
    expect(peakTq).toBeGreaterThan(idleTq);

    const revTq = engine.update(0.1, 1.0, 0, false, false, true);
    expect(revTq).toBeGreaterThan(100);
    expect(engine.rpm).toBeGreaterThan(cfg.engine.idleRpm);

    let brakeTq = 0;
    for (let i = 0; i < 6; i++) {
      brakeTq = engine.update(0.1, 0, 1800, true, false, true);
    }
    expect(brakeTq).toBeLessThan(0);

    // Optional stall when driven RPM drops below stall threshold with stall enabled
    engine.update(0.5, 0, 200, true, true, true);
    expect(engine.stalled).toBe(true);
    expect(engine.running).toBe(false);
    expect(engine.start()).toBe(true);
    engine.stop();
    expect(engine.running).toBe(false);

    // 2. Transmission (automatic + manual + invalid shift protection)
    const tx = new TransmissionSystem(cfg.transmission);
    expect(tx.mode).toBe('automatic');
    expect(tx.gear).toBe(1);
    tx.selectDirection(true, 0);
    expect(tx.isShifting()).toBe(true);
    tx.update(0.6, 800, 0, 0, () => 800, cfg.engine.maxRpm, true);
    expect(tx.gear).toBe(-1);

    tx.setMode('manual');
    tx.reset();
    expect(tx.gear).toBe(1);
    // Shifting up to 2nd with delay
    expect(tx.shiftUp(3)).toBe(true);
    tx.update(0.6, 1500, 0.5, 4, () => 1200, cfg.engine.maxRpm, true);
    expect(tx.gear).toBe(2);
    // Reject unsafe downshift if target RPM would over-rev (> 98% max)
    expect(tx.shiftDown(15, () => cfg.engine.maxRpm * 1.1, cfg.engine.maxRpm)).toBe(false);

    // 3. Steering speed sensitivity & return to center
    const steer = new SteeringSystem(cfg.steering);
    const lockSlow = steer.getLimitRad(2);
    const lockFast = steer.getLimitRad(22);
    expect(lockSlow).toBeGreaterThan(lockFast);
    const a1 = steer.update(0.25, -1, 5);
    expect(a1).toBeGreaterThan(0.1);
    const a2 = steer.update(0.5, 0, 5);
    expect(Math.abs(a2)).toBeLessThan(Math.abs(a1));

    // 4. Brakes, surface friction circle, fuel, damage & traction stability
    const braking = new BrakingSystem(cfg.brakes);
    const holdCmd = braking.update(0.05, 0.8, false, 0, 0.1, true);
    expect(holdCmd.serviceForceN).toBeGreaterThan(20000);
    const hillHold = braking.update(0.1, 0, false, 0, 0.1, true);
    expect(hillHold.hillHoldActive).toBe(true);

    const outAsphalt = createTyreForceOutput();
    const outGravel = createTyreForceOutput();
    computeTyreForce(
      {
        loadN: 20000,
        surface: 'asphalt',
        vLong: 8,
        vLat: 0,
        driveForceN: 25000,
        brakeForceN: 0,
        handbrakeForceN: 0,
        effectiveMassKg: 1500,
        dt: 1 / 60,
        lateralGain: 0.7,
        absEnabled: true,
        absLimit: braking.getAbsLimit(),
        lateralCapG: 0.62,
        gripMultiplier: 1,
      },
      outAsphalt,
    );
    computeTyreForce(
      {
        loadN: 20000,
        surface: 'gravel',
        vLong: 8,
        vLat: 0,
        driveForceN: 25000,
        brakeForceN: 0,
        handbrakeForceN: 0,
        effectiveMassKg: 1500,
        dt: 1 / 60,
        lateralGain: 0.7,
        absEnabled: true,
        absLimit: braking.getAbsLimit(),
        lateralCapG: 0.62,
        gripMultiplier: 1,
      },
      outGravel,
    );
    expect(outAsphalt.fx).toBeGreaterThan(outGravel.fx);

    const fuel = new FuelSystem(cfg.fuel);
    const startL = fuel.liters;
    fuel.update(60, true, 1.0, 1.0, 2.2, 42, 1.0, 1.18);
    expect(fuel.liters).toBeLessThan(startL);

    const damage = new DamageSystem(cfg.damage);
    const cargoLoss = damage.registerImpact(6.0, 1.2);
    expect(cargoLoss).toBeGreaterThan(0);
    expect(damage.vehiclePct).toBeLessThan(100);
    expect(damage.enginePct).toBeLessThan(100);

    const traction = new TractionSystem(cfg.maxAngularSpeed);
    const av = { x: 4, y: 0, z: 0 };
    expect(traction.clampAngularVelocity(av)).toBe(true);
    expect(Math.hypot(av.x, av.y, av.z)).toBeCloseTo(cfg.maxAngularSpeed, 4);

    // 5. Suspension rest equilibrium scales spring rate properly
    const susp = new SuspensionSystem(cfg.suspension, cfg.emptyMassKg, 6);
    expect(susp.springRateNPerM).toBeGreaterThan(40000);
  });

  it('climbs steep mountain road, compares empty vs heavy cargo, traverses hairpins & chunk seams, and recovers', async () => {
    const physics = new PhysicsWorld();
    await physics.init();

    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadSampler = new RoadSampler(roadPath);
    const integration = new RoadTerrainIntegration(roadPath);
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG, integration);
    const terrainCollision = new TerrainCollision(
      physics,
      heightmap,
      DEFAULT_TERRAIN_CONFIG.chunkSize,
    );
    const materials = await RoadMaterial.create(
      QUALITY_PROFILES.LOW,
      DEFAULT_ROAD_CONFIG.qualityMap.LOW,
    );
    const chunks = RoadMeshBuilder.buildAllChunks(
      roadPath,
      materials.asphaltMaterial,
      materials.shoulderMaterial,
      false,
    );

    const roadCollision = new RoadCollision(physics);
    roadCollision.registerGeometry(
      chunks.map((c) => ({ chunk: c.chunk, colliderData: c.colliderData })),
      [],
    );
    roadCollision.ensureChunkCollider(0);
    roadCollision.ensureChunkCollider(1);

    const rideOffset = Math.abs(INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.02) + 0.06;
    const spawnSample = roadSampler.getSampleAt(24);
    const spawnPos: [number, number, number] = [
      spawnSample.x,
      spawnSample.surfaceY + rideOffset,
      spawnSample.z,
    ];
    const spawnYaw = roadSampler.getRoadYawAt(24);

    const truck = new TruckPhysics(
      physics,
      { ...INDIAN_CARGO_TRUCK_SPEC, spawnPosition: spawnPos, spawnYawRad: spawnYaw },
      new THREE.Group(),
    );

    // Settle suspension on flat starting road
    for (let i = 0; i < 45; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    const emptySusp = truck.getTelemetry().suspension[0]!;
    expect(truck.getGroundedWheelCount()).toBe(6);

    // Heavy cargo increases total mass & suspension compression without changing visual dimensions
    truck.setCargoPreset('heavy');
    for (let i = 0; i < 45; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    const heavyTel = truck.getTelemetry();
    expect(heavyTel.totalMassKg).toBe(15800);
    expect(heavyTel.suspension[0]!).toBeGreaterThan(emptySusp);

    // Compare 3s acceleration distance: Heavy vs Empty
    for (let i = 0; i < 180; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    const heavySpeedMs = truck.getSpeedMs();
    expect(heavySpeedMs).toBeGreaterThan(3.0);

    truck.setCargoPreset('empty');
    truck.reset(spawnPos, spawnYaw);
    for (let i = 0; i < 45; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    for (let i = 0; i < 180; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    const emptySpeedMs = truck.getSpeedMs();
    expect(emptySpeedMs).toBeGreaterThan(heavySpeedMs);

    // Reverse movement check
    truck.reset(spawnPos, spawnYaw);
    for (let i = 0; i < 30; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    for (let i = 0; i < 140; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 1, steer: 0, handbrake: false });
      physics.step(true);
    }
    expect(truck.getSignedSpeedMs()).toBeLessThan(-1.0);
    expect(truck.isReversing()).toBe(true);

    // Uphill climbing & Hairpin 1 stability check on medium cargo
    const hp1 = roadPath.hairpins[0]!;
    const hpChunk = roadPath.chunks.find(
      (c) => hp1.apexDistance >= c.startDistance && hp1.apexDistance <= c.endDistance,
    )!;
    roadCollision.ensureChunkCollider(hpChunk.index);
    const climbDist = hp1.apexDistance - 42;
    const climbPos = roadSampler.getRoadPositionAt(climbDist);
    const climbYaw = roadSampler.getRoadYawAt(climbDist);
    const cx = Math.round(climbPos.x / DEFAULT_TERRAIN_CONFIG.chunkSize);
    const cz = Math.round(climbPos.z / DEFAULT_TERRAIN_CONFIG.chunkSize);
    terrainCollision.ensureChunkCollider(`${cx},${cz}`, cx, cz, 12);

    truck.setCargoPreset('medium');
    truck.reset([climbPos.x, climbPos.y + rideOffset, climbPos.z], climbYaw);
    for (let i = 0; i < 35; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    for (let i = 0; i < 180; i++) {
      // Gentle steering into Hairpin 1 left bend while throttling uphill
      truck.fixedUpdate(1 / 60, { throttle: 1, brake: 0, steer: -0.45, handbrake: false });
      physics.step(true);
    }
    const climbedPos = new THREE.Vector3();
    truck.getPosition(climbedPos);
    expect(climbedPos.y).toBeGreaterThan(climbPos.y - 0.5);
    expect(truck.getGroundedWheelCount()).toBeGreaterThanOrEqual(4);

    // Pause / resume stability check
    physics.setPaused(true);
    physics.step(true);
    const pausedPos = new THREE.Vector3();
    truck.getPosition(pausedPos);
    expect(pausedPos.distanceTo(climbedPos)).toBeLessThan(0.001);
    physics.setPaused(false);

    truck.dispose();
    roadCollision.dispose();
    terrainCollision.dispose();
    for (const c of chunks) disposeObject3D(c.group);
    materials.dispose();
    physics.dispose();
  });

  it('mounts 8-section PhysicsTestTrack and exercises uneven suspension bumps, gravel grip, and barrier impact damage', async () => {
    const physics = new PhysicsWorld();
    await physics.init();
    const scene = new THREE.Scene();

    const testTrack = new PhysicsTestTrack();
    testTrack.mount(scene, physics);
    expect(testTrack.isMounted()).toBe(true);

    // 1. Gravel section detects 'gravel' surface
    const gravelPose = testTrack.getSpawnPose('gravel', 1.08);
    const truck = new TruckPhysics(
      physics,
      {
        ...INDIAN_CARGO_TRUCK_SPEC,
        spawnPosition: gravelPose.position,
        spawnYawRad: gravelPose.yawRad,
      },
      new THREE.Group(),
    );

    for (let i = 0; i < 35; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    expect(truck.getGroundedWheelCount()).toBe(6);
    expect(truck.getTelemetry().surface).toBe('gravel');

    // 2. Uneven washboard bumps create distinct front-left suspension travel variance
    const bumpPose = testTrack.getSpawnPose('uneven', 1.08);
    truck.reset(bumpPose.position, bumpPose.yawRad);
    let minComp = 1;
    let maxComp = 0;
    for (let i = 0; i < 160; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 0.9, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
      const comp = truck.getTelemetry().suspension[0]!;
      if (comp < minComp) minComp = comp;
      if (comp > maxComp) maxComp = comp;
    }
    expect(maxComp - minComp).toBeGreaterThan(0.08);

    // 3. Controlled impact into test barrier triggers numeric damage safely without physics explosion
    const impactPose = testTrack.getSpawnPose('collision', 1.08);
    truck.setCargoPreset('light');
    truck.reset(impactPose.position, impactPose.yawRad);
    for (let i = 0; i < 420; i++) {
      truck.fixedUpdate(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }
    // One extra tick so DamageSystem observes the post-step impulse delta
    truck.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    const afterImpact = truck.getTelemetry();
    expect(afterImpact.vehicleConditionPct).toBeLessThan(100);
    expect(afterImpact.cargoConditionPct).toBeLessThan(100);
    expect(afterImpact.recoveryRequested).toBe(false);

    truck.repair();
    expect(truck.getTelemetry().vehicleConditionPct).toBe(100);

    truck.dispose();
    testTrack.unmount(physics);
    expect(testTrack.isMounted()).toBe(false);
    disposeObject3D(scene);
    physics.dispose();
  });
});
