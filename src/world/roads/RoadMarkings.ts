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
  private readonly chunkGroups = new Map<number, THREE.Group>();
  private readonly whiteReflectorsByChunk: THREE.InstancedMesh[] = [];
  private readonly amberReflectorsByChunk: THREE.InstancedMesh[] = [];

  constructor(roadPath: RoadPath, materials: RoadMaterial, enableReflectors: boolean) {
    this.group.name = 'HimalayanRoadMarkings';
    this.buildPerChunkMarkings(roadPath, materials, enableReflectors);
  }

  private buildPerChunkMarkings(
    roadPath: RoadPath,
    materials: RoadMaterial,
    enableReflectors: boolean,
  ): void {
    const edgeLineHalfWidth = 0.065;
    const centerLineHalfWidth = 0.065;
    const lift = 0.022;
    const dashPeriod = 10.0;
    const dashLength = 4.2;
    const studGeo = new THREE.BoxGeometry(0.14, 0.045, 0.18);
    const dummy = new THREE.Object3D();

    let totalStuds = 0;

    for (const chunk of roadPath.chunks) {
      const cGroup = new THREE.Group();
      cGroup.name = `RoadMarkingsChunk-${chunk.index}`;

      const whiteAcc = createAccumulator();
      const amberAcc = createAccumulator();
      const whiteMatrices: THREE.Matrix4[] = [];
      const amberMatrices: THREE.Matrix4[] = [];
      let lastPlacedDist = -100;

      for (let i = chunk.sampleStart; i < chunk.sampleEnd; i++) {
        const a = roadPath.samples[i];
        const b = roadPath.samples[i + 1];
        if (!a || !b) continue;

        const halfW = a.width * 0.5;
        const edgeOffset = halfW - 0.28;
        appendQuadSegment(whiteAcc, a, b, -edgeOffset, edgeLineHalfWidth, lift);
        appendQuadSegment(whiteAcc, a, b, edgeOffset, edgeLineHalfWidth, lift);

        if (a.isCurve || a.isHairpin || b.isCurve || b.isHairpin) {
          appendQuadSegment(amberAcc, a, b, -0.1, 0.05, lift + 0.002);
          appendQuadSegment(amberAcc, a, b, 0.1, 0.05, lift + 0.002);
        } else {
          const phase = a.distance % dashPeriod;
          if (phase < dashLength) {
            appendQuadSegment(whiteAcc, a, b, 0, centerLineHalfWidth, lift + 0.002);
          }
        }

        const step = a.isCurve || a.isHairpin ? 12 : 24;
        if (a.distance - lastPlacedDist >= step) {
          lastPlacedDist = a.distance;
          const edgeLat = a.width * 0.5 - 0.14;
          const yaw = Math.atan2(a.tx, a.tz);
          for (const side of [-1, 1] as const) {
            dummy.position.set(
              a.x + a.rx * edgeLat * side,
              a.surfaceY + 0.02,
              a.z + a.rz * edgeLat * side,
            );
            dummy.rotation.set(0, yaw, 0);
            dummy.updateMatrix();
            if (a.isHairpin || a.isCurve) {
              amberMatrices.push(dummy.matrix.clone());
            } else {
              whiteMatrices.push(dummy.matrix.clone());
            }
          }
        }
      }

      const whiteGeo = buildGeometryFromAccumulator(whiteAcc);
      if (whiteGeo) {
        const mesh = new THREE.Mesh(whiteGeo, materials.markingWhiteMaterial);
        mesh.name = `RoadMarkingsWhite-${chunk.index}`;
        mesh.receiveShadow = true;
        cGroup.add(mesh);
      }

      const amberGeo = buildGeometryFromAccumulator(amberAcc);
      if (amberGeo) {
        const mesh = new THREE.Mesh(amberGeo, materials.markingAmberMaterial);
        mesh.name = `RoadMarkingsAmber-${chunk.index}`;
        mesh.receiveShadow = true;
        cGroup.add(mesh);
      }

      if (whiteMatrices.length > 0) {
        totalStuds += whiteMatrices.length;
        const inst = new THREE.InstancedMesh(
          studGeo,
          materials.reflectorWhiteMaterial,
          whiteMatrices.length,
        );
        inst.name = `RoadReflectorsWhite-${chunk.index}`;
        whiteMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.visible = enableReflectors;
        this.whiteReflectorsByChunk.push(inst);
        cGroup.add(inst);
      }

      if (amberMatrices.length > 0) {
        totalStuds += amberMatrices.length;
        const inst = new THREE.InstancedMesh(
          studGeo,
          materials.reflectorAmberMaterial,
          amberMatrices.length,
        );
        inst.name = `RoadReflectorsAmber-${chunk.index}`;
        amberMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.visible = enableReflectors;
        this.amberReflectorsByChunk.push(inst);
        cGroup.add(inst);
      }

      this.chunkGroups.set(chunk.index, cGroup);
      this.group.add(cGroup);
    }

    if (totalStuds === 0) {
      studGeo.dispose();
    }
  }

  public setChunkVisible(chunkIndex: number, visible: boolean): void {
    const cg = this.chunkGroups.get(chunkIndex);
    if (cg) cg.visible = visible;
  }

  public setReflectorsEnabled(enabled: boolean): void {
    for (const inst of this.whiteReflectorsByChunk) inst.visible = enabled;
    for (const inst of this.amberReflectorsByChunk) inst.visible = enabled;
  }
}
