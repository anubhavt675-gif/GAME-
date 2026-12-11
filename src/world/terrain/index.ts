import type {
  HeightfieldSample,
  TerrainChunkRequest,
  TerrainChunkResult,
  WorldBounds,
} from '@/types/world';

export interface TerrainConfig {
  seed: number;
  chunkWorldSize: number;
  chunkResolution: number;
  maxElevationMeters: number;
  bounds?: WorldBounds;
}

/**
 * Abstraction shared between Phase 02 procedural Himalayan simplex terrain
 * and future real-world DEM/geospatial heightmap providers.
 */
export interface ITerrainProvider {
  readonly id: string;
  init(config: TerrainConfig): Promise<void>;
  getChunk(request: TerrainChunkRequest): Promise<TerrainChunkResult>;
  sampleHeightAt(worldX: number, worldZ: number): HeightfieldSample;
  dispose(): void;
}

export * from './TerrainTypes';
export * from './TerrainConfig';
export * from './HeightmapGenerator';
export * from './TerrainLOD';
export * from './TerrainChunk';
export * from './TerrainCollision';
export * from './TerrainSampler';
export * from './TerrainMaterial';
export * from './TerrainGenerator';
export * from './TerrainChunkManager';
export * from './DistantMountainRing';
export * from './TerrainManager';
