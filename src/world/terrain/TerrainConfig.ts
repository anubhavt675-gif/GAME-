import type { TerrainWorldConfig } from './TerrainTypes';

export const DEFAULT_TERRAIN_CONFIG: TerrainWorldConfig = {
  worldSize: 4096,
  chunkSize: 256,
  seed: 20260714,
  minElevation: 0,
  maxElevation: 800,

  baseCamp: {
    name: 'Himalayan Valley Base Camp',
    x: 0,
    z: 0,
    flatRadius: 68,
    blendRadius: 260,
    targetElevation: 76,
  },

  summit: {
    name: 'High Alpine Shoulder',
    x: 920,
    z: -1280,
    flatRadius: 52,
    blendRadius: 240,
    targetElevation: 485,
  },

  // Natural valley-to-ridge route waypoints reserved for Phase 03 road alignment
  // (No narrow canyon trench carved into terrain in Phase 02.1)
  corridorPoints: [
    { x: 0, z: 0, elevation: 76 },
    { x: -110, z: -260, elevation: 86 },
    { x: -170, z: -560, elevation: 112 },
    { x: 40, z: -840, elevation: 168 },
    { x: 360, z: -980, elevation: 245 },
    { x: 650, z: -1080, elevation: 332 },
    { x: 760, z: -1240, elevation: 416 },
    { x: 920, z: -1280, elevation: 485 },
  ],

  corridorHalfWidth: 16,
  corridorBlendWidth: 0,

  // Broad Himalayan-scale spatial frequencies (1.2 - 2.2 km mountain massifs, natural foothill slopes)
  noise: {
    warpFrequency: 0.00032,
    warpStrength: 245,
    continentFrequency: 0.00024,
    ridgeFrequency: 0.00048,
    ridgeOctaves: 5,
    valleyFrequency: 0.00034,
    detailFrequency: 0.0042,
    gullyFrequency: 0.0022,
    continentAmplitude: 185,
    ridgeAmplitude: 470,
    valleyDepth: 75,
    detailAmplitude: 14,
    gullyAmplitude: 24,
  },

  // Quality presets modify rendering resolution & viewing distance ONLY — never world shape.
  qualityMap: {
    LOW: {
      viewRadiusChunks: 3,
      colliderRadiusChunks: 1,
      lodSegments: [24, 12, 8],
      lodDistances: [280, 620, 1150],
      collisionSegments: 32,
      enableTriplanar: false,
      enableNormalMaps: false,
      skirtDepth: 12,
      maxConcurrentJobs: 1,
    },
    MEDIUM: {
      viewRadiusChunks: 4,
      colliderRadiusChunks: 1,
      lodSegments: [48, 24, 12, 8],
      lodDistances: [300, 680, 1150, 1750],
      collisionSegments: 48,
      enableTriplanar: true,
      enableNormalMaps: true,
      skirtDepth: 12,
      maxConcurrentJobs: 2,
    },
    HIGH: {
      viewRadiusChunks: 5,
      colliderRadiusChunks: 2,
      lodSegments: [64, 32, 16, 8],
      lodDistances: [360, 760, 1320, 1950],
      collisionSegments: 64,
      enableTriplanar: true,
      enableNormalMaps: true,
      skirtDepth: 14,
      maxConcurrentJobs: 2,
    },
    ULTRA: {
      viewRadiusChunks: 5,
      colliderRadiusChunks: 2,
      lodSegments: [80, 40, 20, 10],
      lodDistances: [380, 860, 1480, 2150],
      collisionSegments: 64,
      enableTriplanar: true,
      enableNormalMaps: true,
      skirtDepth: 14,
      maxConcurrentJobs: 3,
    },
  },
};
