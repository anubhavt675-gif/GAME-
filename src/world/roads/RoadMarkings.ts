import * as THREE from 'three';
import type { RoadMaterial } from './RoadMaterial';
import type { RoadPath } from './RoadPath';
import type { RoadSample } from './RoadTypes';

interface QuadStripAccumulator {
  positions: number[];
  normals: number[];
  indices: number[];
}

function createAccumulator(): QuadStripAccumulator {
  return { positions: [], normals: [], indices: [] };
}

function appendQuadSegment(
  acc: QuadStripAccumulator,
  a: RoadSample,
  b: RoadSample,
  centerOffsetM: number,
  halfLineWidthM: number,
  liftAboveCrownM: number,
): void {
  const baseIndex = acc.positions.length / 3;

  const pushSamplePair = (s: RoadSample) => {
    const leftLat = centerOffsetM - halfLineWidthM;
    const rightLat = centerOffsetM + halfLineWidthM;

    const getY = (lat: number): number => {
      // Follow road surface parabolic crown profile smoothly so edges never dip below asphalt
      const hw = Math.max(0.5, s.width * 0.5);
      const u = Math.min(1, Math.abs(lat) / hw);
      const crownOffset = 0.04 * (1 - u * u);
      return s.surfaceY + crownOffset + liftAboveCrownM;
    };

    const lx = s.x + s.rx * leftLat;
    const ly = getY(leftLat);
    const lz = s.z + s.rz * leftLat;

    const rx = s.x + s.rx * rightLat;
    const ry = getY(rightLat);
    const rz = s.z + s.rz * rightLat;

    acc.positions.push(lx, ly, lz, rx, ry, rz);
    acc.normals.push(s.nx, s.ny, s.nz, s.nx, s.ny, s.nz);
  };

  pushSamplePair(a);
  pushSamplePair(b);

  // Winding: (0=currL, 1=currR, 2=nextL), (1=currR, 3=nextR, 2=nextL) -> +Y upward
  acc.indices.push(
    baseIndex,
    baseIndex + 1,
    baseIndex + 2,
    baseIndex + 1,
    baseIndex + 3,
    baseIndex + 2,
  );
}

function buildGeometryFromAccumulator(acc: QuadStripAccumulator): THREE.BufferGeometry | null {
  if (acc.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geo.setIndex(acc.indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export class RoadMarkings {
  public readonly group = new THREE.Group();
  private whiteReflectors: THREE.InstancedMesh | null = null;
  private amberReflectors: THREE.InstancedMesh | null = null;

  constructor(roadPath: RoadPath, materials: RoadMaterial, enableReflectors: boolean) {
    this.group.name = 'HimalayanRoadMarkings';
    this.buildMarkingMeshes(roadPath, materials);
    this.buildReflectors(roadPath, materials, enableReflectors);
  }

  private buildMarkingMeshes(roadPath: RoadPath, materials: RoadMaterial): void {
    const whiteAcc = createAccumulator();
    const amberAcc = createAccumulator();

    const edgeLineHalfWidth = 0.065;
    const centerLineHalfWidth = 0.065;
    const lift = 0.022;
    const dashPeriod = 10.0;
    const dashLength = 4.2;

    for (let i = 0; i < roadPath.samples.length - 1; i++) {
      const a = roadPath.samples[i]!;
      const b = roadPath.samples[i + 1]!;
      const halfW = a.width * 0.5;
      const edgeOffset = halfW - 0.28;

      // Continuous white edge lines on left & right shoulders
      appendQuadSegment(whiteAcc, a, b, -edgeOffset, edgeLineHalfWidth, lift);
      appendQuadSegment(whiteAcc, a, b, edgeOffset, edgeLineHalfWidth, lift);

      // Solid amber double-strip on sharp curves & hairpins; dashed white centerline elsewhere
      if (a.isCurve || a.isHairpin || b.isCurve || b.isHairpin) {
        appendQuadSegment(amberAcc, a, b, -0.1, 0.05, lift + 0.002);
        appendQuadSegment(amberAcc, a, b, 0.1, 0.05, lift + 0.002);
      } else {
        const phase = a.distance % dashPeriod;
        if (phase < dashLength) {
          appendQuadSegment(whiteAcc, a, b, 0, centerLineHalfWidth, lift + 0.002);
        }
      }
    }

    const whiteGeo = buildGeometryFromAccumulator(whiteAcc);
    if (whiteGeo) {
      const mesh = new THREE.Mesh(whiteGeo, materials.markingWhiteMaterial);
      mesh.name = 'RoadMarkingsWhite';
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    const amberGeo = buildGeometryFromAccumulator(amberAcc);
    if (amberGeo) {
      const mesh = new THREE.Mesh(amberGeo, materials.markingAmberMaterial);
      mesh.name = 'RoadMarkingsAmber';
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildReflectors(
    roadPath: RoadPath,
    materials: RoadMaterial,
    enableReflectors: boolean,
  ): void {
    const studGeo = new THREE.BoxGeometry(0.14, 0.045, 0.18);
    const whiteMatrices: THREE.Matrix4[] = [];
    const amberMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    let lastPlacedDist = -100;

    for (let i = 0; i < roadPath.samples.length; i++) {
      const s = roadPath.samples[i]!;
      const step = s.isCurve || s.isHairpin ? 12 : 24;
      if (s.distance - lastPlacedDist < step) continue;
      lastPlacedDist = s.distance;

      const edgeLat = s.width * 0.5 - 0.14;
      const yaw = Math.atan2(s.tx, s.tz);

      for (const side of [-1, 1] as const) {
        dummy.position.set(
          s.x + s.rx * edgeLat * side,
          s.surfaceY + 0.02,
          s.z + s.rz * edgeLat * side,
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        if (s.isHairpin || s.isCurve) {
          amberMatrices.push(dummy.matrix.clone());
        } else {
          whiteMatrices.push(dummy.matrix.clone());
        }
      }
    }

    if (whiteMatrices.length > 0) {
      const inst = new THREE.InstancedMesh(
        studGeo,
        materials.reflectorWhiteMaterial,
        whiteMatrices.length,
      );
      inst.name = 'RoadReflectorsWhite';
      whiteMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.visible = enableReflectors;
      this.whiteReflectors = inst;
      this.group.add(inst);
    }

    if (amberMatrices.length > 0) {
      const inst = new THREE.InstancedMesh(
        studGeo,
        materials.reflectorAmberMaterial,
        amberMatrices.length,
      );
      inst.name = 'RoadReflectorsAmber';
      amberMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.visible = enableReflectors;
      this.amberReflectors = inst;
      this.group.add(inst);
    }

    if (whiteMatrices.length === 0 && amberMatrices.length === 0) {
      studGeo.dispose();
    }
  }

  public setReflectorsEnabled(enabled: boolean): void {
    if (this.whiteReflectors) this.whiteReflectors.visible = enabled;
    if (this.amberReflectors) this.amberReflectors.visible = enabled;
  }
}
