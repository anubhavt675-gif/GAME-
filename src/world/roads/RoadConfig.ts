import type { RoadNetworkConfig } from './RoadTypes';

export const DEFAULT_ROAD_CONFIG: RoadNetworkConfig = {
  seed: 20260714,
  roadWidth: 7.4,
  shoulderWidth: 1.8,
  skirtWidth: 1.25,
  skirtDropM: 0.9,
  surfaceOffsetY: 0.2,
  crownHeightM: 0.04,
  embankmentBlendWidth: 24.0,
  chunkArcLength: 340,
  sampleSpacingM: 4.0,

  checkpoints: [
    {
      id: 'base-camp',
      name: 'Base Camp Depot',
      normalizedProgress: 0.0,
      kind: 'start',
    },
    {
      id: 'pine-ridge',
      name: 'Pine Ridge Switchbacks',
      normalizedProgress: 0.34,
      kind: 'intermediate',
    },
    {
      id: 'cloud-pass',
      name: 'Cloud Pass Overlook',
      normalizedProgress: 0.68,
      kind: 'intermediate',
    },
    {
      id: 'alpine-summit',
      name: 'High Alpine Summit',
      normalizedProgress: 0.992,
      kind: 'summit',
    },
  ],

  // Continuous ~7.2 km Himalayan highway climbing naturally along the real Eastern/Northern mountain flanks (0..560m = Valley Visual Test Zone)
  waypoints: [
    // Base Camp straight starting corridor (flat at y = 76 m)
    { x: 0, y: 76, z: 42, label: 'Base Camp Start' },
    { x: 0, y: 76, z: 0 },
    { x: 0, y: 76, z: -64 },

    // Broad open alpine meadow S-curve inside Base Camp Valley -> Eastern Foothills
    { x: -38, y: 76, z: -175 },
    { x: -85, y: 77, z: -315 },
    { x: 35, y: 80, z: -435 },
    { x: 245, y: 88, z: -465 },
    { x: 520, y: 112, z: -455 },
    { x: 820, y: 128, z: -475 },
    { x: 1110, y: 142, z: -505 },

    // --- TIER 1: Eastern Foothill Contour Switchbacks (following real ~150-260m slopes) ---
    // Leg 1 (East-Southeast into Lower Ridge) -> Hairpin 1 (Left turn)
    { x: 1360, y: 164, z: -515 },
    { x: 1545, y: 184, z: -510 },
    { x: 1628, y: 190, z: -564, isHairpinApex: true, label: 'Hairpin 1' },
    { x: 1555, y: 196, z: -618 },

    // Leg 2 (West-Northwest along foothill shoulder) -> Hairpin 2 (Right turn)
    { x: 1340, y: 218, z: -628 },
    { x: 1180, y: 230, z: -642 },
    { x: 1105, y: 236, z: -698, isHairpinApex: true, label: 'Hairpin 2' },
    { x: 1185, y: 242, z: -754 },

    // Leg 3 (Eastward climbing rocky spur) -> Hairpin 3 (Left turn)
    { x: 1420, y: 264, z: -746 },
    { x: 1635, y: 280, z: -738 },
    { x: 1715, y: 286, z: -792, isHairpinApex: true, label: 'Hairpin 3' },
    { x: 1640, y: 292, z: -848 },

    // Leg 4 (Westward across mid-slope bench) -> Hairpin 4 (Right turn)
    { x: 1425, y: 312, z: -856 },
    { x: 1275, y: 324, z: -868 },
    { x: 1202, y: 330, z: -922, isHairpinApex: true, label: 'Hairpin 4' },
    { x: 1280, y: 336, z: -978 },

    // --- TIER 2: High Eastern Massif Switchbacks (real mountain elevation ~310-445m) ---
    // Leg 5 (Eastward onto Alpine Spur) -> Hairpin 5 (Left turn)
    { x: 1510, y: 356, z: -972 },
    { x: 1695, y: 370, z: -968 },
    { x: 1772, y: 376, z: -1022, isHairpinApex: true, label: 'Hairpin 5' },
    { x: 1698, y: 382, z: -1078 },

    // Leg 6 (Westward along rock ledge) -> Hairpin 6 (Right turn)
    { x: 1485, y: 400, z: -1086 },
    { x: 1335, y: 410, z: -1096 },
    { x: 1262, y: 416, z: -1150, isHairpinApex: true, label: 'Hairpin 6' },
    { x: 1340, y: 422, z: -1206 },

    // Leg 7 (East-Northeast toward Northern Crest) -> Hairpin 7 (Left turn)
    { x: 1545, y: 436, z: -1202 },
    { x: 1695, y: 444, z: -1198 },
    { x: 1770, y: 449, z: -1252, isHairpinApex: true, label: 'Hairpin 7' },
    { x: 1692, y: 454, z: -1308 },

    // --- TIER 3: High Alpine Crest Switchbacks toward Summit (real mountain ~360-485m) ---
    // Leg 8 (Westward across high scree saddle) -> Hairpin 8 (Right turn)
    { x: 1495, y: 462, z: -1318 },
    { x: 1345, y: 466, z: -1328 },
    { x: 1275, y: 469, z: -1384, isHairpinApex: true, label: 'Hairpin 8' },
    { x: 1352, y: 472, z: -1440 },

    // Leg 9 (Northeast sweeping alpine crest) -> Hairpin 9 (Left turn)
    { x: 1525, y: 475, z: -1446 },
    { x: 1655, y: 477, z: -1452 },
    { x: 1722, y: 479, z: -1506, isHairpinApex: true, label: 'Hairpin 9' },
    { x: 1645, y: 480, z: -1562 },

    // Leg 10 (Westward along snowy ridge, clearing Hairpin 8 to the west) -> Hairpin 10
    { x: 1380, y: 481, z: -1566 },
    { x: 1090, y: 482, z: -1556 },
    { x: 1020, y: 483, z: -1498, isHairpinApex: true, label: 'Hairpin 10' },
    { x: 1095, y: 484, z: -1436 },

    // Sweeping final approach bend into Summit plateau (stays > 120 m west of Hairpin 8)
    { x: 1140, y: 484, z: -1370 },
    { x: 1070, y: 485, z: -1308 },

    // Straight level Summit approach & depot pad (y = 485 m)
    { x: 1000, y: 485, z: -1280 },
    { x: 920, y: 485, z: -1280, label: 'High Alpine Summit' },
    { x: 882, y: 485, z: -1280 },
  ],

  qualityMap: {
    LOW: {
      colliderRadiusM: 420,
      enableNormalMaps: false,
      enableBarriers: true,
      barrierStepM: 8.0,
      enableReflectors: false,
      enableSigns: true,
      castShadow: false,
    },
    MEDIUM: {
      colliderRadiusM: 600,
      enableNormalMaps: true,
      enableBarriers: true,
      barrierStepM: 4.5,
      enableReflectors: true,
      enableSigns: true,
      castShadow: false,
    },
    HIGH: {
      colliderRadiusM: 800,
      enableNormalMaps: true,
      enableBarriers: true,
      barrierStepM: 3.6,
      enableReflectors: true,
      enableSigns: true,
      castShadow: true,
    },
    ULTRA: {
      colliderRadiusM: 1000,
      enableNormalMaps: true,
      enableBarriers: true,
      barrierStepM: 3.2,
      enableReflectors: true,
      enableSigns: true,
      castShadow: true,
    },
  },
};
