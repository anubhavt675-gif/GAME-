export interface TerrainChunkRequest {
  chunkX: number;
  chunkZ: number;
  resolution: number;
  worldSize: number;
  seed: number;
  elevationScale: number;
}

export interface TerrainChunkResult {
  chunkX: number;
  chunkZ: number;
  resolution: number;
  worldSize: number;
  heights: Float32Array;
  minHeight: number;
  maxHeight: number;
}

export interface HeightfieldSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
