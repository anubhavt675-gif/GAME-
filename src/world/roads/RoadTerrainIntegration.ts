import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { clamp, lerp } from '@utils/math';
import { DEFAULT_ROAD_CONFIG } from './RoadConfig';
import { RoadPath } from './RoadPath';
import type { RoadNetworkConfig } from './RoadTypes';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export interface RoadTerrainBlendResult {
  height: number;
  isRoadCorridor: boolean;
  distToCenter: number;
  roadBedY: number;
}

export class RoadTerrainIntegration {
  public readonly roadPath: RoadPath;
  public readonly config: RoadNetworkConfig;
  public readonly flatHalfWidth: number;
  public readonly totalHalfWidth: number;

  private readonly embankmentNoise: NoiseFunction2D;
  private readonly detailNoise: NoiseFunction2D;

  constructor(roadPath: RoadPath) {
    this.roadPath = roadPath;
    this.config = roadPath.config;
    this.flatHalfWidth = this.config.roadWidth * 0.5 + this.config.shoulderWidth;
    this.totalHalfWidth = this.flatHalfWidth + this.config.embankmentBlendWidth * 1.45;
    this.embankmentNoise = createNoise2D(mulberry32(this.config.seed + 907));
    this.detailNoise = createNoise2D(mulberry32(this.config.seed + 919));
  }

  public applyRoadToHeight(x: number, z: number, rawTerrainHeight: number): RoadTerrainBlendResult {
    const nearest = this.roadPath.findNearest(x, z, this.totalHalfWidth);
    if (!nearest || nearest.absLateralDist >= this.totalHalfWidth) {
      return {
        height: rawTerrainHeight,
        isRoadCorridor: false,
        distToCenter: Number.POSITIVE_INFINITY,
        roadBedY: rawTerrainHeight,
      };
    }

    const d = nearest.absLateralDist;
    const roadBedY = nearest.y;
    if (d <= this.flatHalfWidth) {
      return {
        height: roadBedY,
        isRoadCorridor: true,
        distToCenter: d,
        roadBedY,
      };
    }

    // Irregular organic embankment width that expands smoothly where terrain cut/fill delta is larger
    const heightDelta = Math.abs(rawTerrainHeight - roadBedY);
    const adaptiveExtra = clamp(heightDelta * 0.45, 0, this.config.embankmentBlendWidth * 0.45);
    const widthNoise = this.embankmentNoise(x * 0.015, z * 0.015) * 0.5 + 0.5;
    const localEnd =
      this.flatHalfWidth +
      this.config.embankmentBlendWidth * (0.68 + 0.32 * widthNoise) +
      adaptiveExtra;
    if (d >= localEnd) {
      return {
        height: rawTerrainHeight,
        isRoadCorridor: false,
        distToCenter: d,
        roadBedY: rawTerrainHeight,
      };
    }

    const t = smootherstep(this.flatHalfWidth, localEnd, d);
    // Subtle natural rock/soil surface variation in mid-embankment (peaks at t=0.5, zero at road edge & outer boundary)
    const midEnvelope = 4.0 * t * (1.0 - t);
    const slopeNoise = this.detailNoise(x * 0.06, z * 0.06) * 0.45 * midEnvelope;
    return {
      height: lerp(roadBedY, rawTerrainHeight, t) + slopeNoise,
      isRoadCorridor: d <= this.flatHalfWidth + 5.0,
      distToCenter: d,
      roadBedY,
    };
  }
}

let cachedDefaultIntegration: RoadTerrainIntegration | null = null;

export function getDefaultRoadIntegration(): RoadTerrainIntegration {
  if (!cachedDefaultIntegration) {
    cachedDefaultIntegration = new RoadTerrainIntegration(new RoadPath(DEFAULT_ROAD_CONFIG));
  }
  return cachedDefaultIntegration;
}
