import type { VisualTestZoneConfig } from './VegetationTypes';

export const DEFAULT_VISUAL_TEST_ZONE_CONFIG: VisualTestZoneConfig = {
  seed: 20260714,
  roadStartM: 0,
  roadEndM: 560,
  lateralRadiusM: 225,
  // Extra clearance beyond asphalt + gravel shoulder half-width (~5.5 m)
  roadClearanceTreesM: 4.5,
  roadClearanceRocksM: 1.6,
  roadClearanceGrassM: 0.35,

  qualityMap: {
    LOW: {
      maxTrees: 120,
      maxRocks: 65,
      maxBushes: 75,
      maxGrass: 180,
      lodSwitchDistanceM: 120,
      treeCastShadow: false,
      rockCastShadow: false,
    },
    MEDIUM: {
      maxTrees: 260,
      maxRocks: 130,
      maxBushes: 150,
      maxGrass: 440,
      lodSwitchDistanceM: 165,
      treeCastShadow: true,
      rockCastShadow: true,
    },
    HIGH: {
      maxTrees: 400,
      maxRocks: 185,
      maxBushes: 220,
      maxGrass: 740,
      lodSwitchDistanceM: 195,
      treeCastShadow: true,
      rockCastShadow: true,
    },
    ULTRA: {
      maxTrees: 540,
      maxRocks: 230,
      maxBushes: 270,
      maxGrass: 960,
      lodSwitchDistanceM: 235,
      treeCastShadow: true,
      rockCastShadow: true,
    },
  },
};
