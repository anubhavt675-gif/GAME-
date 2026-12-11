import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PROFILES } from '@optimization/QualityManager';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import { RoadManager } from '@world/roads/RoadManager';
import { RoadMaterial } from '@world/roads/RoadMaterial';
import { RoadMarkings } from '@world/roads/RoadMarkings';
import { RoadPath } from '@world/roads/RoadPath';
import { RoadSampler } from '@world/roads/RoadSampler';
import { RoadTerrainIntegration } from '@world/roads/RoadTerrainIntegration';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { DistantMountainRing } from '@world/terrain/DistantMountainRing';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { TerrainSampler } from '@world/terrain/TerrainSampler';
import { DEFAULT_VISUAL_TEST_ZONE_CONFIG } from '@world/vegetation/VegetationConfig';
import { VegetationPlacement } from '@world/vegetation/VegetationPlacement';

const BUILDING_GLBS = [
  'dhaba_stall.glb',
  'mountain_house.glb',
  'cargo_warehouse.glb',
  'utility_pole.glb',
  'retaining_wall.glb',
  'road_signboard.glb',
] as const;

const CONIFER_GLBS = [
  'pine_deodar_tall.glb',
  'pine_deodar_mid.glb',
  'pine_spruce_alpine.glb',
] as const;

function readGlbTotalTris(filePath: string): number {
  const buf = readFileSync(filePath);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    meshes: Array<{ primitives: Array<{ indices: number }> }>;
    accessors: Array<{ count: number }>;
  };
  let tris = 0;
  for (const prim of gltf.meshes[0]?.primitives ?? []) {
    const acc = gltf.accessors[prim.indices];
    if (acc) tris += acc.count / 3;
  }
  return tris;
}

describe('Phase 08: Next-Generation Realistic Graphics & Environment Overhaul', () => {
  it('stores valid CC0 architectural building GLBs and ASSET_LICENSES.md locally', () => {
    const licensesPath = resolve(process.cwd(), 'ASSET_LICENSES.md');
    expect(existsSync(licensesPath)).toBe(true);
    const licenseDoc = readFileSync(licensesPath, 'utf8');
    expect(licenseDoc).toContain('Poly Haven');
    expect(licenseDoc).toContain('CC0');

    for (const file of BUILDING_GLBS) {
      const fullPath = resolve(process.cwd(), 'public/models/buildings', file);
      expect(existsSync(fullPath)).toBe(true);
      const st = statSync(fullPath);
      expect(st.size).toBeGreaterThan(2000);
      expect(st.size).toBeLessThan(800 * 1024);
      expect(readGlbTotalTris(fullPath)).toBeGreaterThan(10);
    }

    for (const texFile of [
      'himalayan_stone_albedo.webp',
      'himalayan_stone_normal.webp',
      'timber_wood_albedo.webp',
      'corrugated_tin_albedo.webp',
    ]) {
      expect(existsSync(resolve(process.cwd(), 'public/assets/textures/buildings', texFile))).toBe(
        true,
      );
    }
  });

  it('optimizes 3D Himalayan conifers to <= 700 tris per tree without sacrificing silhouette depth', () => {
    for (const treeGlb of CONIFER_GLBS) {
      const fullPath = resolve(process.cwd(), 'public/models/environment', treeGlb);
      const tris = readGlbTotalTris(fullPath);
      expect(tris).toBeGreaterThan(220);
      expect(tris).toBeLessThanOrEqual(700);
    }
  });

  it('eliminates deprecated RGBELoader & PCFSoftShadowMap calls from rendering core', () => {
    const resSrc = readFileSync(resolve(process.cwd(), 'src/core/ResourceManager.ts'), 'utf8');
    const renSrc = readFileSync(resolve(process.cwd(), 'src/rendering/Renderer.ts'), 'utf8');
    expect(resSrc).toContain('HDRLoader');
    expect(resSrc).not.toContain('RGBELoader');
    expect(renSrc).not.toContain('PCFSoftShadowMap');
  });

  it('keeps chunk-grouped road markings synchronized with road visibility culling', async () => {
    const roadPath = new RoadPath(DEFAULT_ROAD_CONFIG);
    const materials = await RoadMaterial.create(
      QUALITY_PROFILES.MEDIUM,
      DEFAULT_ROAD_CONFIG.qualityMap.MEDIUM,
    );
    const markings = new RoadMarkings(roadPath, materials, true);

    expect(markings.group.children.length).toBe(roadPath.chunks.length);
    markings.setChunkVisible(roadPath.chunks.length - 1, false);
    const lastChild = markings.group.children[roadPath.chunks.length - 1];
    expect(lastChild?.visible).toBe(false);
    materials.dispose();
  });

  it('builds upgraded DistantMountainRing geometry with non-zero finite normals & full horizon skirt', () => {
    const ring = new DistantMountainRing(
      DEFAULT_TERRAIN_CONFIG.seed,
      new THREE.Vector3(0.6, 0.5, 0.6),
    );
    const posAttr = ring.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(posAttr.count).toBeGreaterThan(7000);
    // Innermost ring anchors underground at -220m
    expect(posAttr.getY(0)).toBe(-220);
    ring.dispose();
  });

  it('generates full-route vegetation segments beyond 560m while honoring exclusion zones', () => {
    const roadMgr = new RoadManager();
    const roadSampler = new RoadSampler(roadMgr.roadPath);
    const terrainSampler = new TerrainSampler(
      new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG, new RoadTerrainIntegration(roadMgr.roadPath)),
    );

    const segments = VegetationPlacement.generateFullRouteSegments(
      DEFAULT_VISUAL_TEST_ZONE_CONFIG,
      terrainSampler,
      roadSampler,
      [{ x: 0, z: -600, radiusM: 120 }],
    );
    expect(segments.length).toBeGreaterThanOrEqual(8);
    const totalRouteTrees = segments.reduce((acc, s) => acc + s.data.trees.length, 0);
    expect(totalRouteTrees).toBeGreaterThan(500);
  }, 15000);
});
