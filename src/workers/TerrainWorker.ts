import * as Comlink from 'comlink';
import { createNoise2D } from 'simplex-noise';
import type { TerrainChunkRequest, TerrainChunkResult } from '@/types/world';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import type {
  TerrainChunkGeometryData,
  TerrainChunkJobRequest,
  TerrainWorldConfig,
} from '@world/terrain/TerrainTypes';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedGenerator: HeightmapGenerator = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);

const terrainWorkerApi = {
  ping(): { ok: boolean; engine: string } {
    return { ok: true, engine: 'simplex-noise-worker-v2' };
  },

  configure(config: TerrainWorldConfig): void {
    cachedGenerator = new HeightmapGenerator(config);
  },

  generateTerrainChunk(req: TerrainChunkJobRequest): TerrainChunkGeometryData {
    const data = cachedGenerator.buildChunkMeshData(
      req.chunkX,
      req.chunkZ,
      req.lodLevel,
      req.segments,
      req.skirtDepth,
      req.collisionSegments,
    );

    return Comlink.transfer(data, [
      data.positions.buffer,
      data.normals.buffer,
      data.uvs.buffer,
      data.indices.buffer,
      data.collisionHeights.buffer,
    ]);
  },

  generateHeightChunk(request: TerrainChunkRequest): TerrainChunkResult {
    const { chunkX, chunkZ, resolution, worldSize, seed, elevationScale } = request;
    const prng = mulberry32(seed);
    const noise2D = createNoise2D(prng);

    const sampleCount = resolution * resolution;
    const heights = new Float32Array(sampleCount);

    let minHeight = Number.POSITIVE_INFINITY;
    let maxHeight = Number.NEGATIVE_INFINITY;

    const baseX = chunkX * worldSize;
    const baseZ = chunkZ * worldSize;
    const step = resolution > 1 ? worldSize / (resolution - 1) : worldSize;

    for (let z = 0; z < resolution; z++) {
      const worldZ = baseZ + z * step;
      for (let x = 0; x < resolution; x++) {
        const worldX = baseX + x * step;

        let amplitude = 1.0;
        let frequency = 0.0025;
        let value = 0;
        let weightSum = 0;

        for (let octave = 0; octave < 4; octave++) {
          const n = noise2D(worldX * frequency, worldZ * frequency);
          const ridge = 1 - Math.abs(n);
          value += ridge * ridge * amplitude;
          weightSum += amplitude;
          amplitude *= 0.5;
          frequency *= 2.05;
        }

        const height = (value / weightSum) * elevationScale;
        heights[z * resolution + x] = height;
        if (height < minHeight) minHeight = height;
        if (height > maxHeight) maxHeight = height;
      }
    }

    const result: TerrainChunkResult = {
      chunkX,
      chunkZ,
      resolution,
      worldSize,
      heights,
      minHeight,
      maxHeight,
    };

    return Comlink.transfer(result, [heights.buffer]);
  },
};

export type TerrainWorkerApi = typeof terrainWorkerApi;

Comlink.expose(terrainWorkerApi);
