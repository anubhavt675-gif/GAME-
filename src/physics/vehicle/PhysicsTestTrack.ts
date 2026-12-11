import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CollisionGroup } from '@/types/physics';
import { disposeObject3D } from '@utils/disposal';
import type { PhysicsWorld } from '../PhysicsWorld';
import type { TruckSurface } from './VehiclePhysicsConfig';

export type PhysicsTestSectionId =
  | 'flat'
  | 'gentleIncline'
  | 'steepIncline'
  | 'curve'
  | 'uneven'
  | 'hairpin'
  | 'gravel'
  | 'collision';

export interface PhysicsTestSpawnPose {
  position: [number, number, number];
  yawRad: number;
}

interface StaticColliderHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

/**
 * Self-contained development proving ground mounted on demand in the western basin
 * (x = -1100, y = 260, z = 420) above local terrain so every required Phase 06 test case
 * (flat road, 6% incline, 13% steeper incline, curve, uneven bumps, hairpin bend, gravel bed,
 * and controlled collision zone) can be verified cleanly without modifying the main mountain road.
 */
export class PhysicsTestTrack {
  private readonly origin = new THREE.Vector3(-1100, 260, 420);
  private readonly staticHandles: StaticColliderHandle[] = [];
  private readonly dynamicCrateHandles: RAPIER.RigidBody[] = [];
  private group: THREE.Group | null = null;
  private mounted = false;

  public isMounted(): boolean {
    return this.mounted;
  }

  public getSpawnPose(
    section: PhysicsTestSectionId = 'flat',
    rideHeightM = 1.08,
  ): PhysicsTestSpawnPose {
    const ox = this.origin.x;
    const oy = this.origin.y;
    const oz = this.origin.z;

    switch (section) {
      case 'flat':
        return { position: [ox, oy + rideHeightM, oz - 16], yawRad: 0 };
      case 'gentleIncline':
        return { position: [ox, oy + rideHeightM, oz - 102], yawRad: 0 };
      case 'steepIncline':
        return { position: [ox, oy + 5.4 + rideHeightM, oz - 196], yawRad: 0 };
      case 'curve':
        return { position: [ox, oy + 15.8 + rideHeightM, oz - 285], yawRad: 0 };
      case 'uneven':
        return { position: [ox - 54, oy + 15.8 + rideHeightM, oz - 361], yawRad: Math.PI * 0.5 };
      case 'hairpin':
        return { position: [ox - 114, oy + 15.8 + rideHeightM, oz - 361], yawRad: Math.PI * 0.5 };
      case 'gravel':
        return { position: [ox - 114, oy + 15.8 + rideHeightM, oz - 311], yawRad: -Math.PI * 0.5 };
      case 'collision':
        return { position: [ox - 12, oy + 15.8 + rideHeightM, oz - 311], yawRad: -Math.PI * 0.5 };
    }
  }

  public mount(scene: THREE.Scene, physicsWorld: PhysicsWorld): void {
    if (this.mounted) return;
    this.mounted = true;

    const grp = new THREE.Group();
    grp.name = 'PhysicsTestTrack';
    this.group = grp;

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x353941,
      roughness: 0.85,
      metalness: 0.05,
    });
    const gravelMat = new THREE.MeshStandardMaterial({
      color: 0x8b7b63,
      roughness: 0.94,
      metalness: 0.02,
    });
    const bumpMat = new THREE.MeshStandardMaterial({
      color: 0xd19428,
      roughness: 0.72,
      metalness: 0.1,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xc24932,
      roughness: 0.75,
      metalness: 0.1,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xa46f3c,
      roughness: 0.8,
      metalness: 0.08,
    });

    const addDeckBox = (
      surface: TruckSurface | 'barrier',
      cx: number,
      topY: number,
      cz: number,
      sx: number,
      thickness: number,
      sz: number,
      rotEuler: [number, number, number] = [0, 0, 0],
      mat: THREE.Material = asphaltMat,
    ): void => {
      const pitch = rotEuler[0];
      const cy = topY - thickness * 0.5 * Math.cos(pitch);
      const tag = surface === 'barrier' ? 'test-barrier' : `surface:${surface}`;
      const { body, collider } = physicsWorld.createStaticBox({
        tag,
        position: [cx, cy, cz],
        halfExtents: [sx * 0.5, thickness * 0.5, sz * 0.5],
        rotationEuler: rotEuler,
        friction: surface === 'gravel' ? 0.65 : 0.92,
        restitution: 0.02,
        membershipGroup: CollisionGroup.GROUND,
        filterMask: CollisionGroup.ALL,
      });
      this.staticHandles.push({ body, collider });

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, thickness, sz), mat);
      mesh.position.set(cx, cy, cz);
      mesh.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      grp.add(mesh);
    };

    const ox = this.origin.x;
    const oy = this.origin.y;
    const oz = this.origin.z;
    const W = 12;
    const T = 0.8;

    // 1. Flat road (z = oz .. oz - 110)
    addDeckBox('asphalt', ox, oy, oz - 55, W, T, 110);

    // 2. Gentle incline: 6% grade over 90m -> rises 5.4m
    const gentleAngle = Math.atan(0.06);
    const gentleLen = Math.hypot(90, 5.4);
    addDeckBox('asphalt', ox, oy + 2.7, oz - 155, W, T, gentleLen, [gentleAngle, 0, 0]);

    // 3. Steeper incline: 13% grade over 80m -> rises 10.4m (to oy + 15.8) + crest landing
    const steepAngle = Math.atan(0.13);
    const steepLen = Math.hypot(80, 10.4);
    addDeckBox('asphalt', ox, oy + 10.6, oz - 240, W, T, steepLen, [steepAngle, 0, 0]);
    const upperY = oy + 15.8;
    addDeckBox('asphalt', ox, upperY, oz - 295, W, T, 34);

    // 4. Curved road: 90-degree left arc heading toward -X (center at ox - 46, z = oz - 312)
    const arcRadius = 46;
    const arcCenterX = ox - arcRadius;
    const arcCenterZ = oz - 315;
    const arcSegments = 8;
    for (let i = 0; i < arcSegments; i++) {
      const a = ((i + 0.5) / arcSegments) * (Math.PI * 0.5);
      const sx = arcCenterX + Math.cos(a) * arcRadius;
      const sz = arcCenterZ - Math.sin(a) * arcRadius;
      const segLen = (arcRadius * (Math.PI * 0.5)) / arcSegments + 1.2;
      addDeckBox('asphalt', sx, upperY, sz, W, T, segLen, [0, a, 0]);
    }

    // 5. Uneven surface: 72m along -X at z = oz - 361 with 9 staggered bumps
    addDeckBox('asphalt', ox - 82, upperY, oz - 361, 76, T, W);
    for (let i = 0; i < 9; i++) {
      const bx = ox - 56 - i * 6.5;
      const sideOffset = i % 2 === 0 ? -1.4 : 1.4;
      addDeckBox(
        'asphalt',
        bx,
        upperY + 0.11,
        oz - 361 + sideOffset,
        1.35,
        0.22,
        4.4,
        [0, 0, 0],
        bumpMat,
      );
    }

    // 6. Hairpin bend: 180-degree loop at x = ox - 120 turning onto z = oz - 311 (+X return)
    const hpCenterX = ox - 120;
    const hpCenterZ = oz - 336;
    const hpRadius = 25;
    const hpSegments = 10;
    for (let i = 0; i < hpSegments; i++) {
      const a = Math.PI * 0.5 + ((i + 0.5) / hpSegments) * Math.PI;
      const hx = hpCenterX + Math.cos(a) * hpRadius;
      const hz = hpCenterZ - Math.sin(a) * hpRadius;
      const segLen = (hpRadius * Math.PI) / hpSegments + 1.5;
      addDeckBox('asphalt', hx, upperY, hz, 13, T, segLen, [0, a, 0]);
    }

    // 7. Gravel section: 80m returning +X along z = oz - 311
    addDeckBox('gravel', ox - 80, upperY, oz - 311, 82, T, W, [0, 0, 0], gravelMat);

    // 8. Controlled collision test pad: 62m pad at x = ox - 9 .. ox + 53 with impact barrier + crates
    addDeckBox('asphalt', ox - 8, upperY, oz - 311, 64, T, 20);
    // Impact wall at end (+X = ox + 21)
    addDeckBox('barrier', ox + 21, upperY + 1.8, oz - 311, 1.4, 2.0, 14, [0, 0, 0], wallMat);
    // Soft target dynamic crates before wall
    for (let c = 0; c < 3; c++) {
      const cz = oz - 314 + c * 3.0;
      const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), crateMat);
      crateMesh.position.set(ox + 6, upperY + 0.56, cz);
      crateMesh.castShadow = true;
      crateMesh.receiveShadow = true;
      grp.add(crateMesh);
      const crate = physicsWorld.createDynamicBox({
        tag: `test-crate-${c}`,
        position: [ox + 6, upperY + 0.56, cz],
        halfExtents: [0.55, 0.55, 0.55],
        massKg: 260,
        mesh: crateMesh,
        membershipGroup: CollisionGroup.DYNAMIC_PROP,
        filterMask: CollisionGroup.ALL,
      });
      this.dynamicCrateHandles.push(crate.body);
    }

    scene.add(grp);
  }

  public unmount(physicsWorld: PhysicsWorld): void {
    if (!this.mounted) return;
    this.mounted = false;

    for (const h of this.staticHandles) {
      physicsWorld.removeStaticBody(h.body, h.collider);
    }
    this.staticHandles.length = 0;

    for (const b of this.dynamicCrateHandles) {
      physicsWorld.removeBody(b);
    }
    this.dynamicCrateHandles.length = 0;

    if (this.group) {
      this.group.removeFromParent();
      disposeObject3D(this.group);
      this.group = null;
    }
  }
}
