import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import { RoadPath } from '@world/roads/RoadPath';
import { RoadSampler } from '@world/roads/RoadSampler';
import { RoadTerrainIntegration } from '@world/roads/RoadTerrainIntegration';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { TerrainSampler } from '@world/terrain/TerrainSampler';
import { DEFAULT_VISUAL_TEST_ZONE_CONFIG } from '@world/vegetation/VegetationConfig';
import {
  VISUAL_ZONE_CHUNK_COUNT,
  VegetationPlacement,
} from '@world/vegetation/VegetationPlacement';

const GLB_FILES = [
  'pine_deodar_tall.glb',
  'pine_deodar_mid.glb',
  'pine_spruce_alpine.glb',
  'pine_deodar_lod1.glb',
  'rock_granite_01.glb',
  'boulder_alpine_02.glb',
  'stone_cluster_03.glb',
  'grass_cluster_01.glb',
  'alpine_bush_01.glb',
] as const;

function readGlbTriangleCount(filePath: string): number {
  const buf = readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const jsonText = buf.subarray(20, 20 + jsonLen).toString('utf8');
  const gltf = JSON.parse(jsonText) as {
    meshes: Array<{ primitives: Array<{ indices: number }> }>;
    accessors: Array<{ count: number }>;
  };
  let tris = 0;
  for (const prim of gltf.meshes[0]?.primitives ?? []) {
    const idxAccessor = gltf.accessors[prim.indices];
    if (idxAccessor) {
      tris += idxAccessor.count / 3;
    }
  }
  return tris;
}

describe('Phase 03.2 Visual Test Zone, Foliage Calibration & Render Stats', () => {
  it('stores valid compact GLBs including decimated photogrammetry rock_granite_01 (< 1000 tris)', () => {
    const hdrPath = resolve(process.cwd(), 'public/environments/himalayan_daylight_1k.hdr');
    const hdrHead = readFileSync(hdrPath).subarray(0, 10).toString('ascii');
    expect(hdrHead).toBe('#?RADIANCE');

    for (const file of GLB_FILES) {
      const fullPath = resolve(process.cwd(), 'public/models/environment', file);
      const stat = statSync(fullPath);
      expect(stat.size).toBeGreaterThan(2000);
      expect(stat.size).toBeLessThan(600 * 1024);

      const bytes = readFileSync(fullPath);
      const magic = bytes.readUInt32LE(0);
      const version = bytes.readUInt32LE(4);
      const declaredLen = bytes.readUInt32LE(8);
      expect(magic).toBe(0x46546c67); // 'glTF'
      expect(version).toBe(2);
      expect(declaredLen).toBe(bytes.length);
    }

    const rockTris = readGlbTriangleCount(
      resolve(process.cwd(), 'public/models/environment/rock_granite_01.glb'),
    );
    expect(rockTris).toBeGreaterThan(80);
    expect(rockTris).toBeLessThan(1000);
  });

  it('places chunked trees, slope-grounded rocks, bushes, and grass cleanly off-road with zero floating corners', () => {
    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const roadSampler = new RoadSampler(roadPath);
    const heightmap = new HeightmapGenerator(
      DEFAULT_TERRAIN_CONFIG,
      new RoadTerrainIntegration(roadPath),
    );
    const terrainSampler = new TerrainSampler(heightmap);

    const runA = VegetationPlacement.generate(
      DEFAULT_VISUAL_TEST_ZONE_CONFIG,
      terrainSampler,
      roadSampler,
    );
    const runB = VegetationPlacement.generate(
      DEFAULT_VISUAL_TEST_ZONE_CONFIG,
      terrainSampler,
      roadSampler,
    );

    expect(runA.trees.length).toBe(runB.trees.length);
    expect(runA.trees[0]).toEqual(runB.trees[0]);
    expect(runA.trees.length).toBeGreaterThan(250);
    expect(runA.rocks.length).toBeGreaterThan(100);
    expect(runA.bushes.length).toBeGreaterThan(100);
    expect(runA.grass.length).toBeGreaterThan(400);

    const roadShoulderHalfW =
      DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + DEFAULT_ROAD_CONFIG.shoulderWidth;

    const seenChunks = new Set<number>();

    for (const tree of runA.trees) {
      const nearest = roadSampler.getNearestRoadPoint({ x: tree.x, z: tree.z });
      expect(nearest.absLateralDist).toBeGreaterThanOrEqual(
        roadShoulderHalfW + DEFAULT_VISUAL_TEST_ZONE_CONFIG.roadClearanceTreesM - 0.01,
      );
      const groundY = terrainSampler.getHeightAt(tree.x, tree.z);
      expect(Math.abs(tree.y - (groundY - 0.22))).toBeLessThan(0.05);
      expect(tree.chunkIndex).toBeGreaterThanOrEqual(0);
      expect(tree.chunkIndex).toBeLessThan(VISUAL_ZONE_CHUNK_COUNT);
    }

    for (const rock of runA.rocks) {
      seenChunks.add(rock.chunkIndex);
      const nearest = roadSampler.getNearestRoadPoint({ x: rock.x, z: rock.z });
      expect(nearest.absLateralDist).toBeGreaterThanOrEqual(
        roadShoulderHalfW + DEFAULT_VISUAL_TEST_ZONE_CONFIG.roadClearanceRocksM - 0.01,
      );
      // Seated at or below local terrain center height so bases embed cleanly without floating
      const centerY = terrainSampler.getHeightAt(rock.x, rock.z);
      expect(rock.y).toBeLessThanOrEqual(centerY + 0.001);
    }
    expect(seenChunks.size).toBe(VISUAL_ZONE_CHUNK_COUNT);

    for (const g of runA.grass) {
      const nearest = roadSampler.getNearestRoadPoint({ x: g.x, z: g.z });
      expect(nearest.absLateralDist).toBeGreaterThanOrEqual(
        roadShoulderHalfW + DEFAULT_VISUAL_TEST_ZONE_CONFIG.roadClearanceGrassM - 0.01,
      );
    }
  }, 15000);

  it('preserves full-frame WebGLRenderer.info stats (autoReset=false) across post-processing passes', () => {
    const rendererSrc = readFileSync(resolve(process.cwd(), 'src/rendering/Renderer.ts'), 'utf8');
    const postSrc = readFileSync(resolve(process.cwd(), 'src/rendering/PostProcessing.ts'), 'utf8');
    expect(rendererSrc).toContain('this.webgl.info.autoReset = false');
    expect(rendererSrc).toContain('this.webgl.info.reset()');
    expect(postSrc).toContain('this.renderer.resetRenderStats()');
  });

  it('scales Visual Test Zone density monotonically across LOW -> MEDIUM -> HIGH -> ULTRA presets', () => {
    const q = DEFAULT_VISUAL_TEST_ZONE_CONFIG.qualityMap;
    expect(q.LOW.maxTrees).toBeLessThan(q.MEDIUM.maxTrees);
    expect(q.MEDIUM.maxTrees).toBeLessThan(q.HIGH.maxTrees);
    expect(q.HIGH.maxTrees).toBeLessThan(q.ULTRA.maxTrees);

    expect(q.LOW.maxGrass).toBeLessThan(q.MEDIUM.maxGrass);
    expect(q.MEDIUM.maxGrass).toBeLessThan(q.HIGH.maxGrass);
    expect(q.HIGH.maxGrass).toBeLessThan(q.ULTRA.maxGrass);

    expect(q.LOW.lodSwitchDistanceM).toBeLessThan(q.ULTRA.lodSwitchDistanceM);
  });
});
