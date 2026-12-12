import type * as THREE from 'three';
import { clamp } from '@utils/math';
import type { RoadPath } from './RoadPath';

export type TrafficLaneId = 'uphill' | 'downhill';

export interface RoadLaneSample {
  distanceM: number;
  lane: TrafficLaneId;
  lateralOffsetM: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  yawRad: number;
  pitchRad: number;
  curvatureRadPerM: number;
  slopeGrade: number;
  advisedSpeedMs: number;
}

/**
 * Computes left-hand Indian mountain traffic lane positions, orientations, curvature,
 * and curve-aware speed limits directly from the Phase 03 continuous RoadPath.
 */
export class RoadLaneSampler {
  public readonly roadPath: RoadPath;
  public readonly laneOffsetM: number;
  private readonly sampleCurvatures: Float32Array;

  constructor(roadPath: RoadPath, laneOffsetM = 1.82) {
    this.roadPath = roadPath;
    this.laneOffsetM = laneOffsetM;
    this.sampleCurvatures = this.precomputeCurvatures();
  }

  public getTotalLengthM(): number {
    return this.roadPath.totalLength;
  }

  public getLaneOffset(lane: TrafficLaneId): number {
    // Indian Left-Hand Traffic: uphill (+tangent) keeps left (-rightNormal),
    // downhill (-tangent) keeps left from its own perspective (+rightNormal).
    return lane === 'uphill' ? -this.laneOffsetM : this.laneOffsetM;
  }

  public sampleLane(distanceM: number, lane: TrafficLaneId): RoadLaneSample {
    const safeD = Number.isFinite(distanceM) ? distanceM : 0;
    const clampedD = clamp(safeD, 0, this.roadPath.totalLength);
    const s = this.roadPath.sampleAtDistance(clampedD);
    const lat = this.getLaneOffset(lane);

    const x = s.x + s.rx * lat;
    const y = s.surfaceY;
    const z = s.z + s.rz * lat;

    const dirSign = lane === 'uphill' ? 1 : -1;
    const tx = s.tx * dirSign;
    const ty = s.ty * dirSign;
    const tz = s.tz * dirSign;

    const horiz = Math.max(1e-5, Math.hypot(tx, tz));
    const yawRad = Math.atan2(-tx, -tz);
    const pitchRad = Math.atan2(ty, horiz);

    const curvIdx = clamp(
      Math.round(
        (clampedD / Math.max(1, this.roadPath.totalLength)) * (this.sampleCurvatures.length - 1),
      ),
      0,
      this.sampleCurvatures.length - 1,
    );
    const curvature = this.sampleCurvatures[curvIdx] ?? 0;

    // Conservative Himalayan curve speed limit: v = sqrt(a_lat / k)
    const curveLimit = curvature > 0.004 ? Math.sqrt(2.35 / curvature) : 20.0;
    const gradeFactor = ty > 0.03 ? 0.88 : ty < -0.04 ? 0.84 : 1.0;
    const advisedSpeedMs = clamp(curveLimit * gradeFactor, 5.2, 16.8);

    return {
      distanceM: clampedD,
      lane,
      lateralOffsetM: lat,
      x,
      y,
      z,
      tx,
      ty,
      tz,
      yawRad,
      pitchRad,
      curvatureRadPerM: curvature,
      slopeGrade: s.slopeGrade * dirSign,
      advisedSpeedMs,
    };
  }

  public projectPositionToLane(pos: THREE.Vector3): {
    distanceM: number;
    lane: TrafficLaneId;
    lateralDistM: number;
  } {
    const nearest = this.roadPath.findNearest(pos.x, pos.z, Number.POSITIVE_INFINITY);
    if (!nearest) {
      return { distanceM: 0, lane: 'uphill', lateralDistM: 0 };
    }
    const dx = pos.x - nearest.sample.x;
    const dz = pos.z - nearest.sample.z;
    const signedLateral = dx * nearest.sample.rx + dz * nearest.sample.rz;
    const lane: TrafficLaneId = signedLateral <= 0 ? 'uphill' : 'downhill';
    return {
      distanceM: nearest.sample.distance,
      lane,
      lateralDistM: nearest.absLateralDist,
    };
  }

  private precomputeCurvatures(): Float32Array {
    const samples = this.roadPath.samples;
    const out = new Float32Array(samples.length);
    for (let i = 1; i < samples.length - 1; i++) {
      const a = samples[i - 1]!;
      const b = samples[i + 1]!;
      const ds = Math.max(1.0, b.distance - a.distance);
      const dot = clamp(a.tx * b.tx + a.tz * b.tz, -1, 1);
      const dTheta = Math.acos(dot);
      out[i] = dTheta / ds;
    }
    if (out.length > 2) {
      out[0] = out[1] ?? 0;
      out[out.length - 1] = out[out.length - 2] ?? 0;
    }
    return out;
  }
}
