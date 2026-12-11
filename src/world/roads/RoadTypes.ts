import type { QualityPreset } from '@/types/graphics';

export interface RoadWaypoint {
  x: number;
  y: number;
  z: number;
  width?: number;
  bankingRad?: number;
  isHairpinApex?: boolean;
  label?: string;
}

export interface RoadSample {
  distance: number;
  x: number;
  y: number;
  z: number;
  surfaceY: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  ry: number;
  rz: number;
  nx: number;
  ny: number;
  nz: number;
  width: number;
  slopeRad: number;
  slopeGrade: number;
  curvature: number;
  isCurve: boolean;
  isHairpin: boolean;
  segmentIndex: number;
}

export interface RoadHairpinInfo {
  index: number;
  startDistance: number;
  apexDistance: number;
  endDistance: number;
  x: number;
  y: number;
  z: number;
  turnAngleDeg: number;
  direction: 'left' | 'right';
}

export type RoadCheckpointKind = 'start' | 'intermediate' | 'summit';

export interface RoadCheckpointConfig {
  id: string;
  name: string;
  normalizedProgress: number;
  kind: RoadCheckpointKind;
}

export interface RoadCheckpoint {
  id: string;
  name: string;
  distance: number;
  position: [number, number, number];
  elevationM: number;
  kind: RoadCheckpointKind;
}

export interface RoadNearestQueryResult {
  distance: number;
  lateralOffset: number;
  absLateralDist: number;
  x: number;
  y: number;
  surfaceY: number;
  z: number;
  segmentIndex: number;
  sample: RoadSample;
}

export interface RoadQualitySettings {
  colliderRadiusM: number;
  enableNormalMaps: boolean;
  enableBarriers: boolean;
  barrierStepM: number;
  enableReflectors: boolean;
  enableSigns: boolean;
  castShadow: boolean;
}

export interface RoadNetworkConfig {
  seed: number;
  roadWidth: number;
  shoulderWidth: number;
  skirtWidth: number;
  skirtDropM: number;
  surfaceOffsetY: number;
  crownHeightM: number;
  embankmentBlendWidth: number;
  chunkArcLength: number;
  sampleSpacingM: number;
  waypoints: RoadWaypoint[];
  checkpoints: RoadCheckpointConfig[];
  qualityMap: Record<QualityPreset, RoadQualitySettings>;
}

export interface RoadChunkDescriptor {
  index: number;
  startDistance: number;
  endDistance: number;
  center: [number, number, number];
  radius: number;
  sampleStart: number;
  sampleEnd: number;
}

export interface RoadRouteValidation {
  valid: boolean;
  totalLengthM: number;
  maxGradePercent: number;
  hairpinCount: number;
  minNonAdjacentSpacingM: number;
  errors: string[];
}

export interface RoadDebugFlags {
  showCenterline: boolean;
  showBoundaries: boolean;
  showCorridor: boolean;
  showCheckpoints: boolean;
}

export interface RoadStats {
  routeLengthM: number;
  hairpinCount: number;
  chunkCount: number;
  activeRoadColliders: number;
  activeBarrierColliders: number;
  currentRoadDistanceM: number;
  currentRoadElevationM: number;
  currentRoadSlopeDeg: number;
  currentSegmentIndex: number;
  lateralOffsetM: number;
  onRoad: boolean;
}
