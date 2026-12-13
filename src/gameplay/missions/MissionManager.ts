import type * as THREE from 'three';
import type { EventBus } from '@core/EventBus';
import {
  getContractById,
  type TransportContract,
} from '@gameplay/story/StoryData';

export type MissionPhase =
  | 'idle'
  | 'intro'
  | 'start_engine'
  | 'load_cargo'
  | 'exit_yard'
  | 'en_route'
  | 'park_delivery'
  | 'completed';

export interface MissionObjectiveItem {
  id: string;
  label: string;
  done: boolean;
  active: boolean;
}

export interface MissionCompletionSummary {
  contractId: string;
  contractTitle: string;
  customer: string;
  cargoName: string;
  destinationLabel: string;
  baseRewardInr: number;
  conditionBonusInr: number;
  totalPayoutInr: number;
  distanceKm: number;
  fuelUsedPct: number;
  cargoIntegrityPct: number;
  elapsedSeconds: number;
  xpGain: number;
  reputationGain: number;
}

export interface ActiveMissionSnapshot {
  contractId: string;
  title: string;
  chapter: number;
  customer: string;
  originLabel: string;
  destinationLabel: string;
  destinationId: string;
  cargoName: string;
  cargoWeightKg: number;
  rewardInr: number;
  phase: MissionPhase;
  statusLabel: string;
  currentInstruction: string;
  objectives: MissionObjectiveItem[];
  remainingDistanceM: number;
  totalDistanceM: number;
  progress01: number;
  navBearingDeg: number;
  cargoIntegrityPct: number;
  elapsedSeconds: number;
  destinationPos: { x: number; z: number } | null;
  actionPrompt: string | null;
  completionSummary: MissionCompletionSummary | null;
}

export interface MissionAnchors {
  cargoBayPos: THREE.Vector3;
  yardExitPos: THREE.Vector3;
  destinationPos: THREE.Vector3;
}

export interface MissionTickInput {
  dt: number;
  truckPos: THREE.Vector3;
  truckHeadingDeg: number;
  speedKmh: number;
  engineRunning: boolean;
  fuelPct: number;
  roadDistanceM: number;
  lookAheadPoint: { x: number; z: number } | null;
  collisionImpactImpulse?: number;
}

export interface MissionTickResult {
  beaconTarget: THREE.Vector3 | null;
  beaconTone: 'amber' | 'green' | 'blue';
  cargoLoadedJustNow: boolean;
  completedJustNow: MissionCompletionSummary | null;
}

/**
 * Coordinates the complete gameplay loop & objective progression for THE LAST HIGHWAY:
 * Start Engine -> Load Cargo -> Exit Sharma Transport Yard -> Follow Navigation -> Park & Deliver.
 */
export class MissionManager {
  private readonly eventBus: EventBus;
  private contract: TransportContract;
  private phase: MissionPhase = 'idle';
  private anchors: MissionAnchors | null = null;

  private cargoLoaded = false;
  private cargoIntegrityPct = 100;
  private startFuelPct = 100;
  private elapsedSeconds = 0;
  private parkHoldS = 0;
  private completionSummary: MissionCompletionSummary | null = null;
  private pendingCargoLoadRequest = false;

  private navBearingDeg = 0;
  private remainingDistanceM = 5000;
  private actionPrompt: string | null = null;

  constructor(eventBus: EventBus, initialContractId = 'ch1-first-delivery') {
    this.eventBus = eventBus;
    this.contract = getContractById(initialContractId);
    this.remainingDistanceM = Math.round(this.contract.distanceKm * 1000);
  }

  public startContract(
    contractId: string,
    anchors: MissionAnchors,
    options: { withIntro: boolean; currentFuelPct: number },
  ): void {
    this.contract = getContractById(contractId);
    this.anchors = anchors;
    this.phase = options.withIntro ? 'intro' : 'start_engine';
    this.cargoLoaded = false;
    this.cargoIntegrityPct = 100;
    this.startFuelPct = options.currentFuelPct;
    this.elapsedSeconds = 0;
    this.parkHoldS = 0;
    this.completionSummary = null;
    this.pendingCargoLoadRequest = false;
    this.remainingDistanceM = Math.round(this.contract.distanceKm * 1000);
    this.actionPrompt = this.phase === 'start_engine' ? 'Press [E] to Start Engine' : null;
  }

  public finishIntro(): void {
    if (this.phase === 'intro') {
      this.phase = 'start_engine';
      this.actionPrompt = 'Press [E] to Start Engine';
      this.eventBus.emit('mission:notification', {
        title: `Contract Active: ${this.contract.title}`,
        body: `Start the engine [E] and pull into the Cargo Warehouse bay to load ${this.contract.cargoName}.`,
        tone: 'info',
      });
    }
  }

  public requestLoadCargo(): boolean {
    if (this.phase !== 'load_cargo') return false;
    this.pendingCargoLoadRequest = true;
    return true;
  }

  public getPhase(): MissionPhase {
    return this.phase;
  }

  public getContract(): TransportContract {
    return this.contract;
  }

  public applyCargoDamage(deltaPct: number): void {
    if (this.phase !== 'en_route' && this.phase !== 'park_delivery') return;
    if (deltaPct <= 0) return;
    this.cargoIntegrityPct = Math.max(40, Number((this.cargoIntegrityPct - deltaPct).toFixed(1)));
  }

  public update(input: MissionTickInput): MissionTickResult {
    const result: MissionTickResult = {
      beaconTarget: null,
      beaconTone: 'amber',
      cargoLoadedJustNow: false,
      completedJustNow: null,
    };

    if (!this.anchors || this.phase === 'idle' || this.phase === 'completed') {
      return result;
    }

    if (this.phase === 'intro') {
      result.beaconTarget = this.anchors.cargoBayPos;
      result.beaconTone = 'blue';
      return result;
    }

    this.elapsedSeconds += input.dt;
    this.actionPrompt = null;

    const distToCargo = Math.hypot(
      input.truckPos.x - this.anchors.cargoBayPos.x,
      input.truckPos.z - this.anchors.cargoBayPos.z,
    );
    const distToExit = Math.hypot(
      input.truckPos.x - this.anchors.yardExitPos.x,
      input.truckPos.z - this.anchors.yardExitPos.z,
    );
    const distToDest = Math.hypot(
      input.truckPos.x - this.anchors.destinationPos.x,
      input.truckPos.z - this.anchors.destinationPos.z,
    );

    if (this.phase === 'start_engine') {
      this.actionPrompt = 'Press [E] to Start Engine';
      result.beaconTarget = this.anchors.cargoBayPos;
      result.beaconTone = 'blue';
      this.navBearingDeg = this.computeRelativeBearing(
        input.truckPos,
        input.truckHeadingDeg,
        this.anchors.cargoBayPos.x,
        this.anchors.cargoBayPos.z,
      );
      if (input.engineRunning) {
        this.phase = 'load_cargo';
        this.eventBus.emit('mission:notification', {
          title: 'Engine Running',
          body: 'Drive forward to the Cargo Warehouse bay to load cargo.',
          tone: 'info',
        });
      }
      return result;
    }

    if (this.phase === 'load_cargo') {
      result.beaconTarget = this.anchors.cargoBayPos;
      result.beaconTone = distToCargo <= 10.5 ? 'green' : 'amber';
      this.navBearingDeg = this.computeRelativeBearing(
        input.truckPos,
        input.truckHeadingDeg,
        this.anchors.cargoBayPos.x,
        this.anchors.cargoBayPos.z,
      );

      if (distToCargo <= 12.0) {
        this.actionPrompt = 'Press [F] to Load Cargo (or stop inside bay)';
      }

      const autoLoadInBay = distToCargo <= 8.5 && input.speedKmh < 8;
      const manualLoad = this.pendingCargoLoadRequest && distToCargo <= 16.0;
      this.pendingCargoLoadRequest = false;

      if (autoLoadInBay || manualLoad) {
        this.cargoLoaded = true;
        this.phase = 'exit_yard';
        result.cargoLoadedJustNow = true;
        this.eventBus.emit('mission:notification', {
          title: 'Cargo Loaded',
          body: `${this.contract.cargoName} (${(this.contract.cargoWeightKg / 1000).toFixed(1)} t) secured. Exit Sharma Transport Yard onto NH-58.`,
          tone: 'success',
        });
      }
      return result;
    }

    if (this.phase === 'exit_yard') {
      result.beaconTarget = this.anchors.yardExitPos;
      result.beaconTone = 'amber';
      this.navBearingDeg = this.computeRelativeBearing(
        input.truckPos,
        input.truckHeadingDeg,
        this.anchors.yardExitPos.x,
        this.anchors.yardExitPos.z,
      );

      if (distToExit <= 8.0 || input.roadDistanceM >= 55) {
        this.phase = 'en_route';
        this.eventBus.emit('mission:notification', {
          title: 'Mission Started',
          body: `Follow GPS navigation ${this.contract.distanceKm.toFixed(1)} km to ${this.contract.destinationLabel}.`,
          tone: 'info',
        });
      }
      return result;
    }

    // En route & park_delivery share live distance and navigation arrow
    const roadRem = Math.max(0, this.contract.destinationRoadDistM - input.roadDistanceM);
    this.remainingDistanceM = Math.round(Math.min(roadRem, distToDest < 120 ? distToDest : roadRem));

    const navTargetX =
      distToDest < 110 || !input.lookAheadPoint
        ? this.anchors.destinationPos.x
        : input.lookAheadPoint.x;
    const navTargetZ =
      distToDest < 110 || !input.lookAheadPoint
        ? this.anchors.destinationPos.z
        : input.lookAheadPoint.z;
    this.navBearingDeg = this.computeRelativeBearing(
      input.truckPos,
      input.truckHeadingDeg,
      navTargetX,
      navTargetZ,
    );

    result.beaconTarget = this.anchors.destinationPos;

    if (this.phase === 'en_route') {
      result.beaconTone = 'amber';
      if (distToDest <= 75 || roadRem <= 75) {
        this.phase = 'park_delivery';
        this.eventBus.emit('mission:notification', {
          title: `Approaching ${this.contract.destinationLabel}`,
          body: 'Slow down and park inside the highlighted green delivery zone.',
          tone: 'info',
        });
      }
      return result;
    }

    if (this.phase === 'park_delivery') {
      const inZone = distToDest <= 15.0;
      result.beaconTone = inZone ? 'green' : 'amber';
      if (inZone) {
        this.actionPrompt =
          input.speedKmh <= 4 ? 'Completing delivery...' : 'Inside Delivery Zone — Come to a stop';
        if (input.speedKmh <= 4.5) {
          this.parkHoldS += input.dt;
          if (this.parkHoldS >= 0.45) {
            this.phase = 'completed';
            const integrityRatio = this.cargoIntegrityPct / 100;
            const conditionBonusInr =
              integrityRatio >= 0.95 ? Math.round(this.contract.rewardInr * 0.1) : 0;
            const summary: MissionCompletionSummary = {
              contractId: this.contract.id,
              contractTitle: this.contract.title,
              customer: this.contract.customer,
              cargoName: this.contract.cargoName,
              destinationLabel: this.contract.destinationLabel,
              baseRewardInr: this.contract.rewardInr,
              conditionBonusInr,
              totalPayoutInr: this.contract.rewardInr + conditionBonusInr,
              distanceKm: this.contract.distanceKm,
              fuelUsedPct: Math.max(0, Number((this.startFuelPct - input.fuelPct).toFixed(1))),
              cargoIntegrityPct: Math.round(this.cargoIntegrityPct),
              elapsedSeconds: Math.round(this.elapsedSeconds),
              xpGain: this.contract.xpReward,
              reputationGain: this.contract.reputationReward,
            };
            this.completionSummary = summary;
            result.completedJustNow = summary;
            result.beaconTarget = null;
            this.eventBus.emit('mission:notification', {
              title: 'Delivery Complete!',
              body: `Earned ₹${summary.totalPayoutInr.toLocaleString('en-IN')} from ${this.contract.customer}.`,
              tone: 'success',
            });
          }
        } else {
          this.parkHoldS = 0;
        }
      } else {
        this.parkHoldS = 0;
      }
    }

    return result;
  }

  public getSnapshot(): ActiveMissionSnapshot {
    const totalM = Math.max(100, Math.round(this.contract.distanceKm * 1000));
    const progress01 =
      this.phase === 'completed'
        ? 1
        : this.phase === 'en_route' || this.phase === 'park_delivery'
          ? Math.max(0, Math.min(1, 1 - this.remainingDistanceM / totalM))
          : 0;

    const phaseOrder: MissionPhase[] = [
      'start_engine',
      'load_cargo',
      'exit_yard',
      'en_route',
      'park_delivery',
      'completed',
    ];
    const currentIdx = phaseOrder.indexOf(this.phase);

    const objectives: MissionObjectiveItem[] = [
      {
        id: 'obj-engine',
        label: 'Start the truck [E]',
        done: currentIdx > 0,
        active: this.phase === 'start_engine',
      },
      {
        id: 'obj-cargo',
        label: `Load ${this.contract.cargoName} at Warehouse`,
        done: this.cargoLoaded || currentIdx > 1,
        active: this.phase === 'load_cargo',
      },
      {
        id: 'obj-exit',
        label: 'Exit Sharma Transport Yard onto NH-58',
        done: currentIdx > 2,
        active: this.phase === 'exit_yard',
      },
      {
        id: 'obj-drive',
        label: `Follow navigation to ${this.contract.destinationLabel}`,
        done: currentIdx > 3,
        active: this.phase === 'en_route',
      },
      {
        id: 'obj-park',
        label: 'Park inside the delivery zone & stop',
        done: this.phase === 'completed',
        active: this.phase === 'park_delivery',
      },
    ];

    const statusLabelMap: Record<MissionPhase, string> = {
      idle: 'STANDBY',
      intro: 'BRIEFING',
      start_engine: 'YARD · IGNITION',
      load_cargo: 'YARD · LOADING BAY',
      exit_yard: 'EXITING YARD',
      en_route: 'EN ROUTE',
      park_delivery: 'DELIVERY ZONE',
      completed: 'DELIVERED',
    };

    const activeObj = objectives.find((o) => o.active);
    const currentInstruction =
      this.phase === 'completed'
        ? `Delivered to ${this.contract.destinationLabel}`
        : activeObj?.label ?? `Deliver ${this.contract.cargoName}`;

    return {
      contractId: this.contract.id,
      title: this.contract.title,
      chapter: this.contract.chapter,
      customer: this.contract.customer,
      originLabel: this.contract.originLabel,
      destinationLabel: this.contract.destinationLabel,
      destinationId: this.contract.destinationId,
      cargoName: this.contract.cargoName,
      cargoWeightKg: this.contract.cargoWeightKg,
      rewardInr: this.contract.rewardInr,
      phase: this.phase,
      statusLabel: statusLabelMap[this.phase],
      currentInstruction,
      objectives,
      remainingDistanceM: this.remainingDistanceM,
      totalDistanceM: totalM,
      progress01,
      navBearingDeg: this.navBearingDeg,
      cargoIntegrityPct: Math.round(this.cargoIntegrityPct),
      elapsedSeconds: Math.round(this.elapsedSeconds),
      destinationPos: this.anchors
        ? { x: this.anchors.destinationPos.x, z: this.anchors.destinationPos.z }
        : null,
      actionPrompt: this.actionPrompt,
      completionSummary: this.completionSummary,
    };
  }

  private computeRelativeBearing(
    fromPos: THREE.Vector3,
    truckHeadingDeg: number,
    targetX: number,
    targetZ: number,
  ): number {
    const dx = targetX - fromPos.x;
    const dz = targetZ - fromPos.z;
    // Matches GameEngine headingDeg convention: atan2(fwd.x, -fwd.z)
    const targetWorldDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
    let rel = (targetWorldDeg - truckHeadingDeg + 540) % 360 - 180;
    if (!Number.isFinite(rel)) rel = 0;
    return Math.round(rel);
  }
}
