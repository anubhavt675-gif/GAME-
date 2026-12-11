import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import { RoadBarrierManager } from './RoadBarrierManager';
import { RoadMarkings } from './RoadMarkings';
import { RoadMaterial } from './RoadMaterial';
import { type BuiltRoadChunkMeshes, RoadMeshBuilder } from './RoadMesh';
import { RoadPath } from './RoadPath';
import type { RoadNetworkConfig, RoadQualitySettings } from './RoadTypes';

export interface GeneratedRoadBundle {
  roadPath: RoadPath;
  materials: RoadMaterial;
  chunks: BuiltRoadChunkMeshes[];
  markings: RoadMarkings;
  barriers: RoadBarrierManager;
  rootGroup: THREE.Group;
}

export class RoadGenerator {
  public static async generate(
    config: RoadNetworkConfig,
    terrainSampler: TerrainSampler,
    qualityProfile: QualityProfile,
    roadQuality: RoadQualitySettings,
    existingPath?: RoadPath,
  ): Promise<GeneratedRoadBundle> {
    const roadPath = existingPath ?? new RoadPath(config);
    const validation = roadPath.validateRoute();
    if (!validation.valid) {
      console.warn('[RoadGenerator] Route validation warnings:', validation.errors);
    }

    const materials = await RoadMaterial.create(qualityProfile, roadQuality);

    const rootGroup = new THREE.Group();
    rootGroup.name = 'HimalayanMountainRoadNetwork';

    const chunks = RoadMeshBuilder.buildAllChunks(
      roadPath,
      materials.asphaltMaterial,
      materials.shoulderMaterial,
      roadQuality.castShadow,
    );
    const deckGroup = new THREE.Group();
    deckGroup.name = 'RoadChunksGroup';
    for (const c of chunks) {
      deckGroup.add(c.group);
    }
    rootGroup.add(deckGroup);

    const markings = new RoadMarkings(roadPath, materials, roadQuality.enableReflectors);
    rootGroup.add(markings.group);

    const barriers = new RoadBarrierManager(roadPath, terrainSampler, materials, roadQuality);
    rootGroup.add(barriers.group);

    return {
      roadPath,
      materials,
      chunks,
      markings,
      barriers,
      rootGroup,
    };
  }
}
