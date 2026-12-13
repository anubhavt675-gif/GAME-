import type { CargoPresetId } from '@physics/vehicle/VehiclePhysicsConfig';
import type { WeatherMode } from '@world/weather/WeatherTypes';

export const GAME_TITLE = 'THE LAST HIGHWAY';
export const GAME_TAGLINE = 'Every delivery has a story. Every road has a secret.';
export const COMPANY_NAME = 'Sharma Transport Co.';
export const PROTAGONIST_NAME = 'Vikram Sharma';
export const STARTING_YARD_NAME = 'Sharma Transport Yard';

export type PaintLiveryId =
  | 'classic-saffron'
  | 'royal-blue'
  | 'forest-green'
  | 'midnight-crimson';

export interface PaintLiverySpec {
  id: PaintLiveryId;
  name: string;
  hex: number;
  swatch: string;
  costInr: number;
}

export const PAINT_LIVERIES: readonly PaintLiverySpec[] = [
  {
    id: 'classic-saffron',
    name: 'Classic Highway Saffron',
    hex: 0xd97706,
    swatch: '#d97706',
    costInr: 0,
  },
  {
    id: 'royal-blue',
    name: 'Garhwal Royal Blue',
    hex: 0x1d4ed8,
    swatch: '#1d4ed8',
    costInr: 1800,
  },
  {
    id: 'forest-green',
    name: 'Deodar Forest Green',
    hex: 0x15803d,
    swatch: '#15803d',
    costInr: 2200,
  },
  {
    id: 'midnight-crimson',
    name: 'Punjab Express Crimson',
    hex: 0xb91c1c,
    swatch: '#b91c1c',
    costInr: 2800,
  },
];

export type UpgradeCategory = 'engine' | 'brakes' | 'suspension' | 'fuelTank';

export interface TruckUpgrades {
  engineLevel: number;
  brakesLevel: number;
  suspensionLevel: number;
  fuelTankLevel: number;
  paintLivery: PaintLiveryId;
  ownedLiveries: PaintLiveryId[];
}

export const DEFAULT_TRUCK_UPGRADES: TruckUpgrades = {
  engineLevel: 0,
  brakesLevel: 0,
  suspensionLevel: 0,
  fuelTankLevel: 0,
  paintLivery: 'classic-saffron',
  ownedLiveries: ['classic-saffron'],
};

export interface UpgradeSpec {
  category: UpgradeCategory;
  label: string;
  description: string;
  maxLevel: number;
  costsInr: readonly [number, number, number];
  bonusPerLevelLabel: string;
}

export const TRUCK_UPGRADE_SPECS: readonly UpgradeSpec[] = [
  {
    category: 'engine',
    label: 'Diesel Turbo & Injectors',
    description: 'Increases low-end hauling torque for steep mountain grades.',
    maxLevel: 3,
    costsInr: [2000, 4200, 7500],
    bonusPerLevelLabel: '+8% Torque',
  },
  {
    category: 'brakes',
    label: 'Air Brake Chamber & Drums',
    description: 'Improves stopping power and thermal fade resistance on descents.',
    maxLevel: 3,
    costsInr: [1600, 3400, 6200],
    bonusPerLevelLabel: '+10% Braking',
  },
  {
    category: 'suspension',
    label: 'Heavy-Duty Leaf Springs',
    description: 'Stabilizes chassis roll and cargo weight through tight hairpins.',
    maxLevel: 3,
    costsInr: [1800, 3800, 6800],
    bonusPerLevelLabel: '+8% Stability',
  },
  {
    category: 'fuelTank',
    label: 'Auxiliary Diesel Tank',
    description: 'Expands fuel capacity for extended highway and summit charters.',
    maxLevel: 3,
    costsInr: [1500, 3000, 5400],
    bonusPerLevelLabel: '+20% Capacity',
  },
];

export interface StoryChapter {
  number: number;
  id: string;
  title: string;
  subtitle: string;
  synopsis: string;
  requiredDeliveries: number;
  locationLabel: string;
  mysteryHook?: string;
}

export const STORY_CHAPTERS: readonly StoryChapter[] = [
  {
    number: 1,
    id: 'ch1',
    title: 'A New Beginning',
    subtitle: 'Chapter 1',
    synopsis:
      'After inheriting Sharma Transport Yard and an ageing diesel lorry, Vikram takes on his first local grocery contract to keep the family business alive.',
    requiredDeliveries: 0,
    locationLabel: 'Sharma Transport Yard → Rampur',
  },
  {
    number: 2,
    id: 'ch2',
    title: 'The Long Road',
    subtitle: 'Chapter 2',
    synopsis:
      'Word spreads along NH-58. Hardware merchants, roadside dhabas, and rural depots begin trusting Sharma Transport with heavier freight.',
    requiredDeliveries: 1,
    locationLabel: 'Foothill Highway & Valley Villages',
  },
  {
    number: 3,
    id: 'ch3',
    title: 'Into the Mountains',
    subtitle: 'Chapter 3',
    synopsis:
      'Higher pay means steeper climbs. Master the eleven Pine Ridge switchbacks with heavy timber and construction loads.',
    requiredDeliveries: 2,
    locationLabel: 'Pine Ridge Switchbacks',
  },
  {
    number: 4,
    id: 'ch4',
    title: 'Midnight Delivery',
    subtitle: 'Chapter 4',
    synopsis:
      'An urgent night-time dispatch sends Vikram up the rain-slicked pass after dark, where headlights and mountain mist test every instinct.',
    requiredDeliveries: 3,
    locationLabel: 'Cloud Pass · Night Shift',
  },
  {
    number: 5,
    id: 'ch5',
    title: 'The Forgotten Highway',
    subtitle: 'Chapter 5',
    synopsis:
      'Old logbooks in the yard office mention an abandoned upper bypass and unmarked milestones that drivers stopped talking about years ago.',
    requiredDeliveries: 4,
    locationLabel: 'Upper Bypass & Cloud Pass',
    mysteryHook: 'Future mystery expansion hooks prepared (inactive in standard release).',
  },
  {
    number: 6,
    id: 'ch6',
    title: 'The Unknown Destination',
    subtitle: 'Chapter 6',
    synopsis:
      'A high-value charter to the Alpine Summit Station seals Sharma Transport’s comeback—and hints at what lies beyond the last highway.',
    requiredDeliveries: 5,
    locationLabel: 'High Alpine Summit',
    mysteryHook: 'Scalable story-event foundation ready for future chapters.',
  },
];

export interface WorldLocation {
  id: string;
  name: string;
  region: string;
  roadDistanceM: number;
  description: string;
}

export const WORLD_LOCATIONS: readonly WorldLocation[] = [
  {
    id: 'sharma-yard',
    name: 'Sharma Transport Yard',
    region: 'Foothill Valley · KM 0.0',
    roadDistanceM: 24,
    description: 'Your family transport office, truck parking bay, cargo warehouse, and repair garage.',
  },
  {
    id: 'devprayag-dhaba',
    name: 'Devprayag Roadside Dhaba',
    region: 'Lower Foothills · KM 1.5',
    roadDistanceM: 1460,
    description: 'Busy highway tea stop and ration supply point for mountain truckers.',
  },
  {
    id: 'pine-ridge-depot',
    name: 'Pine Ridge Timber Depot',
    region: 'Mid Switchbacks · KM 3.3',
    roadDistanceM: 3260,
    description: 'Mountain forestry and construction supply yard nestled among deodar pines.',
  },
  {
    id: 'rampur-store',
    name: 'Rampur General Store',
    region: 'Rampur Town · KM 5.0',
    roadDistanceM: 5000,
    description: 'Mr. Gupta’s wholesale grocery & kirana store serving the upper ridge villages.',
  },
  {
    id: 'cloud-pass-station',
    name: 'Cloud Pass Station',
    region: 'Upper Ridge · KM 5.8',
    roadDistanceM: 5800,
    description: 'High-altitude highway outpost and weather monitoring depot.',
  },
  {
    id: 'alpine-summit',
    name: 'High Alpine Summit Pad',
    region: 'Summit Plateau · KM 7.3',
    roadDistanceM: 7350,
    description: 'The highest cargo terminal on the highway at 485m ASL.',
  },
];

export interface TransportContract {
  id: string;
  title: string;
  chapter: number;
  customer: string;
  originId: string;
  originLabel: string;
  destinationId: string;
  destinationLabel: string;
  cargoName: string;
  cargoPreset: CargoPresetId;
  cargoWeightKg: number;
  originRoadDistM: number;
  destinationRoadDistM: number;
  distanceKm: number;
  rewardInr: number;
  reputationReward: number;
  xpReward: number;
  requiredDeliveries: number;
  briefing: string;
  timeOfDayHours?: number;
  weatherMode?: WeatherMode;
  isFirstStoryMission?: boolean;
}

export const TRANSPORT_CONTRACTS: readonly TransportContract[] = [
  {
    id: 'ch1-first-delivery',
    title: 'The First Delivery',
    chapter: 1,
    customer: 'Mr. Ramesh Gupta',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'rampur-store',
    destinationLabel: 'Rampur General Store',
    cargoName: 'Grocery supplies',
    cargoPreset: 'light',
    cargoWeightKg: 2500,
    originRoadDistM: 24,
    destinationRoadDistM: 5000,
    distanceKm: 5.0,
    rewardInr: 2500,
    reputationReward: 12,
    xpReward: 150,
    requiredDeliveries: 0,
    briefing:
      'Mr. Gupta at Rampur General Store needs fresh grocery supplies before evening. Start the truck, load cargo at the warehouse, exit the yard, and follow GPS navigation 5 km up the highway.',
    timeOfDayHours: 9.5,
    weatherMode: 'CLEAR',
    isFirstStoryMission: true,
  },
  {
    id: 'ch1-dhaba-ration',
    title: 'Highway Dhaba Ration Run',
    chapter: 1,
    customer: 'Sardar Harpreet Singh',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'devprayag-dhaba',
    destinationLabel: 'Devprayag Roadside Dhaba',
    cargoName: 'Tea, Flour & Cooking Oil',
    cargoPreset: 'light',
    cargoWeightKg: 2200,
    originRoadDistM: 24,
    destinationRoadDistM: 1460,
    distanceKm: 1.5,
    rewardInr: 1400,
    reputationReward: 8,
    xpReward: 100,
    requiredDeliveries: 0,
    briefing:
      'A quick foothill delivery to Devprayag Roadside Dhaba. Ideal for earning extra diesel money and getting comfortable with the lorry.',
    timeOfDayHours: 11.0,
    weatherMode: 'CLEAR',
  },
  {
    id: 'ch2-rampur-hardware',
    title: 'The Long Road: Hardware Freight',
    chapter: 2,
    customer: 'Gupta Wholesale & Hardware',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'rampur-store',
    destinationLabel: 'Rampur General Store',
    cargoName: 'Cement Bags & Steel Fittings',
    cargoPreset: 'medium',
    cargoWeightKg: 6500,
    originRoadDistM: 24,
    destinationRoadDistM: 5000,
    distanceKm: 5.0,
    rewardInr: 3800,
    reputationReward: 14,
    xpReward: 220,
    requiredDeliveries: 1,
    briefing:
      'Impressed by your first run, Rampur merchants booked a heavier hardware shipment. Watch your braking distance on the foothill curves.',
    timeOfDayHours: 14.5,
    weatherMode: 'PARTLY_CLOUDY',
  },
  {
    id: 'ch3-pine-timber',
    title: 'Into the Mountains: Timber Haul',
    chapter: 3,
    customer: 'Himachal Forestry Works',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'pine-ridge-depot',
    destinationLabel: 'Pine Ridge Timber Depot',
    cargoName: 'Heavy Structural Timber',
    cargoPreset: 'heavy',
    cargoWeightKg: 11500,
    originRoadDistM: 24,
    destinationRoadDistM: 3260,
    distanceKm: 3.3,
    rewardInr: 4600,
    reputationReward: 16,
    xpReward: 280,
    requiredDeliveries: 2,
    briefing:
      'Haul heavy timber up the first tier of mountain switchbacks. Use low gears on steep climbs and keep steady throttle through hairpins.',
    timeOfDayHours: 16.0,
    weatherMode: 'OVERCAST',
  },
  {
    id: 'ch4-midnight-medical',
    title: 'Midnight Delivery: Urgent Medical Aid',
    chapter: 4,
    customer: 'Cloud Pass Primary Clinic',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'cloud-pass-station',
    destinationLabel: 'Cloud Pass Station',
    cargoName: 'Emergency Medical Crates',
    cargoPreset: 'medium',
    cargoWeightKg: 5400,
    originRoadDistM: 24,
    destinationRoadDistM: 5800,
    distanceKm: 5.8,
    rewardInr: 6200,
    reputationReward: 18,
    xpReward: 360,
    requiredDeliveries: 3,
    briefing:
      'Rain is rolling in over Cloud Pass after dark. Switch on your headlights [L] and wipers [V], and deliver urgent clinic crates safely.',
    timeOfDayHours: 22.25,
    weatherMode: 'LIGHT_RAIN',
  },
  {
    id: 'ch5-forgotten-archive',
    title: 'The Forgotten Highway: Old Depot Freight',
    chapter: 5,
    customer: 'PWD Highway Division',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'cloud-pass-station',
    destinationLabel: 'Cloud Pass Station',
    cargoName: 'Survey Equipment & Sealed Crates',
    cargoPreset: 'heavy',
    cargoWeightKg: 10800,
    originRoadDistM: 24,
    destinationRoadDistM: 5800,
    distanceKm: 5.8,
    rewardInr: 7800,
    reputationReward: 20,
    xpReward: 440,
    requiredDeliveries: 4,
    briefing:
      'Dusk mist settles along the upper milestones. Deliver PWD survey gear to Cloud Pass before the high ridge closes for the night.',
    timeOfDayHours: 19.25,
    weatherMode: 'LIGHT_FOG',
  },
  {
    id: 'ch6-unknown-destination',
    title: 'The Unknown Destination: Summit Charter',
    chapter: 6,
    customer: 'Northern Ridge Expedition',
    originId: 'sharma-yard',
    originLabel: 'Sharma Transport Yard',
    destinationId: 'alpine-summit',
    destinationLabel: 'High Alpine Summit Pad',
    cargoName: 'Power Generator & Expedition Supplies',
    cargoPreset: 'heavy',
    cargoWeightKg: 12500,
    originRoadDistM: 24,
    destinationRoadDistM: 7350,
    distanceKm: 7.3,
    rewardInr: 12500,
    reputationReward: 25,
    xpReward: 650,
    requiredDeliveries: 5,
    briefing:
      'The ultimate test for Sharma Transport Co. Climb all eleven hairpins to the High Alpine Summit terminal at 485m ASL.',
    timeOfDayHours: 6.4,
    weatherMode: 'PARTLY_CLOUDY',
  },
];

export function getContractById(id: string | null | undefined): TransportContract {
  return (
    TRANSPORT_CONTRACTS.find((c) => c.id === id) ??
    TRANSPORT_CONTRACTS[0]!
  );
}

export function getLocationById(id: string): WorldLocation {
  return WORLD_LOCATIONS.find((l) => l.id === id) ?? WORLD_LOCATIONS[0]!;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function getReputationRank(reputation: number): string {
  if (reputation >= 85) return 'Himalayan Fleet Master';
  if (reputation >= 60) return 'Trusted Regional Carrier';
  if (reputation >= 35) return 'Rising Highway Operator';
  return 'Struggling Family Carrier';
}
