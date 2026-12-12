import type * as THREE from 'three';
import { clamp } from '@utils/math';
import type { RoadLaneSample, TrafficLaneId } from '@world/roads/RoadLaneSampler';
import type { TrafficCategorySpec } from './TrafficTypes';

export interface LeadObstacleResult {
  hasObstacle: boolean;
  gapM: number;
  leadSpeedMs: number;
  isPlayer: boolean;
}

export interface BehaviorStepOutput {
  targetSpeedMs: number;
  nextSpeedMs: number;
  braking: boolean;
}

/**
 * Pure lane-relative obstacle detection and smooth Intelligent-Driver-inspired motion solver
 * keeping AI vehicles safe behind slower cars, hairpin curves, and the player truck.
 */
export class TrafficBehavior {
  public static findClosestLeadObstacle(params: {
    egoDistanceM: number;
    egoLane: TrafficLaneId;
    egoLengthM: number;
    egoPos: THREE.Vector3;
    egoForward: THREE.Vector3;
    others: ReadonlyArray<{
      id: string;
      active: boolean;
      lane: TrafficLaneId;
      distanceM: number;
      lengthM: number;
      speedMs: number;
    }>;
    egoId: string;
    playerDistanceM: number | null;
    playerLane: TrafficLaneId | null;
    playerLateralM: number;
    playerPos: THREE.Vector3 | null;
    playerSpeedMs: number;
  }): LeadObstacleResult {
    let bestGap = Number.POSITIVE_INFINITY;
    let bestSpeed = 0;
    let bestIsPlayer = false;

    const dirSign = params.egoLane === 'uphill' ? 1 : -1;

    for (const o of params.others) {
      if (!o.active || o.id === params.egoId || o.lane !== params.egoLane) continue;
      const rawDistAhead = (o.distanceM - params.egoDistanceM) * dirSign;
      if (rawDistAhead <= 0 || rawDistAhead > 95) continue;
      const bumperGap = rawDistAhead - (params.egoLengthM * 0.5 + o.lengthM * 0.5);
      if (bumperGap < bestGap) {
        bestGap = bumperGap;
        bestSpeed = o.speedMs;
        bestIsPlayer = false;
      }
    }

    // Check player truck via both road-lane projection AND direct 3D forward cone (handles wide/angled stops!)
    if (params.playerPos) {
      const dx = params.playerPos.x - params.egoPos.x;
      const dz = params.playerPos.z - params.egoPos.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist < 90) {
        const fwdDot =
          (dx * params.egoForward.x + dz * params.egoForward.z) / Math.max(1e-4, horizDist);
        const sideDist = Math.abs(-dx * params.egoForward.z + dz * params.egoForward.x);
        const sameLaneOrBlocked =
          (params.playerLane === params.egoLane && params.playerLateralM < 3.6) || sideDist < 2.95;

        if (fwdDot > 0.45 && sameLaneOrBlocked) {
          const bumperGap = horizDist - (params.egoLengthM * 0.5 + 4.3);
          if (bumperGap < bestGap) {
            bestGap = bumperGap;
            bestSpeed = params.playerSpeedMs;
            bestIsPlayer = true;
          }
        }
      }
    }

    if (!Number.isFinite(bestGap)) {
      return {
        hasObstacle: false,
        gapM: Number.POSITIVE_INFINITY,
        leadSpeedMs: 0,
        isPlayer: false,
      };
    }

    return {
      hasObstacle: true,
      gapM: Math.max(0, bestGap),
      leadSpeedMs: bestSpeed,
      isPlayer: bestIsPlayer,
    };
  }

  public static computeStep(params: {
    dt: number;
    currentSpeedMs: number;
    spec: TrafficCategorySpec;
    laneSample: RoadLaneSample;
    lookAheadSample: RoadLaneSample;
    speedPreferenceScale: number;
    weatherSpeedScale: number;
    followingGapScale: number;
    lead: LeadObstacleResult;
  }): BehaviorStepOutput {
    const { spec, laneSample, lookAheadSample, lead } = params;
    const baseMaxMs = (spec.maxSpeedKmh / 3.6) * params.speedPreferenceScale;
    const roadSpeedMs =
      Math.min(laneSample.advisedSpeedMs, lookAheadSample.advisedSpeedMs) * spec.curveCaution;

    let desiredMs = Math.min(baseMaxMs, roadSpeedMs) * params.weatherSpeedScale;
    const safeGapM = spec.minGapM * params.followingGapScale;

    if (lead.hasObstacle) {
      if (lead.gapM <= Math.max(3.5, safeGapM * 0.45)) {
        desiredMs = 0;
      } else if (lead.gapM < safeGapM * 2.4) {
        const t = clamp((lead.gapM - safeGapM * 0.45) / (safeGapM * 1.95), 0, 1);
        const matchSpeed = Math.max(0, lead.leadSpeedMs * 0.96);
        desiredMs = Math.min(desiredMs, matchSpeed + (desiredMs - matchSpeed) * t);
      }
    }

    const diff = desiredMs - params.currentSpeedMs;
    const maxAccel = diff >= 0 ? spec.accelMs2 : spec.brakeMs2;
    const stepDelta = clamp(diff, -maxAccel * params.dt, maxAccel * params.dt);
    const nextSpeedMs = Math.max(0, params.currentSpeedMs + stepDelta);

    const braking =
      desiredMs < params.currentSpeedMs - 0.65 ||
      (nextSpeedMs < 0.4 && lead.hasObstacle && lead.gapM < safeGapM * 1.6);

    return {
      targetSpeedMs: desiredMs,
      nextSpeedMs,
      braking,
    };
  }
}
