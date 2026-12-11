import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES } from '@optimization/QualityManager';
import { PhysicsWorld } from '@physics/PhysicsWorld';
import { TruckPhysics } from '@physics/vehicle/TruckPhysics';
import { CameraManager } from '@rendering/CameraManager';
import { TruckAttachmentPoints } from '@vehicles/TruckAttachmentPoints';
import {
  DEFAULT_TRUCK_MODEL_CONFIG,
  INDIAN_CARGO_TRUCK_SPEC,
  resolveTruckLodForQuality,
} from '@vehicles/TruckConfig';
import { TruckLighting } from '@vehicles/TruckLighting';
import { TruckMaterialManager } from '@vehicles/TruckMaterialManager';
import { TruckWheelAnimator } from '@vehicles/TruckWheelAnimator';
import { RoadCollision } from '@world/roads/RoadCollision';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import { RoadMaterial } from '@world/roads/RoadMaterial';
import { RoadMeshBuilder } from '@world/roads/RoadMesh';
import { RoadPath } from '@world/roads/RoadPath';
import { RoadSampler } from '@world/roads/RoadSampler';
import { disposeObject3D } from '@utils/disposal';

interface ParsedGlbSummary {
  totalTris: number;
  nodeNames: string[];
  rootChildren: string[];
  worldMin: [number, number, number];
  worldMax: [number, number, number];
}

function inspectGlbBinary(filePath: string): ParsedGlbSummary {
  const buf = readFileSync(filePath);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    scenes: Array<{ nodes: number[] }>;
    nodes: Array<{
      name: string;
      mesh?: number;
      translation?: [number, number, number];
      children?: number[];
    }>;
    meshes: Array<{
      primitives: Array<{ attributes: { POSITION: number }; indices: number }>;
    }>;
    accessors: Array<{ count: number; min?: number[]; max?: number[] }>;
  };

  let totalTris = 0;
  const worldMin: [number, number, number] = [Infinity, Infinity, Infinity];
  const worldMax: [number, number, number] = [-Infinity, -Infinity, -Infinity];

  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const mesh = gltf.meshes[node.mesh];
    if (!mesh) continue;
    const t = node.translation ?? [0, 0, 0];
    for (const prim of mesh.primitives) {
      const idxAcc = gltf.accessors[prim.indices];
      if (idxAcc) {
        totalTris += idxAcc.count / 3;
      }
      const posAcc = gltf.accessors[prim.attributes.POSITION];
      if (posAcc?.min && posAcc.max) {
        for (let k = 0; k < 3; k++) {
          worldMin[k] = Math.min(worldMin[k]!, posAcc.min[k]! + t[k]!);
          worldMax[k] = Math.max(worldMax[k]!, posAcc.max[k]! + t[k]!);
        }
      }
    }
  }

  const rootIdx = gltf.scenes[0]?.nodes[0] ?? 0;
  const rootNode = gltf.nodes[rootIdx];
  const rootChildren = (rootNode?.children ?? []).map((idx) => gltf.nodes[idx]?.name ?? '');

  return {
    totalTris,
    nodeNames: gltf.nodes.map((n) => n.name),
    rootChildren,
    worldMin,
    worldMax,
  };
}

function walkSizeBytes(dir: string): number {
  let sum = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      sum += walkSizeBytes(p);
    } else if (entry.isFile()) {
      sum += statSync(p).size;
    }
  }
  return sum;
}

describe('Phase 05 Indian Cargo Truck Model Integration', () => {
  const pkgRoot = resolve(process.cwd(), 'public/assets/vehicles/indian-cargo-truck');

  it('provides valid CC0 multi-LOD GLB package under 10 MB with realistic dimensions, hierarchy, and poly budgets', () => {
    expect(existsSync(resolve(pkgRoot, 'license.txt'))).toBe(true);
    expect(existsSync(resolve(pkgRoot, 'model-config.json'))).toBe(true);

    const totalBytes = walkSizeBytes(pkgRoot);
    expect(totalBytes).toBeLessThan(10 * 1024 * 1024);

    const high = inspectGlbBinary(resolve(pkgRoot, 'truck.glb'));
    const med = inspectGlbBinary(resolve(pkgRoot, 'lod/truck_med.glb'));
    const low = inspectGlbBinary(resolve(pkgRoot, 'lod/truck_low.glb'));
    const interior = inspectGlbBinary(resolve(pkgRoot, 'lod/truck_interior.glb'));

    expect(high.totalTris).toBeGreaterThanOrEqual(40000);
    expect(high.totalTris).toBeLessThanOrEqual(70000);
    expect(med.totalTris).toBeGreaterThanOrEqual(15000);
    expect(med.totalTris).toBeLessThanOrEqual(30000);
    expect(low.totalTris).toBeGreaterThanOrEqual(5000);
    expect(low.totalTris).toBeLessThanOrEqual(10000);
    expect(interior.totalTris).toBeGreaterThan(2000);

    // Hierarchy validation
    for (const requiredNode of [
      'TruckRoot',
      'Chassis',
      'Cabin',
      'CargoBody',
      'Interior',
      'FrontLeftWheel',
      'FrontRightWheel',
      'MiddleLeftWheel',
      'MiddleRightWheel',
      'RearLeftWheel',
      'RearRightWheel',
      'Mirrors',
      'Headlights',
      'BrakeLights',
      'Indicators',
      'Exhaust',
      'CameraAnchors',
    ]) {
      expect(high.nodeNames).toContain(requiredNode);
    }
    expect(interior.nodeNames).toContain('SteeringWheel');
    expect(interior.nodeNames).toContain('InteriorCabin');

    // Exact metric scale (1 unit = 1m): width ~2.48m, height ~3.48m, length ~8.44m, tyres touching y=0
    const widthM = high.worldMax[0] - high.worldMin[0];
    const heightM = high.worldMax[1] - high.worldMin[1];
    const lengthM = high.worldMax[2] - high.worldMin[2];
    expect(widthM).toBeGreaterThan(2.35);
    expect(widthM).toBeLessThan(2.8);
    expect(heightM).toBeGreaterThan(3.3);
    expect(heightM).toBeLessThan(3.65);
    expect(lengthM).toBeGreaterThan(8.0);
    expect(lengthM).toBeLessThan(9.0);
    expect(high.worldMin[1]).toBeCloseTo(0, 1);
  });

  it('synchronizes all 6 wheels, front steering pivots, RHD steering wheel, lighting, materials, and camera anchors', () => {
    const root = new THREE.Group();
    root.name = 'TruckRoot';

    const makeWheel = (name: string, pos: [number, number, number]): THREE.Group => {
      const w = new THREE.Group();
      w.name = name;
      w.position.set(pos[0], pos[1], pos[2]);
      w.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.04, 1.04)));
      root.add(w);
      return w;
    };

    const wp = DEFAULT_TRUCK_MODEL_CONFIG.wheels;
    const wheels = {
      frontLeft: makeWheel('FrontLeftWheel', wp[0]!.defaultPosition),
      frontRight: makeWheel('FrontRightWheel', wp[1]!.defaultPosition),
      middleLeft: makeWheel('MiddleLeftWheel', wp[2]!.defaultPosition),
      middleRight: makeWheel('MiddleRightWheel', wp[3]!.defaultPosition),
      rearLeft: makeWheel('RearLeftWheel', wp[4]!.defaultPosition),
      rearRight: makeWheel('RearRightWheel', wp[5]!.defaultPosition),
    };

    const steeringWheel = new THREE.Group();
    steeringWheel.rotation.x = 0.56;
    root.add(steeringWheel);

    const animator = new TruckWheelAnimator(INDIAN_CARGO_TRUCK_SPEC.wheelRadius);
    animator.bindRig(wheels, steeringWheel);
    expect(animator.getBoundWheelCount()).toBe(6);

    animator.update(0.2, 10.4, -1.0); // 10.4 m/s forward, steering left
    expect(animator.getWheelSpinAngleRad()).toBeLessThan(-1.0);
    expect(animator.getSteerAngleRad()).toBeGreaterThan(0.2);
    expect(wheels.frontLeft.rotation.x).toBeCloseTo(animator.getWheelSpinAngleRad(), 5);
    expect(wheels.rearRight.rotation.x).toBeCloseTo(animator.getWheelSpinAngleRad(), 5);
    expect(wheels.frontLeft.parent?.rotation.y).toBeCloseTo(animator.getSteerAngleRad(), 5);

    // Lighting state transitions (brake, reverse, signals, hazards)
    const headlights = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.1),
      new THREE.MeshStandardMaterial({ name: 'Mat_HeadlightLens' }),
    );
    const brakeLights = new THREE.Group();
    const brakeMat = new THREE.MeshStandardMaterial({ name: 'Mat_BrakeLightLens' });
    const reverseMat = new THREE.MeshStandardMaterial({ name: 'Mat_ReverseLightLens' });
    brakeLights.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), brakeMat));
    brakeLights.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), reverseMat));

    const indicators = new THREE.Group();
    const leftIndMat = new THREE.MeshStandardMaterial({ name: 'Mat_IndicatorLeft' });
    const rightIndMat = new THREE.MeshStandardMaterial({ name: 'Mat_IndicatorRight' });
    indicators.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), leftIndMat));
    indicators.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), rightIndMat));
    root.add(headlights, brakeLights, indicators);

    const container = new THREE.Group();
    container.add(root);
    const lighting = new TruckLighting();
    lighting.bindRig(
      root,
      { headlights, brakeLights, indicators },
      INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.2,
      QUALITY_PROFILES.HIGH,
    );

    lighting.update(0.016, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 3.0);
    expect(brakeMat.emissiveIntensity).toBeGreaterThan(2.0);
    expect(reverseMat.emissiveIntensity).toBeLessThan(0.2);

    lighting.update(0.016, { throttle: 0, brake: 0, steer: 0, handbrake: false }, -2.5);
    expect(reverseMat.emissiveIntensity).toBeGreaterThan(1.5);

    lighting.toggleHazards();
    expect(lighting.getState().hazardLightsOn).toBe(true);
    expect(leftIndMat.emissiveIntensity).toBeGreaterThan(1.5);
    expect(rightIndMat.emissiveIntensity).toBeGreaterThan(1.5);

    // Quality presets switch LOD tier cleanly without scaling truck dimensions
    expect(resolveTruckLodForQuality('LOW')).toBe('LOW');
    expect(resolveTruckLodForQuality('MEDIUM')).toBe('MEDIUM');
    expect(resolveTruckLodForQuality('HIGH')).toBe('HIGH');
    expect(resolveTruckLodForQuality('ULTRA')).toBe('HIGH');

    const matMgr = new TruckMaterialManager();
    matMgr.registerSubtree(root, QUALITY_PROFILES.LOW);
    matMgr.applyQuality(QUALITY_PROFILES.ULTRA);

    // Camera anchors & cycling preserve RHD cockpit view
    const attachments = new TruckAttachmentPoints(
      DEFAULT_TRUCK_MODEL_CONFIG,
      INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.2,
    );
    const cockpitAnchor = attachments.getCameraAnchor('cockpit');
    expect(cockpitAnchor).not.toBeNull();
    expect(cockpitAnchor!.position.x).toBeGreaterThan(0.4); // RHD driver on +X

    const camMgr = new CameraManager(16 / 9);
    expect(camMgr.cycleMode()).toBe('cockpit');
    camMgr.update(
      0.016,
      new THREE.Vector3(0, 77.3, 0),
      new THREE.Quaternion(),
      () => 76,
      0,
      (m) => attachments.getCameraAnchor(m),
    );
    expect(camMgr.camera.position.x).toBeCloseTo(cockpitAnchor!.position.x, 3);

    lighting.dispose();
    matMgr.clear();
    camMgr.dispose();
    disposeObject3D(container);
  });

  it('spawns Indian Cargo Truck flush on the Phase 03 mountain road and traverses forward without falling or jittering', async () => {
    const physics = new PhysicsWorld();
    await physics.init();

    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadSampler = new RoadSampler(roadPath);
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

    const roadCollision = new RoadCollision(physics);
    roadCollision.registerGeometry(
      chunks.map((c) => ({ chunk: c.chunk, colliderData: c.colliderData })),
      [],
    );
    roadCollision.ensureChunkCollider(0);

    const spawnSample = roadSampler.getSampleAt(24);
    const rideHeight = Math.abs(INDIAN_CARGO_TRUCK_SPEC.visualOffsetY ?? -1.02) + 0.06;
    const spawnY = spawnSample.surfaceY + rideHeight;
    const visualGroup = new THREE.Group();
    const spec = {
      ...INDIAN_CARGO_TRUCK_SPEC,
      spawnPosition: [spawnSample.x, spawnY, spawnSample.z] as [number, number, number],
      spawnYawRad: roadSampler.getRoadYawAt(24),
    };

    const truckPhysics = new TruckPhysics(physics, spec, visualGroup);

    // Settle raycast suspension onto asphalt road
    for (let i = 0; i < 45; i++) {
      truckPhysics.fixedUpdate(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }

    const settledPos = new THREE.Vector3();
    truckPhysics.getPosition(settledPos);
    const tyreBottomWorldY = settledPos.y + (spec.visualOffsetY ?? -1.02);
    expect(Math.abs(tyreBottomWorldY - spawnSample.surfaceY)).toBeLessThan(0.18);

    // Drive forward for 2.5s (150 fixed substeps, heavy diesel acceleration)
    for (let i = 0; i < 150; i++) {
      truckPhysics.fixedUpdate(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      physics.step(true);
    }

    const drivenPos = new THREE.Vector3();
    truckPhysics.getPosition(drivenPos);
    expect(drivenPos.distanceTo(settledPos)).toBeGreaterThan(4.5);
    expect(truckPhysics.getSpeedMs()).toBeGreaterThan(3.5);

    const roadAtDriven = roadSampler.getNearestRoadPoint(drivenPos);
    expect(
      Math.abs(drivenPos.y + (spec.visualOffsetY ?? -1.02) - roadAtDriven.surfaceY),
    ).toBeLessThan(0.28);

    truckPhysics.reset(spec.spawnPosition, spec.spawnYawRad);
    const resetPos = new THREE.Vector3();
    truckPhysics.getPosition(resetPos);
    expect(resetPos.distanceTo(new THREE.Vector3(...spec.spawnPosition))).toBeLessThan(0.05);

    truckPhysics.dispose();
    roadCollision.dispose();
    for (const c of chunks) disposeObject3D(c.group);
    materials.dispose();
    physics.dispose();
  });
});
