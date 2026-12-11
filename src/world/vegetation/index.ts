export interface FoliageZone {
  id: string;
  minElevation: number;
  maxElevation: number;
  maxSlopeDeg: number;
  densityPerSqKm: number;
}

export interface InstancedPropSpec {
  id: string;
  assetUrl: string;
  maxInstances: number;
  cullDistance: number;
}

export interface IVegetationSystem {
  populateChunk(chunkX: number, chunkZ: number, zones: FoliageZone[]): Promise<void>;
  clearChunk(chunkX: number, chunkZ: number): void;
  dispose(): void;
}

export { DEFAULT_VISUAL_TEST_ZONE_CONFIG } from './VegetationConfig';
export { VegetationPlacement } from './VegetationPlacement';
export { VegetationAssetLoader } from './VegetationAssetLoader';
export { VisualTestZoneManager } from './VisualTestZoneManager';
export type * from './VegetationTypes';
