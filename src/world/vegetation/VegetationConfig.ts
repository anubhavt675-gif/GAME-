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
      maxTrees: 110,
      maxRocks: 60,
      maxBushes: 70,
      maxGrass: 180,
      lodSwitchDistanceM: 100,
      treeCastShadow: false,
      rockCastShadow: false,
    },
    MEDIUM: {
      maxTrees: 240,
      maxRocks: 120,
      maxBushes: 140,
      maxGrass: 420,
      lodSwitchDistanceM: 135,
      treeCastShadow: true,
      rockCastShadow: true,
    },
    HIGH: {
      maxTrees: 390,
      maxRocks: 175,
      maxBushes: 210,
      maxGrass: 720,
      lodSwitchDistanceM: 165,
      treeCastShadow: true,
      rockCastShadow: true,
    },
    ULTRA: {
      maxTrees: 520,
      maxRocks: 220,
      maxBushes: 260,
      maxGrass: 920,
      lodSwitchDistanceM: 200,
      treeCastShadow: true,
      rockCastShadow: true,
    },
  },
};
