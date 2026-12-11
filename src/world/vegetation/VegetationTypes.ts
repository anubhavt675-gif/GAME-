import type { QualityPreset } from '@/types/graphics';

export type VegetationSpeciesId =
  | 'pine_deodar_tall'
  | 'pine_deodar_mid'
  | 'pine_spruce_alpine'
  | 'rock_granite_01'
  | 'boulder_alpine_02'
  | 'stone_cluster_03'
  | 'grass_cluster_01'
  | 'alpine_bush_01';

export interface VegetationInstanceTransform {
  species: VegetationSpeciesId;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tintR: number;
  tintG: number;
  tintB: number;
  chunkIndex: number;
  minQualityRank: number;
}

export interface VegetationQualitySettings {
  maxTrees: number;
  maxRocks: number;
  maxBushes: number;
  maxGrass: number;
  lodSwitchDistanceM: number;
  treeCastShadow: boolean;
  rockCastShadow: boolean;
}

export interface VisualTestZoneConfig {
  seed: number;
  roadStartM: number;
  roadEndM: number;
  lateralRadiusM: number;
  roadClearanceTreesM: number;
  roadClearanceRocksM: number;
  roadClearanceGrassM: number;
  qualityMap: Record<QualityPreset, VegetationQualitySettings>;
}

export interface VisualTestZonePlacementData {
  trees: VegetationInstanceTransform[];
  rocks: VegetationInstanceTransform[];
  bushes: VegetationInstanceTransform[];
  grass: VegetationInstanceTransform[];
}

export interface VegetationStats {
  totalInstances: number;
  activeTreesLod0: number;
  activeTreesLod1: number;
  activeRocks: number;
  activeBushes: number;
  activeGrass: number;
  drawCalls: number;
  assetsLoaded: boolean;
}
