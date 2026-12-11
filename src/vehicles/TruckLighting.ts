import * as THREE from 'three';
import type { InputState } from '@/types/input';
import type { QualityProfile } from '@/types/graphics';
import type { TruckLightingState, TurnSignalState } from './TruckConfig';

export type HeadlightMode = 'off' | 'low' | 'high';

/**
 * Drives truck headlight (Off / Low Beam / High Beam), tail/brake, reverse, marker, and turn/hazard emissive states,
 * plus a non-shadow-casting forward headlight illumination beam illuminating the road ahead at dusk/night.
 */
export class TruckLighting {
  private readonly headlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly markerMats: THREE.MeshStandardMaterial[] = [];
  private readonly brakeMats: THREE.MeshStandardMaterial[] = [];
  private readonly reverseMats: THREE.MeshStandardMaterial[] = [];
  private readonly leftIndicatorMats: THREE.MeshStandardMaterial[] = [];
  private readonly rightIndicatorMats: THREE.MeshStandardMaterial[] = [];

  private forwardBeam: THREE.SpotLight | null = null;
  private beamTarget: THREE.Object3D | null = null;

  private headlightMode: HeadlightMode = 'low';
  private headlightsOn = true;
  private turnSignal: TurnSignalState = 'off';
  private hazardLightsOn = false;
  private blinkTimerS = 0;
  private indicatorBlinkOn = false;
  private lastBraking = false;
  private lastReversing = false;
  private qualityPresetAllowsStrongBeam = true;

  public bindRig(
    rigRoot: THREE.Object3D,
    nodes: {
      headlights: THREE.Object3D | null;
      brakeLights: THREE.Object3D | null;
      indicators: THREE.Object3D | null;
    },
    visualOffsetY: number,
    profile: QualityProfile,
  ): void {
    this.clearBindings();

    const collectByMaterialName = (root: THREE.Object3D | null): void => {
      if (!root) return;
      root.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
          const mname = mat.name;
          if (mname.includes('Headlight')) {
            this.pushUnique(this.headlightMats, mat);
          } else if (mname.includes('RoofMarker')) {
            this.pushUnique(this.markerMats, mat);
          } else if (mname.includes('Brake')) {
            this.pushUnique(this.brakeMats, mat);
          } else if (mname.includes('Reverse')) {
            this.pushUnique(this.reverseMats, mat);
          } else if (mname.includes('IndicatorLeft')) {
            this.pushUnique(this.leftIndicatorMats, mat);
          } else if (mname.includes('IndicatorRight')) {
            this.pushUnique(this.rightIndicatorMats, mat);
          } else if (root === nodes.headlights) {
            this.pushUnique(this.headlightMats, mat);
          } else if (root === nodes.brakeLights) {
            this.pushUnique(this.brakeMats, mat);
          } else if (root === nodes.indicators) {
            if (child.position.x < 0) {
              this.pushUnique(this.leftIndicatorMats, mat);
            } else {
              this.pushUnique(this.rightIndicatorMats, mat);
            }
          }
        }
      });
    };

    collectByMaterialName(nodes.headlights);
    collectByMaterialName(nodes.brakeLights);
    collectByMaterialName(nodes.indicators);

    // Fallback scan across entire rig in case an imported GLB placed lenses outside light groups
    if (this.brakeMats.length === 0 || this.headlightMats.length === 0) {
      collectByMaterialName(rigRoot);
    }

    // Single lightweight non-shadow-casting forward headlight fill beam for HIGH/ULTRA
    this.beamTarget = new THREE.Object3D();
    this.beamTarget.name = 'TruckHeadlightTarget';
    this.beamTarget.position.set(0, -0.35 + visualOffsetY, -34);

    this.forwardBeam = new THREE.SpotLight(0xfff0cc, 0, 88, Math.PI * 0.25, 0.58, 0.72);
    this.forwardBeam.name = 'TruckHeadlightFill';
    this.forwardBeam.castShadow = false;
    this.forwardBeam.position.set(0, 1.32 + visualOffsetY, -4.15);
    this.forwardBeam.target = this.beamTarget;

    rigRoot.parent?.add(this.beamTarget);
    rigRoot.parent?.add(this.forwardBeam);

    this.applyQuality(profile);
    this.applyEmissives(false, false);
  }

  private pushUnique(list: THREE.MeshStandardMaterial[], mat: THREE.MeshStandardMaterial): void {
    if (!list.includes(mat)) {
      list.push(mat);
    }
  }

  public applyQuality(profile: QualityProfile): void {
    this.qualityPresetAllowsStrongBeam = profile.preset !== 'LOW';
    this.syncBeamParams();
  }

  private syncBeamParams(): void {
    if (!this.forwardBeam) return;
    if (!this.headlightsOn || this.headlightMode === 'off') {
      this.forwardBeam.intensity = 0;
      return;
    }
    const baseScale = this.qualityPresetAllowsStrongBeam ? 1.0 : 0.45;
    if (this.headlightMode === 'high') {
      this.forwardBeam.intensity = 52.0 * baseScale;
      this.forwardBeam.distance = this.qualityPresetAllowsStrongBeam ? 115 : 64;
      this.forwardBeam.angle = Math.PI * 0.21;
    } else {
      this.forwardBeam.intensity = 28.0 * baseScale;
      this.forwardBeam.distance = this.qualityPresetAllowsStrongBeam ? 72 : 44;
      this.forwardBeam.angle = Math.PI * 0.26;
    }
  }

  public setHeadlights(on: boolean): boolean {
    this.headlightsOn = on;
    this.headlightMode = on ? (this.headlightMode === 'off' ? 'low' : this.headlightMode) : 'off';
    this.applyEmissives(this.lastBraking, this.lastReversing);
    return this.headlightsOn;
  }

  public setHeadlightMode(mode: HeadlightMode): HeadlightMode {
    this.headlightMode = mode;
    this.headlightsOn = mode !== 'off';
    this.applyEmissives(this.lastBraking, this.lastReversing);
    return this.headlightMode;
  }

  public getHeadlightMode(): HeadlightMode {
    return this.headlightMode;
  }

  public cycleHeadlightMode(): HeadlightMode {
    if (this.headlightMode === 'off') {
      return this.setHeadlightMode('low');
    }
    if (this.headlightMode === 'low') {
      return this.setHeadlightMode('high');
    }
    return this.setHeadlightMode('off');
  }

  public toggleHeadlights(): boolean {
    this.cycleHeadlightMode();
    return this.headlightsOn;
  }

  public setTurnSignal(signal: TurnSignalState): void {
    this.turnSignal = signal;
    this.hazardLightsOn = signal === 'hazard';
    if (signal === 'off') {
      this.blinkTimerS = 0;
      this.indicatorBlinkOn = false;
    } else {
      this.indicatorBlinkOn = true;
      this.blinkTimerS = 0;
    }
    this.applyEmissives(this.lastBraking, this.lastReversing);
  }

  public toggleTurnSignal(side: 'left' | 'right'): TurnSignalState {
    if (this.hazardLightsOn) {
      this.hazardLightsOn = false;
      this.setTurnSignal(side);
      return this.turnSignal;
    }
    this.setTurnSignal(this.turnSignal === side ? 'off' : side);
    return this.turnSignal;
  }

  public toggleHazards(): boolean {
    if (this.hazardLightsOn) {
      this.setTurnSignal('off');
    } else {
      this.setTurnSignal('hazard');
    }
    return this.hazardLightsOn;
  }

  public update(
    dt: number,
    input: InputState,
    signedSpeedMs: number,
    override?: { braking: boolean; reversing: boolean },
  ): void {
    const braking = override ? override.braking : input.brake > 0.1 || input.handbrake;
    const reversing = override
      ? override.reversing
      : signedSpeedMs < -0.2 || (input.brake > 0.15 && signedSpeedMs <= 0.15);

    this.lastBraking = braking;
    this.lastReversing = reversing;

    const blinkingActive = this.hazardLightsOn || this.turnSignal !== 'off';
    if (blinkingActive) {
      this.blinkTimerS += dt;
      if (this.blinkTimerS >= 0.45) {
        this.blinkTimerS %= 0.45;
        this.indicatorBlinkOn = !this.indicatorBlinkOn;
      }
    } else {
      this.blinkTimerS = 0;
      this.indicatorBlinkOn = false;
    }

    this.applyEmissives(braking, reversing);
  }

  private applyEmissives(braking: boolean, reversing: boolean): void {
    for (const mat of this.headlightMats) {
      mat.emissive.setHex(this.headlightsOn ? 0xffe4a8 : 0x1a1712);
      mat.emissiveIntensity = !this.headlightsOn
        ? 0.08
        : this.headlightMode === 'high'
          ? 2.45
          : 1.55;
    }

    for (const mat of this.markerMats) {
      mat.emissive.setHex(this.headlightsOn ? 0xe07e1a : 0x241404);
      mat.emissiveIntensity = this.headlightsOn ? 1.1 : 0.12;
    }

    this.syncBeamParams();

    for (const mat of this.brakeMats) {
      if (braking) {
        mat.emissive.setHex(0xff2424);
        mat.emissiveIntensity = 2.25;
      } else if (this.headlightsOn) {
        mat.emissive.setHex(0x881010);
        mat.emissiveIntensity = 0.65;
      } else {
        mat.emissive.setHex(0x280404);
        mat.emissiveIntensity = 0.2;
      }
    }

    for (const mat of this.reverseMats) {
      mat.emissive.setHex(reversing ? 0xfff5e4 : 0x1a1c1e);
      mat.emissiveIntensity = reversing ? 1.85 : 0.05;
    }

    const leftOn = this.indicatorBlinkOn && (this.hazardLightsOn || this.turnSignal === 'left');
    const rightOn = this.indicatorBlinkOn && (this.hazardLightsOn || this.turnSignal === 'right');

    for (const mat of this.leftIndicatorMats) {
      mat.emissive.setHex(leftOn ? 0xff9214 : 0x241402);
      mat.emissiveIntensity = leftOn ? 1.95 : 0.1;
    }

    for (const mat of this.rightIndicatorMats) {
      mat.emissive.setHex(rightOn ? 0xff9214 : 0x241402);
      mat.emissiveIntensity = rightOn ? 1.95 : 0.1;
    }
  }

  public getState(): TruckLightingState {
    return {
      headlightsOn: this.headlightsOn,
      braking: this.lastBraking,
      reversing: this.lastReversing,
      turnSignal: this.turnSignal,
      hazardLightsOn: this.hazardLightsOn,
      indicatorBlinkOn: this.indicatorBlinkOn,
    };
  }

  public reset(): void {
    this.turnSignal = 'off';
    this.hazardLightsOn = false;
    this.blinkTimerS = 0;
    this.indicatorBlinkOn = false;
    this.lastBraking = false;
    this.lastReversing = false;
    this.applyEmissives(false, false);
  }

  public clearBindings(): void {
    this.headlightMats.length = 0;
    this.markerMats.length = 0;
    this.brakeMats.length = 0;
    this.reverseMats.length = 0;
    this.leftIndicatorMats.length = 0;
    this.rightIndicatorMats.length = 0;
    this.forwardBeam?.removeFromParent();
    this.forwardBeam?.dispose();
    this.forwardBeam = null;
    this.beamTarget?.removeFromParent();
    this.beamTarget = null;
  }

  public dispose(): void {
    this.clearBindings();
  }
}
