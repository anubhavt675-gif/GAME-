import * as THREE from 'three';
import type { RoadManager } from './RoadManager';
import { RoadLaneSampler, type TrafficLaneId } from './RoadLaneSampler';

export interface LaneValidationResult {
  valid: boolean;
  uphillPoints: number;
  downhillPoints: number;
  minSeparationM: number;
}

/**
 * Coordinates AI traffic lane sampling and optional development lane-centerline
 * visualization inside the Three.js scene.
 */
export class RoadLaneManager {
  public readonly sampler: RoadLaneSampler;
  private debugGroup: THREE.Group | null = null;
  private debugVisible = false;

  constructor(roadManager: RoadManager, laneOffsetM = 1.82) {
    this.sampler = new RoadLaneSampler(roadManager.roadPath, laneOffsetM);
  }

  public validateContinuity(): LaneValidationResult {
    const len = this.sampler.getTotalLengthM();
    let uphillPoints = 0;
    let downhillPoints = 0;
    let minSep = Number.POSITIVE_INFINITY;

    for (let d = 0; d <= len; d += 25) {
      const up = this.sampler.sampleLane(d, 'uphill');
      const dn = this.sampler.sampleLane(d, 'downhill');
      if (!Number.isFinite(up.x) || !Number.isFinite(dn.x)) {
        return { valid: false, uphillPoints, downhillPoints, minSeparationM: 0 };
      }
      uphillPoints++;
      downhillPoints++;
      const sep = Math.hypot(up.x - dn.x, up.z - dn.z);
      if (sep < minSep) minSep = sep;
    }
    return {
      valid: uphillPoints > 10 && minSep >= 3.0,
      uphillPoints,
      downhillPoints,
      minSeparationM: Number(minSep.toFixed(2)),
    };
  }

  public buildDebugOverlay(scene: THREE.Scene): THREE.Group {
    if (this.debugGroup) return this.debugGroup;
    const group = new THREE.Group();
    group.name = 'TrafficLaneDebugOverlay';

    const createLine = (lane: TrafficLaneId, hex: number) => {
      const pts: THREE.Vector3[] = [];
      const len = this.sampler.getTotalLengthM();
      for (let d = 0; d <= len; d += 12) {
        const s = this.sampler.sampleLane(d, lane);
        pts.push(new THREE.Vector3(s.x, s.y + 0.16, s.z));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: hex });
      return new THREE.Line(geo, mat);
    };

    group.add(createLine('uphill', 0x38bdf8));
    group.add(createLine('downhill', 0xf97316));
    group.visible = this.debugVisible;
    scene.add(group);
    this.debugGroup = group;
    return group;
  }

  public setDebugVisible(visible: boolean, scene?: THREE.Scene): void {
    this.debugVisible = visible;
    if (visible && !this.debugGroup && scene) {
      this.buildDebugOverlay(scene);
    }
    if (this.debugGroup) {
      this.debugGroup.visible = visible;
    }
  }

  public isDebugVisible(): boolean {
    return this.debugVisible;
  }

  public dispose(): void {
    if (this.debugGroup) {
      this.debugGroup.removeFromParent();
      this.debugGroup.traverse((o) => {
        if (o instanceof THREE.Line) {
          o.geometry.dispose();
          if (o.material instanceof THREE.Material) o.material.dispose();
        }
      });
      this.debugGroup = null;
    }
  }
}
