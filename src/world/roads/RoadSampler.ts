import * as THREE from 'three';
import type { RoadPath } from './RoadPath';
import type { RoadNearestQueryResult, RoadSample } from './RoadTypes';

export class RoadSampler {
  private readonly roadPath: RoadPath;

  constructor(roadPath: RoadPath) {
    this.roadPath = roadPath;
  }

  public getRoadPositionAt(distance: number, out = new THREE.Vector3()): THREE.Vector3 {
    const s = this.roadPath.sampleAtDistance(distance);
    return out.set(s.x, s.surfaceY, s.z);
  }

  public getRoadDirectionAt(distance: number, out = new THREE.Vector3()): THREE.Vector3 {
    const s = this.roadPath.sampleAtDistance(distance);
    return out.set(s.tx, s.ty, s.tz).normalize();
  }

  public getRoadElevationAt(distance: number): number {
    return this.roadPath.sampleAtDistance(distance).surfaceY;
  }

  public getNearestRoadPoint(
    position: THREE.Vector3 | { x: number; z: number },
  ): RoadNearestQueryResult {
    const res = this.roadPath.findNearest(position.x, position.z, Number.POSITIVE_INFINITY);
    if (!res) {
      throw new Error('RoadSampler failed to find nearest road point.');
    }
    return res;
  }

  public getRoadWidthAt(distance: number): number {
    return this.roadPath.sampleAtDistance(distance).width;
  }

  public getRoadSlopeAt(distance: number): number {
    const s = this.roadPath.sampleAtDistance(distance);
    return (s.slopeRad * 180) / Math.PI;
  }

  public getRoadGradeAt(distance: number): number {
    return this.roadPath.sampleAtDistance(distance).slopeGrade;
  }

  public getRouteLength(): number {
    return this.roadPath.totalLength;
  }

  public getSampleAt(distance: number): RoadSample {
    return this.roadPath.sampleAtDistance(distance);
  }

  /**
   * Computes Y-axis yaw (radians) so a vehicle whose local forward axis is -Z faces along road direction.
   */
  public getRoadYawAt(distance: number): number {
    const s = this.roadPath.sampleAtDistance(distance);
    return Math.atan2(-s.tx, -s.tz);
  }

  public isOnRoad(x: number, z: number, extraMarginM = 0.5): boolean {
    const nearest = this.roadPath.findNearest(
      x,
      z,
      this.roadPath.config.roadWidth * 0.5 + this.roadPath.config.shoulderWidth + extraMarginM,
    );
    if (!nearest) return false;
    return nearest.absLateralDist <= nearest.sample.width * 0.5 + extraMarginM;
  }
}
