import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  DEFAULT_TRUCK_UPGRADES,
  PAINT_LIVERIES,
  STORY_CHAPTERS,
  TRANSPORT_CONTRACTS,
  TRUCK_UPGRADE_SPECS,
  type PaintLiveryId,
  type TruckUpgrades,
  type UpgradeCategory,
} from '@gameplay/story/StoryData';

const memoryFallbackStorage = new Map<string, string>();

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(name);
      }
    } catch {
      // Fallback to in-memory storage in restricted/Node contexts
    }
    return memoryFallbackStorage.get(name) ?? null;
  },
  setItem: (name, value) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Ignore storage quota / Node errors
    }
    memoryFallbackStorage.set(name, value);
  },
  removeItem: (name) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(name);
        return;
      }
    } catch {
      // Ignore
    }
    memoryFallbackStorage.delete(name);
  },
};

export interface DeliveryCompletionInput {
  contractId: string;
  payoutInr: number;
  distanceKm: number;
  xpGain: number;
  reputationGain: number;
  fuelPct: number;
  conditionPct: number;
  destinationId: string;
}

export interface CareerStoreState {
  hasSave: boolean;
  introCompleted: boolean;
  playerLevel: number;
  xp: number;
  moneyInr: number;
  reputation: number;
  completedDeliveries: number;
  completedContractIds: string[];
  totalDistanceKm: number;
  truckFuelPct: number;
  truckConditionPct: number;
  currentChapter: number;
  unlockedLocationIds: string[];
  upgrades: TruckUpgrades;
  selectedContractId: string;

  startNewCareer: () => void;
  markIntroCompleted: () => void;
  selectContract: (contractId: string) => void;
  recordDeliveryCompletion: (input: DeliveryCompletionInput) => {
    leveledUp: boolean;
    newChapterUnlocked: number | null;
    nextContractId: string | null;
  };
  purchaseUpgrade: (category: UpgradeCategory) => boolean;
  selectOrBuyLivery: (liveryId: PaintLiveryId) => boolean;
  refuelTruck: (costInr?: number) => boolean;
  repairTruck: (costInr?: number) => boolean;
  addDrivenDistance: (deltaKm: number) => void;
  syncTruckVitals: (fuelPct: number, conditionPct: number) => void;
}

const INITIAL_CAREER_VALUES = {
  hasSave: false,
  introCompleted: false,
  playerLevel: 1,
  xp: 0,
  moneyInr: 1500,
  reputation: 15,
  completedDeliveries: 0,
  completedContractIds: [] as string[],
  totalDistanceKm: 0,
  truckFuelPct: 92,
  truckConditionPct: 86,
  currentChapter: 1,
  unlockedLocationIds: ['sharma-yard', 'rampur-store', 'devprayag-dhaba'],
  upgrades: { ...DEFAULT_TRUCK_UPGRADES, ownedLiveries: [...DEFAULT_TRUCK_UPGRADES.ownedLiveries] },
  selectedContractId: 'ch1-first-delivery',
};

function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(xp / 250) + 1);
}

function computeUnlockedChapter(completedDeliveries: number): number {
  let chapter = 1;
  for (const ch of STORY_CHAPTERS) {
    if (completedDeliveries >= ch.requiredDeliveries) {
      chapter = ch.number;
    }
  }
  return chapter;
}

export const useCareerStore = create<CareerStoreState>()(
  persist(
    (set, get) => ({
      ...INITIAL_CAREER_VALUES,

      startNewCareer: () =>
        set({
          ...INITIAL_CAREER_VALUES,
          hasSave: true,
          introCompleted: false,
          upgrades: {
            ...DEFAULT_TRUCK_UPGRADES,
            ownedLiveries: [...DEFAULT_TRUCK_UPGRADES.ownedLiveries],
          },
          unlockedLocationIds: [...INITIAL_CAREER_VALUES.unlockedLocationIds],
          completedContractIds: [],
        }),

      markIntroCompleted: () =>
        set({
          hasSave: true,
          introCompleted: true,
        }),

      selectContract: (contractId) =>
        set({
          hasSave: true,
          selectedContractId: contractId,
        }),

      recordDeliveryCompletion: (input) => {
        const state = get();
        const nextDeliveries = state.completedDeliveries + 1;
        const nextXp = state.xp + input.xpGain;
        const nextLevel = computeLevelFromXp(nextXp);
        const leveledUp = nextLevel > state.playerLevel;
        const nextChapter = Math.max(state.currentChapter, computeUnlockedChapter(nextDeliveries));
        const newChapterUnlocked = nextChapter > state.currentChapter ? nextChapter : null;

        const completedIds = state.completedContractIds.includes(input.contractId)
          ? state.completedContractIds
          : [...state.completedContractIds, input.contractId];

        const unlockedLocations = new Set(state.unlockedLocationIds);
        unlockedLocations.add(input.destinationId);
        if (nextChapter >= 3) unlockedLocations.add('pine-ridge-depot');
        if (nextChapter >= 4) unlockedLocations.add('cloud-pass-station');
        if (nextChapter >= 6) unlockedLocations.add('alpine-summit');

        const nextUnlockedContract =
          TRANSPORT_CONTRACTS.find(
            (c) => !completedIds.includes(c.id) && nextDeliveries >= c.requiredDeliveries,
          ) ??
          TRANSPORT_CONTRACTS.find((c) => nextDeliveries >= c.requiredDeliveries) ??
          TRANSPORT_CONTRACTS[0];

        set({
          hasSave: true,
          introCompleted: true,
          playerLevel: nextLevel,
          xp: nextXp,
          moneyInr: state.moneyInr + Math.round(input.payoutInr),
          reputation: Math.min(100, state.reputation + input.reputationGain),
          completedDeliveries: nextDeliveries,
          completedContractIds: completedIds,
          totalDistanceKm: Number((state.totalDistanceKm + input.distanceKm).toFixed(2)),
          truckFuelPct: Math.max(0, Math.min(100, Math.round(input.fuelPct))),
          truckConditionPct: Math.max(0, Math.min(100, Math.round(input.conditionPct))),
          currentChapter: nextChapter,
          unlockedLocationIds: Array.from(unlockedLocations),
          selectedContractId: nextUnlockedContract?.id ?? state.selectedContractId,
        });

        return {
          leveledUp,
          newChapterUnlocked,
          nextContractId: nextUnlockedContract?.id ?? null,
        };
      },

      purchaseUpgrade: (category) => {
        const state = get();
        const spec = TRUCK_UPGRADE_SPECS.find((u) => u.category === category);
        if (!spec) return false;

        const levelKey = `${category}Level` as
          | 'engineLevel'
          | 'brakesLevel'
          | 'suspensionLevel'
          | 'fuelTankLevel';
        const currentLvl = state.upgrades[levelKey];
        if (currentLvl >= spec.maxLevel) return false;

        const cost = spec.costsInr[currentLvl];
        if (cost === undefined || state.moneyInr < cost) return false;

        set({
          hasSave: true,
          moneyInr: state.moneyInr - cost,
          upgrades: {
            ...state.upgrades,
            [levelKey]: currentLvl + 1,
          },
        });
        return true;
      },

      selectOrBuyLivery: (liveryId) => {
        const state = get();
        const spec = PAINT_LIVERIES.find((l) => l.id === liveryId);
        if (!spec) return false;

        const alreadyOwned = state.upgrades.ownedLiveries.includes(liveryId);
        if (alreadyOwned) {
          set({
            hasSave: true,
            upgrades: { ...state.upgrades, paintLivery: liveryId },
          });
          return true;
        }

        if (state.moneyInr < spec.costInr) return false;
        set({
          hasSave: true,
          moneyInr: state.moneyInr - spec.costInr,
          upgrades: {
            ...state.upgrades,
            paintLivery: liveryId,
            ownedLiveries: [...state.upgrades.ownedLiveries, liveryId],
          },
        });
        return true;
      },

      refuelTruck: (costInr) => {
        const state = get();
        if (state.truckFuelPct >= 99) return false;
        const missingPct = 100 - state.truckFuelPct;
        const computedCost = costInr ?? Math.max(150, Math.round(missingPct * 12));
        if (state.moneyInr < computedCost) return false;

        set({
          hasSave: true,
          moneyInr: state.moneyInr - computedCost,
          truckFuelPct: 100,
        });
        return true;
      },

      repairTruck: (costInr) => {
        const state = get();
        if (state.truckConditionPct >= 99) return false;
        const damagePct = 100 - state.truckConditionPct;
        const computedCost = costInr ?? Math.max(200, Math.round(damagePct * 18));
        if (state.moneyInr < computedCost) return false;

        set({
          hasSave: true,
          moneyInr: state.moneyInr - computedCost,
          truckConditionPct: 100,
        });
        return true;
      },

      addDrivenDistance: (deltaKm) => {
        if (deltaKm <= 0 || !Number.isFinite(deltaKm)) return;
        set((state) => ({
          totalDistanceKm: Number((state.totalDistanceKm + deltaKm).toFixed(2)),
        }));
      },

      syncTruckVitals: (fuelPct, conditionPct) => {
        set({
          truckFuelPct: Math.max(0, Math.min(100, Math.round(fuelPct))),
          truckConditionPct: Math.max(0, Math.min(100, Math.round(conditionPct))),
        });
      },
    }),
    {
      name: 'tlh-career-save-v1',
      storage: createJSONStorage(() => safeStorage),
      merge: (persisted, current) => {
        const p = (persisted as Partial<CareerStoreState> | undefined) ?? {};
        return {
          ...current,
          ...p,
          upgrades: {
            ...DEFAULT_TRUCK_UPGRADES,
            ...(p.upgrades ?? {}),
            ownedLiveries:
              p.upgrades?.ownedLiveries && p.upgrades.ownedLiveries.length > 0
                ? p.upgrades.ownedLiveries
                : [...DEFAULT_TRUCK_UPGRADES.ownedLiveries],
          },
        };
      },
    },
  ),
);
