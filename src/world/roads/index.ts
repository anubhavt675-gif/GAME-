export type RoadSurfaceType = 'asphalt' | 'gravel' | 'dirt' | 'bridge_deck';

export interface RoadControlPoint {
  x: number;
  y: number;
  z: number;
  width: number;
  bankingRad: number;
}

export interface RoadSegment {
  id: string;
  surface: RoadSurfaceType;
  points: RoadControlPoint[];
}

export interface IRoadNetwork {
  buildSegments(segments: RoadSegment[]): Promise<void>;
  getSurfaceAt(worldX: number, worldZ: number): RoadSurfaceType | null;
  dispose(): void;
}

export { DEFAULT_ROAD_CONFIG } from './RoadConfig';
export { RoadPath } from './RoadPath';
export { RoadSampler } from './RoadSampler';
export { RoadTerrainIntegration, getDefaultRoadIntegration } from './RoadTerrainIntegration';
export { RoadMaterial } from './RoadMaterial';
export { RoadMeshBuilder } from './RoadMesh';
export { RoadMarkings } from './RoadMarkings';
export { RoadBarrierManager } from './RoadBarrierManager';
export { RoadCollision } from './RoadCollision';
export { RoadGenerator } from './RoadGenerator';
export { RoadManager } from './RoadManager';
export type * from './RoadTypes';
