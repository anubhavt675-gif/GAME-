import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DistantMountainRing } from '@world/terrain/DistantMountainRing';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { TerrainChunk } from '@world/terrain/TerrainChunk';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import { MAX_CUSTOM_TERRAIN_SAMPLERS, injectTerrainShader } from '@world/terrain/TerrainMaterial';

describe('Phase 02.2 Terrain Shader Budget, Winding & Grounding', () => {
  it('stays strictly within 8 custom fragment samplers (<= 16 WebGL2 limit with shadow maps)', () => {
    const baseVert = THREE.ShaderLib.standard.vertexShader;
    const baseFrag = THREE.ShaderLib.standard.fragmentShader;

    const patched = injectTerrainShader(baseVert, baseFrag);

    expect(patched.vertexShader).toContain('varying vec3 vTerrainWorldPos;');
    expect(patched.vertexShader).toContain('vTerrainWorldNormal = normalize');
    expect(patched.fragmentShader).toContain('uniform sampler2D uRoughnessPack;');
    expect(patched.fragmentShader).toContain('vec3 alpineHazeCol');

    const customTerrainSamplers =
      patched.fragmentShader.match(/uniform\s+sampler2D\s+u[A-Z]\w+\s*;/g) ?? [];
    expect(customTerrainSamplers.length).toBe(MAX_CUSTOM_TERRAIN_SAMPLERS);
    expect(customTerrainSamplers.length).toBeLessThanOrEqual(8);

    const allDeclaredSamplers =
      patched.fragmentShader.match(/uniform\s+sampler2D\s+\w+\s*;/g) ?? [];
    expect(allDeclaredSamplers.length).toBeLessThanOrEqual(14);
  });

  it('produces upward-facing (+Y) CCW surface triangles, finite coordinates, and valid chunk bounds', () => {
    const gen = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);
    const segments = 24;
    const data = gen.buildChunkMeshData(1, -2, 0, segments, 12, 24);

    // Every vertex must be finite and have upward-pointing normal (ny > 0)
    const dim = segments + 1;
    const gridVertCount = dim * dim;
    for (let i = 0; i < gridVertCount; i++) {
      const p3 = i * 3;
      expect(Number.isFinite(data.positions[p3])).toBe(true);
      expect(Number.isFinite(data.positions[p3 + 1])).toBe(true);
      expect(Number.isFinite(data.positions[p3 + 2])).toBe(true);
      expect(data.normals[p3 + 1]).toBeGreaterThan(0);
    }

    // Verify CCW triangle winding produces +Y geometric normal for every surface triangle
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const cross = new THREE.Vector3();

    const surfaceTriangleCount = segments * segments * 2;
    for (let t = 0; t < surfaceTriangleCount; t++) {
      const i0 = data.indices[t * 3]! * 3;
      const i1 = data.indices[t * 3 + 1]! * 3;
      const i2 = data.indices[t * 3 + 2]! * 3;

      a.set(data.positions[i0]!, data.positions[i0 + 1]!, data.positions[i0 + 2]!);
      b.set(data.positions[i1]!, data.positions[i1 + 1]!, data.positions[i1 + 2]!);
      c.set(data.positions[i2]!, data.positions[i2 + 1]!, data.positions[i2 + 2]!);

      ab.subVectors(b, a);
      ac.subVectors(c, a);
      cross.crossVectors(ab, ac);
      expect(cross.y).toBeGreaterThan(0);
    }

    // Verify TerrainChunk mounts valid bounding box & bounding sphere
    const mat = new THREE.MeshStandardMaterial({ color: 0x628044 });
    const chunk = new TerrainChunk('1,-2', 1, -2, DEFAULT_TERRAIN_CONFIG.chunkSize, mat);
    chunk.applyGeometry(data);

    const bbox = chunk.mesh.geometry.boundingBox;
    const bsphere = chunk.mesh.geometry.boundingSphere;
    expect(bbox).not.toBeNull();
    expect(bsphere).not.toBeNull();
    expect(bbox!.max.y).toBeGreaterThan(bbox!.min.y);
    expect(bsphere!.radius).toBeGreaterThan(100);

    chunk.dispose();
    mat.dispose();
  });

  it('grounds DistantMountainRing inner skirt deep below valley floor with zero floating gap', () => {
    const ring = new DistantMountainRing(
      DEFAULT_TERRAIN_CONFIG.seed,
      new THREE.Vector3(0.62, 0.56, 0.54).normalize(),
    );

    const pos = ring.mesh.geometry.getAttribute('position');
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      expect(Number.isFinite(y)).toBe(true);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    expect(minY).toBeLessThanOrEqual(-100);
    expect(maxY).toBeGreaterThan(500);
    ring.dispose();
  });
});
