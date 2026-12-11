import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DistantMountainRing } from '@world/terrain/DistantMountainRing';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { TerrainLOD } from '@world/terrain/TerrainLOD';
import { TerrainSampler } from '@world/terrain/TerrainSampler';

describe('Phase 02.1 Procedural Terrain System', () => {
  it('generates deterministic terrain for identical seeds and distinct terrain for different seeds', () => {
    const genA = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const genB = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const genDiff = new HeightmapGenerator({
      ...DEFAULT_TERRAIN_CONFIG,
      seed: 99887766,
    });

    const samplePoints: Array<[number, number]> = [
      [350, -420],
      [-640, 290],
      [910, 540],
      [-1150, -780],
    ];

    let diffCount = 0;
    for (const [x, z] of samplePoints) {
      const ha = genA.sampleHeight(x, z);
      const hb = genB.sampleHeight(x, z);
      const hc = genDiff.sampleHeight(x, z);

      expect(ha).toBe(hb);
      if (Math.abs(ha - hc) > 1.0) {
        diffCount++;
      }
    }
    expect(diffCount).toBeGreaterThanOrEqual(3);
  });

  it('provides a broad open starting valley around Base Camp without artificial steep canyon walls', () => {
    const gen = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const { baseCamp } = DEFAULT_TERRAIN_CONFIG;

    const centerH = gen.sampleHeight(baseCamp.x, baseCamp.z);
    expect(centerH).toBeCloseTo(baseCamp.targetElevation, 1);

    // Check 100x100m+ flat Base Camp surface
    const baseCampOffsets = [
      [-50, 0],
      [50, 0],
      [0, -50],
      [0, 50],
    ] as const;
    for (const [ox, oz] of baseCampOffsets) {
      expect(Math.abs(gen.sampleHeight(baseCamp.x + ox, baseCamp.z + oz) - centerH)).toBeLessThan(
        0.5,
      );
    }

    // Surrounding ring r=70..260m must rise gently (< 26 deg max slope -> no canyon cliff walls)
    let maxNearSlope = 0;
    for (const r of [90, 150, 220, 260]) {
      for (let deg = 0; deg < 360; deg += 30) {
        const rad = (deg * Math.PI) / 180;
        const slope = gen.sampleSlopeDeg(Math.cos(rad) * r, Math.sin(rad) * r);
        if (slope > maxNearSlope) maxNearSlope = slope;
      }
    }
    expect(maxNearSlope).toBeLessThan(26);

    // Clear open valley sightline north of Base Camp (-Z)
    for (const z of [-120, -220, -340]) {
      const valleyH = gen.sampleHeight(0, z);
      expect(valleyH).toBeLessThan(145);
    }
  });

  it('produces realistic elevation distribution with foothills, peaks, valleys, and Summit plateau', () => {
    const gen = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const { summit, minElevation, maxElevation } = DEFAULT_TERRAIN_CONFIG;

    const summitH = gen.sampleHeight(summit.x, summit.z);
    expect(summitH).toBeCloseTo(summit.targetElevation, 1);
    expect(gen.sampleSlopeDeg(summit.x, summit.z)).toBeLessThan(1.0);

    let observedMin = Number.POSITIVE_INFINITY;
    let observedMax = Number.NEGATIVE_INFINITY;
    let totalSamples = 0;
    let steepSamples = 0;
    let mildSlopeSamples = 0;

    for (let z = -1800; z <= 1800; z += 120) {
      for (let x = -1800; x <= 1800; x += 120) {
        const h = gen.sampleHeight(x, z);
        const slope = gen.sampleSlopeDeg(x, z);
        expect(h).toBeGreaterThanOrEqual(minElevation);
        expect(h).toBeLessThanOrEqual(maxElevation);
        if (h < observedMin) observedMin = h;
        if (h > observedMax) observedMax = h;
        if (slope > 28) steepSamples++;
        if (slope < 55) mildSlopeSamples++;
        totalSamples++;
      }
    }

    expect(observedMin).toBeLessThan(110);
    expect(observedMax).toBeGreaterThan(450);
    expect(steepSamples).toBeGreaterThan(0);
    // Over 92% of sampled terrain avoids unnatural >55 deg walls
    expect(mildSlopeSamples / totalSamples).toBeGreaterThan(0.92);
  });

  it('maintains zero height or normal seams across adjacent chunk edges', () => {
    const gen = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const segments = 32;
    const dim = segments + 1;

    const chunkLeft = gen.buildChunkMeshData(0, 0, 0, segments, 12, 32);
    const chunkRight = gen.buildChunkMeshData(1, 0, 0, segments, 12, 32);

    for (let iz = 0; iz < dim; iz++) {
      const idxL = (iz * dim + segments) * 3;
      const idxR = (iz * dim + 0) * 3;

      const yL = chunkLeft.positions[idxL + 1]!;
      const yR = chunkRight.positions[idxR + 1]!;
      expect(Math.abs(yL - yR)).toBeLessThan(1e-5);

      const nxL = chunkLeft.normals[idxL]!;
      const nyL = chunkLeft.normals[idxL + 1]!;
      const nzL = chunkLeft.normals[idxL + 2]!;
      const nxR = chunkRight.normals[idxR]!;
      const nyR = chunkRight.normals[idxR + 1]!;
      const nzR = chunkRight.normals[idxR + 2]!;

      expect(Math.abs(nxL - nxR)).toBeLessThan(1e-5);
      expect(Math.abs(nyL - nyR)).toBeLessThan(1e-5);
      expect(Math.abs(nzL - nzR)).toBeLessThan(1e-5);
    }
  });

  it('TerrainSampler, TerrainLOD, and DistantMountainRing operate cleanly', () => {
    const gen = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const sampler = new TerrainSampler(gen, (cx, cz) => cx === 0 && cz === 0);

    expect(sampler.isTerrainLoaded(15, -20)).toBe(true);
    expect(sampler.isTerrainLoaded(800, -800)).toBe(false);

    const normal = sampler.getNormalAt(420, -310, new THREE.Vector3());
    expect(normal.length()).toBeCloseTo(1.0, 4);

    const slope = sampler.getSlopeAt(420, -310);
    expect(slope).toBeGreaterThanOrEqual(0);
    expect(slope).toBeLessThanOrEqual(90);
    expect(sampler.getSurfaceTypeAt(0, 0)).toBe('corridor');

    const lod = new TerrainLOD();
    const high = DEFAULT_TERRAIN_CONFIG.qualityMap.HIGH;
    expect(lod.selectLOD(80, high).lodLevel).toBe(0);
    expect(lod.selectLOD(550, high).lodLevel).toBe(1);
    expect(lod.selectLOD(1600, high).lodLevel).toBe(3);
    expect(lod.selectLOD(370, high, 0).lodLevel).toBe(0);

    const ring = new DistantMountainRing(
      DEFAULT_TERRAIN_CONFIG.seed,
      new THREE.Vector3(0.62, 0.56, 0.54).normalize(),
    );
    const posAttr = ring.mesh.geometry.getAttribute('position');
    expect(posAttr.count).toBeGreaterThan(2000);
    ring.setWireframe(true);
    ring.dispose();
  });
});
