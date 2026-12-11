export type SurfaceType = 'grass' | 'dry_grass' | 'soil' | 'dirt' | 'rock' | 'snow' | 'corridor';

export interface TerrainQualitySettings {
  viewRadiusChunks: number;
  colliderRadiusChunks: number;
  lodSegments: number[];
  lodDistances: number[];
  collisionSegments: number;
  enableTriplanar: boolean;
  enableNormalMaps: boolean;
  skirtDepth: number;
  maxConcurrentJobs: number;
}

export interface TerrainAnchorZone {
  name: string;
  x: number;
  z: number;
  flatRadius: number;
  blendRadius: number;
  targetElevation: number;
}

export interface RoadCorridorPoint {
  x: number;
  z: number;
  elevation: number;
}

export interface TerrainNoiseConfig {
  warpFrequency: number;
  warpStrength: number;
  continentFrequency: number;
  ridgeFrequency: number;
  ridgeOctaves: number;
  valleyFrequency: number;
  detailFrequency: number;
  gullyFrequency: number;
  ridgeAmplitude: number;
  continentAmplitude: number;
  valleyDepth: number;
  detailAmplitude: number;
  gullyAmplitude: number;
}

export interface TerrainWorldConfig {
  worldSize: number;
  chunkSize: number;
  seed: number;
  minElevation: number;
  maxElevation: number;
  baseCamp: TerrainAnchorZone;
  summit: TerrainAnchorZone;
  corridorPoints: RoadCorridorPoint[];
  corridorHalfWidth: number;
  corridorBlendWidth: number;
  noise: TerrainNoiseConfig;
  qualityMap: Record<'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA', TerrainQualitySettings>;
}

export interface TerrainChunkJobRequest {
  chunkX: number;
  chunkZ: number;
  lodLevel: number;
  segments: number;
  skirtDepth: number;
  collisionSegments: number;
}

export interface TerrainChunkGeometryData {
  chunkX: number;
  chunkZ: number;
  lodLevel: number;
  segments: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  collisionSegments: number;
  collisionHeights: Float32Array;
  minY: number;
  maxY: number;
}

export interface TerrainStats {
  loadedChunks: number;
  pendingJobs: number;
  activeColliders: number;
  cachedChunks: number;
  seed: number;
  currentElevation: number;
  currentSlopeDeg: number;
  currentSurfaceType: SurfaceType;
}
