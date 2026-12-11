import * as THREE from 'three';
import type { RoadPath } from './RoadPath';
import type { RoadChunkDescriptor } from './RoadTypes';

export interface RoadChunkColliderMeshData {
  chunkIndex: number;
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface BuiltRoadChunkMeshes {
  chunk: RoadChunkDescriptor;
  group: THREE.Group;
  asphaltMesh: THREE.Mesh;
  shoulderMesh: THREE.Mesh;
  colliderData: RoadChunkColliderMeshData;
}

function buildStripGeometry(
  roadPath: RoadPath,
  sampleStart: number,
  sampleEnd: number,
  offsets: ReadonlyArray<{
    getOffsetX: (halfW: number) => number;
    getY: (surfaceY: number, roadBedY: number) => number;
    u: number;
  }>,
  uvVScale: number,
): THREE.BufferGeometry {
  const rowCount = sampleEnd - sampleStart + 1;
  const colCount = offsets.length;
  const vertexCount = rowCount * colCount;
  const quadRows = rowCount - 1;
  const quadCols = colCount - 1;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(quadRows * quadCols * 6);

  for (let r = 0; r < rowCount; r++) {
    const sample = roadPath.samples[sampleStart + r]!;
    const halfW = sample.width * 0.5;
    const roadBedY = sample.y;
    const surfaceY = sample.surfaceY;

    for (let c = 0; c < colCount; c++) {
      const profile = offsets[c]!;
      const lat = profile.getOffsetX(halfW);
      const y = profile.getY(surfaceY, roadBedY);

      const x = sample.x + sample.rx * lat;
      const z = sample.z + sample.rz * lat;

      const idx = r * colCount + c;
      const p3 = idx * 3;
      positions[p3] = x;
      positions[p3 + 1] = y;
      positions[p3 + 2] = z;

      normals[p3] = sample.nx;
      normals[p3 + 1] = sample.ny;
      normals[p3 + 2] = sample.nz;

      const u2 = idx * 2;
      uvs[u2] = profile.u;
      uvs[u2 + 1] = sample.distance / uvVScale;
    }
  }

  // Winding (a, b, c), (b, d, c): (+right) × (+tangent) = +upward (+Y)
  let ptr = 0;
  for (let r = 0; r < quadRows; r++) {
    for (let c = 0; c < quadCols; c++) {
      const a = r * colCount + c;
      const b = a + 1;
      const cIdx = (r + 1) * colCount + c;
      const d = cIdx + 1;

      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = cIdx;

      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = cIdx;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildColliderMeshData(
  roadPath: RoadPath,
  chunkIndex: number,
  sampleStart: number,
  sampleEnd: number,
): RoadChunkColliderMeshData {
  const { shoulderWidth, crownHeightM } = roadPath.config;
  const rowCount = sampleEnd - sampleStart + 1;
  const colCount = 6;
  const vertices = new Float32Array(rowCount * colCount * 3);
  const indices = new Uint32Array((rowCount - 1) * (colCount - 1) * 6);

  for (let r = 0; r < rowCount; r++) {
    const sample = roadPath.samples[sampleStart + r]!;
    const halfW = sample.width * 0.5;
    const crownBand = halfW * 0.35;
    const offsets: [number, number, number, number, number, number] = [
      -(halfW + shoulderWidth),
      -halfW,
      -crownBand,
      crownBand,
      halfW,
      halfW + shoulderWidth,
    ];
    const heights: [number, number, number, number, number, number] = [
      sample.y + 0.02,
      sample.surfaceY,
      sample.surfaceY + crownHeightM,
      sample.surfaceY + crownHeightM,
      sample.surfaceY,
      sample.y + 0.02,
    ];

    for (let c = 0; c < colCount; c++) {
      const lat = offsets[c]!;
      const p3 = (r * colCount + c) * 3;
      vertices[p3] = sample.x + sample.rx * lat;
      vertices[p3 + 1] = heights[c]!;
      vertices[p3 + 2] = sample.z + sample.rz * lat;
    }
  }

  let ptr = 0;
  for (let r = 0; r < rowCount - 1; r++) {
    for (let c = 0; c < colCount - 1; c++) {
      const a = r * colCount + c;
      const b = a + 1;
      const cIdx = (r + 1) * colCount + c;
      const d = cIdx + 1;

      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = cIdx;

      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = cIdx;
    }
  }

  return { chunkIndex, vertices, indices };
}

export class RoadMeshBuilder {
  public static buildAllChunks(
    roadPath: RoadPath,
    asphaltMaterial: THREE.Material,
    shoulderMaterial: THREE.Material,
    castShadow: boolean,
  ): BuiltRoadChunkMeshes[] {
    const { shoulderWidth, skirtWidth, skirtDropM, crownHeightM, roadWidth } = roadPath.config;

    const asphaltProfile = [
      { getOffsetX: (hw: number) => -hw, getY: (sy: number) => sy, u: 0.0 },
      {
        getOffsetX: (hw: number) => -hw * 0.5,
        getY: (sy: number) => sy + crownHeightM * 0.72,
        u: 0.25,
      },
      {
        getOffsetX: () => 0,
        getY: (sy: number) => sy + crownHeightM,
        u: 0.5,
      },
      {
        getOffsetX: (hw: number) => hw * 0.5,
        getY: (sy: number) => sy + crownHeightM * 0.72,
        u: 0.75,
      },
      { getOffsetX: (hw: number) => hw, getY: (sy: number) => sy, u: 1.0 },
    ];

    const leftShoulderProfile = [
      {
        getOffsetX: (hw: number) => -(hw + shoulderWidth + skirtWidth),
        getY: (_sy: number, by: number) => by - skirtDropM,
        u: 0.0,
      },
      {
        getOffsetX: (hw: number) => -(hw + shoulderWidth),
        getY: (_sy: number, by: number) => by + 0.04,
        u: 0.55,
      },
      {
        getOffsetX: (hw: number) => -hw + 0.06,
        getY: (sy: number) => sy - 0.008,
        u: 1.0,
      },
    ];

    const rightShoulderProfile = [
      {
        getOffsetX: (hw: number) => hw - 0.06,
        getY: (sy: number) => sy - 0.008,
        u: 0.0,
      },
      {
        getOffsetX: (hw: number) => hw + shoulderWidth,
        getY: (_sy: number, by: number) => by + 0.04,
        u: 0.45,
      },
      {
        getOffsetX: (hw: number) => hw + shoulderWidth + skirtWidth,
        getY: (_sy: number, by: number) => by - skirtDropM,
        u: 1.0,
      },
    ];

    return roadPath.chunks.map((chunk) => {
      const group = new THREE.Group();
      group.name = `RoadChunk-${chunk.index}`;

      const asphaltGeo = buildStripGeometry(
        roadPath,
        chunk.sampleStart,
        chunk.sampleEnd,
        asphaltProfile,
        roadWidth,
      );
      const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMaterial);
      asphaltMesh.name = `RoadAsphalt-${chunk.index}`;
      asphaltMesh.receiveShadow = true;
      asphaltMesh.castShadow = castShadow;
      group.add(asphaltMesh);

      // Merge left and right shoulder geometries into one draw call per chunk
      const leftGeo = buildStripGeometry(
        roadPath,
        chunk.sampleStart,
        chunk.sampleEnd,
        leftShoulderProfile,
        3.5,
      );
      const rightGeo = buildStripGeometry(
        roadPath,
        chunk.sampleStart,
        chunk.sampleEnd,
        rightShoulderProfile,
        3.5,
      );
      const shoulderGeo = mergeTwoIndexedGeometries(leftGeo, rightGeo);
      leftGeo.dispose();
      rightGeo.dispose();

      const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMaterial);
      shoulderMesh.name = `RoadShoulder-${chunk.index}`;
      shoulderMesh.receiveShadow = true;
      shoulderMesh.castShadow = castShadow;
      group.add(shoulderMesh);

      const colliderData = buildColliderMeshData(
        roadPath,
        chunk.index,
        chunk.sampleStart,
        chunk.sampleEnd,
      );

      return {
        chunk,
        group,
        asphaltMesh,
        shoulderMesh,
        colliderData,
      };
    });
  }
}

function mergeTwoIndexedGeometries(
  geoA: THREE.BufferGeometry,
  geoB: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const posA = geoA.getAttribute('position') as THREE.BufferAttribute;
  const normA = geoA.getAttribute('normal') as THREE.BufferAttribute;
  const uvA = geoA.getAttribute('uv') as THREE.BufferAttribute;
  const idxA = geoA.getIndex()!;

  const posB = geoB.getAttribute('position') as THREE.BufferAttribute;
  const normB = geoB.getAttribute('normal') as THREE.BufferAttribute;
  const uvB = geoB.getAttribute('uv') as THREE.BufferAttribute;
  const idxB = geoB.getIndex()!;

  const totalVerts = posA.count + posB.count;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  positions.set(posA.array as Float32Array, 0);
  positions.set(posB.array as Float32Array, posA.count * 3);

  normals.set(normA.array as Float32Array, 0);
  normals.set(normB.array as Float32Array, posA.count * 3);

  uvs.set(uvA.array as Float32Array, 0);
  uvs.set(uvB.array as Float32Array, posA.count * 2);

  const indices = new Uint32Array(idxA.count + idxB.count);
  indices.set(idxA.array as Uint32Array, 0);
  const bArr = idxB.array as Uint32Array;
  for (let i = 0; i < bArr.length; i++) {
    indices[idxA.count + i] = bArr[i]! + posA.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
