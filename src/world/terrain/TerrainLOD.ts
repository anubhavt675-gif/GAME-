import type { TerrainQualitySettings } from './TerrainTypes';

export class TerrainLOD {
  private static readonly HYSTERESIS_METERS = 28;

  public selectLOD(
    distanceMeters: number,
    quality: TerrainQualitySettings,
    currentLodLevel?: number,
  ): { lodLevel: number; segments: number } {
    const thresholds = quality.lodDistances;
    const segmentsList = quality.lodSegments;
    const maxIdx = segmentsList.length - 1;

    let rawIdx = maxIdx;
    for (let i = 0; i < thresholds.length; i++) {
      const limit = thresholds[i]!;
      if (distanceMeters <= limit) {
        rawIdx = Math.min(i, maxIdx);
        break;
      }
    }

    if (typeof currentLodLevel === 'number' && currentLodLevel >= 0 && currentLodLevel <= maxIdx) {
      if (rawIdx !== currentLodLevel) {
        const boundaryIdx = Math.min(rawIdx, currentLodLevel);
        const boundaryDist = thresholds[boundaryIdx] ?? 0;
        if (Math.abs(distanceMeters - boundaryDist) < TerrainLOD.HYSTERESIS_METERS) {
          rawIdx = currentLodLevel;
        }
      }
    }

    return {
      lodLevel: rawIdx,
      segments: segmentsList[rawIdx] ?? segmentsList[maxIdx] ?? 16,
    };
  }
}
