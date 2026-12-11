import { createNoise2D } from 'simplex-noise';
import * as THREE from 'three';
import type { StructureExclusionZone } from '@world/buildings/HimalayanStructuresManager';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import type { RoadSampler } from '@world/roads/RoadSampler';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import type {
  VegetationInstanceTransform,
  VegetationSpeciesId,
  VisualTestZoneConfig,
  VisualTestZonePlacementData,
} from './VegetationTypes';

export const VISUAL_ZONE_CHUNK_COUNT = 3;

export interface RouteVegetationChunk {
  index: number;
  centerX: number;
  centerZ: number;
  radiusM: number;
  data: VisualTestZonePlacementData;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getZoneChunkIndex(roadDistM: number, config: VisualTestZoneConfig): number {
  const span = Math.max(1, config.roadEndM - config.roadStartM);
  const norm = Math.max(0, Math.min(0.9999, (roadDistM - config.roadStartM) / span));
  return Math.floor(norm * VISUAL_ZONE_CHUNK_COUNT);
}

function isInsideExclusion(
  x: number,
  z: number,
  exclusions: readonly StructureExclusionZone[],
): boolean {
  for (let i = 0; i < exclusions.length; i++) {
    const ex = exclusions[i]!;
    const dx = x - ex.x;
    const dz = z - ex.z;
    if (dx * dx + dz * dz <= ex.radiusM * ex.radiusM) {
      return true;
    }
  }
  return false;
}

export class VegetationPlacement {
  public static generate(
    config: VisualTestZoneConfig,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    exclusions: readonly StructureExclusionZone[] = [],
  ): VisualTestZonePlacementData {
    const rng = mulberry32(config.seed + 3107);
    const groveNoise = createNoise2D(mulberry32(config.seed + 4111));
    const outcropNoise = createNoise2D(mulberry32(config.seed + 4591));
    const detailNoise = createNoise2D(mulberry32(config.seed + 5119));

    const ultra = config.qualityMap.ULTRA;
    const roadShoulderHalfW =
      DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + DEFAULT_ROAD_CONFIG.shoulderWidth;

    const minTreeRoadDist = roadShoulderHalfW + config.roadClearanceTreesM;
    const minRockRoadDist = roadShoulderHalfW + config.roadClearanceRocksM;
    const minGrassRoadDist = roadShoulderHalfW + config.roadClearanceGrassM;

    const trees: VegetationInstanceTransform[] = [];
    const rocks: VegetationInstanceTransform[] = [];
    const bushes: VegetationInstanceTransform[] = [];
    const grass: VegetationInstanceTransform[] = [];

    const normalScratch = new THREE.Vector3();

    const treeSpecies: readonly VegetationSpeciesId[] = [
      'pine_deodar_tall',
      'pine_deodar_mid',
      'pine_spruce_alpine',
    ];
    const rockSpecies: readonly VegetationSpeciesId[] = [
      'rock_granite_01',
      'boulder_alpine_02',
      'stone_cluster_03',
    ];

    const samplePointAlongZone = (
      minLat: number,
      maxLat: number,
      biasTowardEdge = false,
    ): { x: number; z: number; distAlongRoad: number } => {
      const roadD = config.roadStartM + rng() * Math.max(10, config.roadEndM - config.roadStartM);
      const rs = roadSampler.getSampleAt(roadD);
      const u = biasTowardEdge ? Math.pow(rng(), 1.6) : rng();
      const lat = (minLat + u * (maxLat - minLat)) * (rng() < 0.5 ? -1 : 1);
      const alongJitter = (rng() - 0.5) * 8.0;
      return {
        x: rs.x + rs.rx * lat + rs.tx * alongJitter,
        z: rs.z + rs.rz * lat + rs.tz * alongJitter,
        distAlongRoad: roadD,
      };
    };

    const gridCell = 4.2;
    const occupiedTreeCells = new Set<string>();
    const hasTreeNear = (x: number, z: number): boolean => {
      const cx = Math.floor(x / gridCell);
      const cz = Math.floor(z / gridCell);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (occupiedTreeCells.has(`${cx + dx},${cz + dz}`)) return true;
        }
      }
      return false;
    };

    const sampleHeightAndSlope = (x: number, z: number): { y: number; slopeDeg: number } => {
      const y = terrainSampler.getHeightAt(x, z);
      const hx = terrainSampler.getHeightAt(x + 1.5, z);
      const hz = terrainSampler.getHeightAt(x, z + 1.5);
      const dx = (hx - y) / 1.5;
      const dz = (hz - y) / 1.5;
      const ny = 1.0 / Math.sqrt(1 + dx * dx + dz * dz);
      return { y, slopeDeg: (Math.acos(Math.min(1, ny)) * 180) / Math.PI };
    };

    // 1. Himalayan Pine & Spruce Forest Groves
    let attempts = 0;
    const maxTreeAttempts = ultra.maxTrees * 4;
    while (trees.length < ultra.maxTrees && attempts < maxTreeAttempts) {
      attempts++;
      const pt = samplePointAlongZone(minTreeRoadDist, config.lateralRadiusM, false);
      const nearest = roadSampler.getNearestRoadPoint({ x: pt.x, z: pt.z });
      if (nearest.absLateralDist < minTreeRoadDist) continue;
      if (hasTreeNear(pt.x, pt.z)) continue;
      if (Math.abs(pt.x) < 26 && pt.z > -32 && pt.z < 48) continue;
      if (isInsideExclusion(pt.x, pt.z, exclusions)) continue;

      const groveMask = groveNoise(pt.x * 0.011, pt.z * 0.011) * 0.5 + 0.5;
      if (groveMask < 0.3 && rng() > 0.25) continue;

      const { y, slopeDeg } = sampleHeightAndSlope(pt.x, pt.z);
      if (slopeDeg > 33) continue;
      // Higher-elevation alpine tree-line shifts gradually toward compact alpine spruce
      const sp =
        y > 395 && rng() < 0.7
          ? 'pine_spruce_alpine'
          : (treeSpecies[Math.floor(rng() * treeSpecies.length)] ?? 'pine_deodar_tall');
      const baseScale = 0.8 + rng() * 0.42;
      const heightVar = baseScale * (0.9 + rng() * 0.22);
      const shade = 0.88 + rng() * 0.22;

      occupiedTreeCells.add(`${Math.floor(pt.x / gridCell)},${Math.floor(pt.z / gridCell)}`);
      trees.push({
        species: sp,
        x: pt.x,
        y: y - 0.22,
        z: pt.z,
        yawRad: rng() * Math.PI * 2,
        pitchRad: (rng() - 0.5) * 0.05,
        rollRad: (rng() - 0.5) * 0.05,
        scaleX: baseScale,
        scaleY: heightVar,
        scaleZ: baseScale,
        tintR: shade * (0.95 + rng() * 0.08),
        tintG: shade * (0.97 + rng() * 0.07),
        tintB: shade * (0.94 + rng() * 0.07),
        chunkIndex: getZoneChunkIndex(nearest.distance, config),
        minQualityRank: 0,
      });
    }

    // 2. Geological Sloped Outcrop & Road-Cut Rock Placement (Zero Floating Corners)
    attempts = 0;
    const maxRockAttempts = ultra.maxRocks * 7;
    while (rocks.length < ultra.maxRocks && attempts < maxRockAttempts) {
      attempts++;
      const nearRoadCut = rng() < 0.58;
      const pt = nearRoadCut
        ? samplePointAlongZone(minRockRoadDist, minRockRoadDist + 16, true)
        : samplePointAlongZone(minRockRoadDist + 10, config.lateralRadiusM * 0.88, false);

      const nearest = roadSampler.getNearestRoadPoint({ x: pt.x, z: pt.z });
      if (nearest.absLateralDist < minRockRoadDist) continue;
      if (Math.abs(pt.x) < 22 && pt.z > -28 && pt.z < 46) continue;
      if (isInsideExclusion(pt.x, pt.z, exclusions)) continue;

      const { y: centerY, slopeDeg: slope } = sampleHeightAndSlope(pt.x, pt.z);
      const outcropSignal = outcropNoise(pt.x * 0.022, pt.z * 0.022) * 0.5 + 0.5;

      const uphillBank = nearRoadCut && centerY >= nearest.y + 0.35 && slope > 7.5;
      const isGeologicalZone = slope > 14.5 || outcropSignal > 0.6 || uphillBank;
      if (!isGeologicalZone) continue;

      const sp = rockSpecies[Math.floor(rng() * rockSpecies.length)] ?? 'rock_granite_01';
      const s = sp === 'stone_cluster_03' ? 0.65 + rng() * 0.48 : 0.68 + rng() * 0.68;

      const probeR = (sp === 'boulder_alpine_02' ? 1.25 : 1.05) * s;
      const minFootprintY = Math.min(
        centerY,
        terrainSampler.getHeightAt(pt.x + probeR, pt.z),
        terrainSampler.getHeightAt(pt.x - probeR, pt.z),
        terrainSampler.getHeightAt(pt.x, pt.z + probeR),
        terrainSampler.getHeightAt(pt.x, pt.z - probeR),
      );

      terrainSampler.getNormalAt(pt.x, pt.z, normalScratch);
      const slopePitch = Math.atan2(normalScratch.z, normalScratch.y) * 0.55;
      const slopeRoll = -Math.atan2(normalScratch.x, normalScratch.y) * 0.55;

      const tint = 0.84 + (detailNoise(pt.x * 0.04, pt.z * 0.04) * 0.5 + 0.5) * 0.24;

      rocks.push({
        species: sp,
        x: pt.x,
        y: minFootprintY - 0.16 * s,
        z: pt.z,
        yawRad: rng() * Math.PI * 2,
        pitchRad: slopePitch + (rng() - 0.5) * 0.12,
        rollRad: slopeRoll + (rng() - 0.5) * 0.12,
        scaleX: s,
        scaleY: s * (0.8 + rng() * 0.28),
        scaleZ: s * (0.88 + rng() * 0.22),
        tintR: tint,
        tintG: tint * 0.99,
        tintB: tint * 0.97,
        chunkIndex: getZoneChunkIndex(nearest.distance, config),
        minQualityRank: 0,
      });
    }

    // 3. Alpine Scrub Bushes
    attempts = 0;
    const maxBushAttempts = ultra.maxBushes * 4;
    while (bushes.length < ultra.maxBushes && attempts < maxBushAttempts) {
      attempts++;
      const nearShoulder = rng() < 0.62;
      const pt = nearShoulder
        ? samplePointAlongZone(minGrassRoadDist + 0.8, minGrassRoadDist + 16, true)
        : samplePointAlongZone(minGrassRoadDist + 4, config.lateralRadiusM * 0.8, false);

      const nearest = roadSampler.getNearestRoadPoint({ x: pt.x, z: pt.z });
      if (nearest.absLateralDist < minGrassRoadDist + 0.6) continue;
      if (isInsideExclusion(pt.x, pt.z, exclusions)) continue;

      const { y, slopeDeg } = sampleHeightAndSlope(pt.x, pt.z);
      if (slopeDeg > 35) continue;
      const s = 0.72 + rng() * 0.58;
      const shade = 0.86 + rng() * 0.24;

      bushes.push({
        species: 'alpine_bush_01',
        x: pt.x,
        y: y - 0.08,
        z: pt.z,
        yawRad: rng() * Math.PI * 2,
        pitchRad: (rng() - 0.5) * 0.12,
        rollRad: (rng() - 0.5) * 0.12,
        scaleX: s,
        scaleY: s * (0.82 + rng() * 0.3),
        scaleZ: s,
        tintR: shade * (0.95 + rng() * 0.08),
        tintG: shade * (0.98 + rng() * 0.06),
        tintB: shade * 0.94,
        chunkIndex: getZoneChunkIndex(nearest.distance, config),
        minQualityRank: 0,
      });
    }

    // 4. Roadside & Meadow Grass Clusters
    attempts = 0;
    const maxGrassAttempts = ultra.maxGrass * 4;
    while (grass.length < ultra.maxGrass && attempts < maxGrassAttempts) {
      attempts++;
      const roadsideBand = rng() < 0.72;
      const pt = roadsideBand
        ? samplePointAlongZone(minGrassRoadDist, minGrassRoadDist + 14, true)
        : samplePointAlongZone(minGrassRoadDist + 3, 95, false);

      const nearest = roadSampler.getNearestRoadPoint({ x: pt.x, z: pt.z });
      if (nearest.absLateralDist < minGrassRoadDist) continue;
      if (isInsideExclusion(pt.x, pt.z, exclusions)) continue;

      const { y, slopeDeg } = sampleHeightAndSlope(pt.x, pt.z);
      if (slopeDeg > 34) continue;
      const s = 0.84 + rng() * 0.7;
      const dryMix = rng() * 0.18;
      const shade = 0.88 + rng() * 0.22;

      grass.push({
        species: 'grass_cluster_01',
        x: pt.x,
        y: y - 0.05,
        z: pt.z,
        yawRad: rng() * Math.PI * 2,
        pitchRad: (rng() - 0.5) * 0.1,
        rollRad: (rng() - 0.5) * 0.1,
        scaleX: s,
        scaleY: s * (0.82 + rng() * 0.38),
        scaleZ: s,
        tintR: shade * (0.95 + dryMix),
        tintG: shade * (0.98 - dryMix * 0.08),
        tintB: shade * (0.9 - dryMix * 0.16),
        chunkIndex: getZoneChunkIndex(nearest.distance, config),
        minQualityRank: 0,
      });
    }

    return { trees, rocks, bushes, grass };
  }

  /**
   * Generates spatial ~480m corridor chunks covering the rest of the mountain highway
   * beyond the initial Visual Test Zone so the entire climb has lush forests, boulders, and scrub.
   */
  public static generateFullRouteSegments(
    baseConfig: VisualTestZoneConfig,
    terrainSampler: TerrainSampler,
    roadSampler: RoadSampler,
    exclusions: readonly StructureExclusionZone[] = [],
  ): RouteVegetationChunk[] {
    const totalLen = roadSampler.getRouteLength();
    const spanM = 720;
    const chunks: RouteVegetationChunk[] = [];
    let idx = 0;

    for (let startM = baseConfig.roadEndM; startM < totalLen - 30; startM += spanM) {
      const endM = Math.min(totalLen - 10, startM + spanM);
      const segRatio = Math.max(0.45, (endM - startM) / spanM);
      const midSample = roadSampler.getSampleAt((startM + endM) * 0.5);

      const segConfig: VisualTestZoneConfig = {
        ...baseConfig,
        seed: baseConfig.seed + (idx + 1) * 919,
        roadStartM: startM,
        roadEndM: endM,
        lateralRadiusM: 145,
        qualityMap: {
          ...baseConfig.qualityMap,
          ULTRA: {
            ...baseConfig.qualityMap.ULTRA,
            maxTrees: Math.round(135 * segRatio),
            maxRocks: Math.round(62 * segRatio),
            maxBushes: Math.round(68 * segRatio),
            maxGrass: Math.round(145 * segRatio),
          },
        },
      };

      const data = VegetationPlacement.generate(segConfig, terrainSampler, roadSampler, exclusions);
      chunks.push({
        index: idx++,
        centerX: midSample.x,
        centerZ: midSample.z,
        radiusM: spanM * 0.65 + 160,
        data,
      });
    }
    return chunks;
  }
}
