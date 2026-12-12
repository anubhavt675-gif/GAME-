import * as THREE from 'three';
import type { TrafficSharedLightMaterials } from '@vehicles/traffic/TrafficVehicleModelLoader';
import type { ClonedTrafficRig } from '@vehicles/traffic/TrafficVehicleModelLoader';
import { TRAFFIC_SIM_CONSTANTS } from './TrafficConfig';

/**
 * Manages shared emissive headlight, rear position, and brake materials across all AI rigs,
 * plus at most 2 pooled lightweight non-shadow SpotLights on the closest active vehicles at night.
 */
export class TrafficLighting {
  private readonly shared: TrafficSharedLightMaterials;
  private readonly spotPool: Array<{ light: THREE.SpotLight; target: THREE.Object3D }> = [];

  constructor(shared: TrafficSharedLightMaterials, scene: THREE.Scene) {
    this.shared = shared;
    for (let i = 0; i < TRAFFIC_SIM_CONSTANTS.maxDynamicHeadlights; i++) {
      const target = new THREE.Object3D();
      target.name = `AITrafficBeamTarget_${i}`;
      const light = new THREE.SpotLight(0xfff1d0, 0, 44, Math.PI * 0.22, 0.6, 1.1);
      light.castShadow = false;
      light.target = target;
      light.visible = false;
      scene.add(target, light);
      this.spotPool.push({ light, target });
    }
  }

  public applyRigMaterials(rig: ClonedTrafficRig, headlightsOn: boolean, braking: boolean): void {
    const hMat = headlightsOn ? this.shared.headlightsOn : this.shared.headlightsOff;
    const rMat = headlightsOn ? this.shared.rearOn : this.shared.rearOff;
    const bMat = braking ? this.shared.brakeOn : this.shared.brakeOff;

    for (const m of rig.headlightMeshes) {
      if (m.material !== hMat) m.material = hMat;
    }
    for (const m of rig.rearMeshes) {
      if (m.material !== rMat) m.material = rMat;
    }
    for (const m of rig.brakeMeshes) {
      if (m.material !== bMat) m.material = bMat;
    }
  }

  public assignClosestDynamicBeams(
    vehicles: ReadonlyArray<{
      distToCameraM: number;
      position: THREE.Vector3;
      forward: THREE.Vector3;
      spec: { heightM: number; lengthM: number };
    }>,
    headlightsOn: boolean,
    allowDynamicLights: boolean,
  ): void {
    if (!headlightsOn || !allowDynamicLights) {
      for (const s of this.spotPool) {
        s.light.visible = false;
      }
      return;
    }

    let poolIdx = 0;
    for (const v of vehicles) {
      if (poolIdx >= this.spotPool.length) break;
      if (v.distToCameraM > TRAFFIC_SIM_CONSTANTS.dynamicHeadlightDistanceM) continue;
      const slot = this.spotPool[poolIdx++]!;
      slot.light.visible = true;
      slot.light.intensity = 18.0;
      slot.light.position.set(
        v.position.x + v.forward.x * (v.spec.lengthM * 0.48),
        v.position.y + Math.min(1.15, v.spec.heightM * 0.42),
        v.position.z + v.forward.z * (v.spec.lengthM * 0.48),
      );
      slot.target.position.set(
        v.position.x + v.forward.x * (v.spec.lengthM * 0.5 + 22),
        v.position.y - 0.35,
        v.position.z + v.forward.z * (v.spec.lengthM * 0.5 + 22),
      );
    }

    for (let i = poolIdx; i < this.spotPool.length; i++) {
      this.spotPool[i]!.light.visible = false;
    }
  }

  public dispose(): void {
    for (const s of this.spotPool) {
      s.light.removeFromParent();
      s.target.removeFromParent();
      s.light.dispose();
    }
    this.spotPool.length = 0;
  }
}
