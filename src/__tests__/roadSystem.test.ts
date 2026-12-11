import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { disposeObject3D } from '@utils/disposal';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { TerrainSampler } from '@world/terrain/TerrainSampler';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import { RoadBarrierManager } from '@world/roads/RoadBarrierManager';
import { RoadMarkings } from '@world/roads/RoadMarkings';
import { RoadMaterial } from '@world/roads/RoadMaterial';
import { RoadMeshBuilder } from '@world/roads/RoadMesh';
import { RoadPath } from '@world/roads/RoadPath';
import { RoadSampler } from '@world/roads/RoadSampler';
import { RoadTerrainIntegration } from '@world/roads/RoadTerrainIntegration';
import { QUALITY_PROFILES } from '@optimization/QualityManager';

describe('Phase 03 Road Path, Mesh Geometry, Markings & Terrain Integration', () => {
  it('generates a deterministic continuous 6-8km route with 10-15 hairpins and zero self-intersections', () => {
    const roadPathA = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadPathB = new RoadPath(DEFAULT_ROAD_CONFIG);
    const validation = roadPathA.validateRoute();

    expect(validation.errors).toEqual([]);
    expect(validation.valid).toBe(true);
    expect(validation.totalLengthM).toBeGreaterThanOrEqual(6000);
    expect(validation.totalLengthM).toBeLessThanOrEqual(8200);
    expect(validation.hairpinCount).toBeGreaterThanOrEqual(10);
    expect(validation.hairpinCount).toBeLessThanOrEqual(15);
    expect(validation.maxGradePercent).toBeLessThanOrEqual(13.5);
    expect(validation.minNonAdjacentSpacingM).toBeGreaterThanOrEqual(35);

    expect(roadPathA.totalLength).toBe(roadPathB.totalLength);
    expect(roadPathA.samples[120]).toEqual(roadPathB.samples[120]);

    // Checkpoints ordered monotonically from Base Camp to Alpine Summit
    expect(roadPathA.checkpoints.length).toBe(4);
    for (let i = 1; i < roadPathA.checkpoints.length; i++) {
      expect(roadPathA.checkpoints[i]!.distance).toBeGreaterThan(
        roadPathA.checkpoints[i - 1]!.distance,
      );
    }
    expect(roadPathA.chunks.length).toBeGreaterThanOrEqual(14);
  });

  it('integrates seamlessly into HeightmapGenerator without grass poke-through or floating gaps', () => {
    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const integration = new RoadTerrainIntegration(roadPath);
    const heightmap = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG, integration);
    const sampler = new RoadSampler(roadPath);

    for (let d = 0; d <= roadPath.totalLength; d += 120) {
      const sample = sampler.getSampleAt(d);
      const terrainY = heightmap.sampleHeight(sample.x, sample.z);
      expect(Math.abs(terrainY - sample.y)).toBeLessThan(0.05);
      expect(sample.surfaceY - terrainY).toBeCloseTo(DEFAULT_ROAD_CONFIG.surfaceOffsetY, 2);

      const shoulderOffset = DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + 0.8;
      const rightTerrainY = heightmap.sampleHeight(
        sample.x + sample.rx * shoulderOffset,
        sample.z + sample.rz * shoulderOffset,
      );
      expect(Math.abs(rightTerrainY - sample.y)).toBeLessThan(0.15);
    }

    const pos = sampler.getRoadPositionAt(24);
    const dir = sampler.getRoadDirectionAt(24);
    expect(dir.length()).toBeCloseTo(1, 4);
    expect(sampler.isOnRoad(pos.x, pos.z)).toBe(true);
    expect(sampler.getRouteLength()).toBe(roadPath.totalLength);
    expect(sampler.getRoadWidthAt(24)).toBeCloseTo(DEFAULT_ROAD_CONFIG.roadWidth, 3);
    expect(sampler.getRoadSlopeAt(0)).toBeCloseTo(0, 1);

    const nearest = sampler.getNearestRoadPoint(new THREE.Vector3(pos.x + 2.0, pos.y, pos.z));
    expect(nearest.absLateralDist).toBeLessThan(2.5);
  });

  it('builds finite chunked 3D road meshes with upward +Y CCW winding, seamless chunk joins, markings, and instanced barriers', async () => {
    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const heightmap = new HeightmapGenerator(
      DEFAULT_TERRAIN_CONFIG,
      new RoadTerrainIntegration(roadPath),
    );
    const terrainSampler = new TerrainSampler(heightmap);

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
    expect(chunks.length).toBe(roadPath.chunks.length);

    let totalTriangles = 0;
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const triNormal = new THREE.Vector3();

    for (let c = 0; c < chunks.length; c++) {
      const built = chunks[c]!;
      const posAttr = built.asphaltMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const normAttr = built.asphaltMesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const uvAttr = built.asphaltMesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      const indexAttr = built.asphaltMesh.geometry.getIndex()!;

      expect(posAttr.count).toBeGreaterThan(20);
      expect(indexAttr.count).toBeGreaterThan(20);
      totalTriangles += indexAttr.count / 3;

      for (let k = 0; k < posAttr.count * 3; k++) {
        expect(Number.isFinite((posAttr.array as Float32Array)[k]!)).toBe(true);
        expect(Number.isFinite((normAttr.array as Float32Array)[k]!)).toBe(true);
      }
      for (let k = 0; k < uvAttr.count * 2; k++) {
        expect(Number.isFinite((uvAttr.array as Float32Array)[k]!)).toBe(true);
      }

      // Verify upward CCW winding directly from index triangles
      let nySum = 0;
      const triCount = indexAttr.count / 3;
      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr.getX(t * 3);
        const i1 = indexAttr.getX(t * 3 + 1);
        const i2 = indexAttr.getX(t * 3 + 2);
        p0.fromBufferAttribute(posAttr, i0);
        p1.fromBufferAttribute(posAttr, i1);
        p2.fromBufferAttribute(posAttr, i2);
        e1.subVectors(p1, p0);
        e2.subVectors(p2, p0);
        triNormal.crossVectors(e1, e2).normalize();
        nySum += triNormal.y;
      }
      expect(nySum / triCount).toBeGreaterThan(0.85);

      // Seamless boundary between consecutive chunks
      if (c > 0) {
        const prevPos = chunks[c - 1]!.asphaltMesh.geometry.getAttribute(
          'position',
        ) as THREE.BufferAttribute;
        const prevCenterIdx = prevPos.count - 3; // center column of last station (5 cols: 0..4, center=2)
        const currCenterIdx = 2; // center column of first station
        const gap = Math.hypot(
          prevPos.getX(prevCenterIdx) - posAttr.getX(currCenterIdx),
          prevPos.getY(prevCenterIdx) - posAttr.getY(currCenterIdx),
          prevPos.getZ(prevCenterIdx) - posAttr.getZ(currCenterIdx),
        );
        expect(gap).toBeLessThan(1e-4);
      }
    }
    expect(totalTriangles).toBeGreaterThan(5000);

    const markings = new RoadMarkings(roadPath, materials, true);
    expect(markings.group.children.length).toBeGreaterThanOrEqual(2);

    const barriers = new RoadBarrierManager(
      roadPath,
      terrainSampler,
      materials,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );
    expect(barriers.group.children.length).toBeGreaterThanOrEqual(2);
    expect(barriers.colliderSpecs.length).toBeGreaterThan(5);

    for (const chunk of chunks) {
      disposeObject3D(chunk.group);
    }
    disposeObject3D(markings.group);
    disposeObject3D(barriers.group);
    materials.dispose();
  });
});
