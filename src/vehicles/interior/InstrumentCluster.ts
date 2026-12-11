import * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import { clamp, damp } from '@utils/math';

export interface InstrumentNodes {
  screen: THREE.Object3D | null;
  needleSpeed: THREE.Object3D | null;
  needleRpm: THREE.Object3D | null;
  needleFuel: THREE.Object3D | null;
  warnEngine: THREE.Object3D | null;
  warnParkBrake: THREE.Object3D | null;
  warnHeadlight: THREE.Object3D | null;
  warnLeftTurn: THREE.Object3D | null;
  warnRightTurn: THREE.Object3D | null;
  warnCondition: THREE.Object3D | null;
}

const NEEDLE_MIN_RAD = Math.PI * 0.72; // ~7 o'clock resting position
const NEEDLE_SWEEP_RAD = Math.PI * 1.44; // sweeps clockwise to ~5 o'clock max

/**
 * Updates 3D analog dashboard gauge needles, emissive warning bulbs,
 * and a throttled live CanvasTexture multi-function display inside the RHD cabin.
 */
export class InstrumentCluster {
  private nodes: InstrumentNodes = {
    screen: null,
    needleSpeed: null,
    needleRpm: null,
    needleFuel: null,
    warnEngine: null,
    warnParkBrake: null,
    warnHeadlight: null,
    warnLeftTurn: null,
    warnRightTurn: null,
    warnCondition: null,
  };

  private displayCanvas: HTMLCanvasElement | null = null;
  private displayCtx: CanvasRenderingContext2D | null = null;
  private displayTexture: THREE.CanvasTexture | null = null;

  private readonly matEngine: THREE.MeshStandardMaterial[] = [];
  private readonly matParkBrake: THREE.MeshStandardMaterial[] = [];
  private readonly matHeadlight: THREE.MeshStandardMaterial[] = [];
  private readonly matLeftTurn: THREE.MeshStandardMaterial[] = [];
  private readonly matRightTurn: THREE.MeshStandardMaterial[] = [];
  private readonly matCondition: THREE.MeshStandardMaterial[] = [];
  private readonly matScreen: THREE.MeshStandardMaterial[] = [];

  private smoothSpeedRatio = 0;
  private smoothRpmRatio = 0;
  private smoothFuelRatio = 0.8;
  private nightDimFactor = 1.0;
  private redrawTimerS = 0;
  private lastGearLabel = '';

  public bind(nodes: InstrumentNodes): void {
    this.nodes = nodes;
    this.matEngine.length = 0;
    this.matParkBrake.length = 0;
    this.matHeadlight.length = 0;
    this.matLeftTurn.length = 0;
    this.matRightTurn.length = 0;
    this.matCondition.length = 0;
    this.matScreen.length = 0;

    this.collectMats(nodes.warnEngine, this.matEngine);
    this.collectMats(nodes.warnParkBrake, this.matParkBrake);
    this.collectMats(nodes.warnHeadlight, this.matHeadlight);
    this.collectMats(nodes.warnLeftTurn, this.matLeftTurn);
    this.collectMats(nodes.warnRightTurn, this.matRightTurn);
    this.collectMats(nodes.warnCondition, this.matCondition);
    this.collectMats(nodes.screen, this.matScreen);

    this.ensureDisplayTexture();
    if (this.displayTexture) {
      for (const mat of this.matScreen) {
        mat.map = this.displayTexture;
        mat.emissiveMap = this.displayTexture;
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 0.88 * this.nightDimFactor;
        mat.needsUpdate = true;
      }
    }
  }

  private collectMats(obj: THREE.Object3D | null, out: THREE.MeshStandardMaterial[]): void {
    if (!obj) return;
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of list) {
        if (m instanceof THREE.MeshStandardMaterial && !out.includes(m)) {
          out.push(m);
        }
      }
    });
  }

  private ensureDisplayTexture(): void {
    if (this.displayTexture || typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.anisotropy = 4;

    this.displayCanvas = canvas;
    this.displayCtx = ctx;
    this.displayTexture = tex;
  }

  public setNightDimming(factor: number): void {
    this.nightDimFactor = clamp(factor, 0.35, 1.4);
    for (const mat of this.matScreen) {
      mat.emissiveIntensity = 0.88 * this.nightDimFactor;
    }
  }

  public update(dt: number, telemetry: VehicleTelemetrySnapshot, lights: TruckLightingState): void {
    const speedRatio = clamp(telemetry.speedKmh / 100, 0, 1);
    const rpmRatio = clamp(telemetry.rpm / Math.max(1, telemetry.maxRpm), 0, 1);
    const fuelRatio = clamp(telemetry.fuelPct / 100, 0, 1);

    this.smoothSpeedRatio = damp(this.smoothSpeedRatio, speedRatio, 10, dt);
    this.smoothRpmRatio = damp(this.smoothRpmRatio, rpmRatio, 12, dt);
    this.smoothFuelRatio = damp(this.smoothFuelRatio, fuelRatio, 6, dt);

    if (this.nodes.needleSpeed) {
      this.nodes.needleSpeed.rotation.z = NEEDLE_MIN_RAD - this.smoothSpeedRatio * NEEDLE_SWEEP_RAD;
    }
    if (this.nodes.needleRpm) {
      this.nodes.needleRpm.rotation.z = NEEDLE_MIN_RAD - this.smoothRpmRatio * NEEDLE_SWEEP_RAD;
    }
    if (this.nodes.needleFuel) {
      this.nodes.needleFuel.rotation.z = NEEDLE_MIN_RAD - this.smoothFuelRatio * NEEDLE_SWEEP_RAD;
    }

    // Emissive dashboard indicator bulbs
    const dim = this.nightDimFactor;
    this.setLamp(
      this.matEngine,
      !telemetry.engineRunning || telemetry.engineStalled || telemetry.engineConditionPct < 75,
      telemetry.engineStalled ? 0xff2b2b : 0xf59e0b,
      1.7 * dim,
    );
    this.setLamp(this.matParkBrake, telemetry.handbrake, 0xff2424, 1.9 * dim);
    this.setLamp(this.matHeadlight, lights.headlightsOn, 0x34d399, 1.6 * dim);
    const leftOn =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'left');
    const rightOn =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'right');
    this.setLamp(this.matLeftTurn, leftOn, 0xf59e0b, 1.8 * dim);
    this.setLamp(this.matRightTurn, rightOn, 0xf59e0b, 1.8 * dim);
    this.setLamp(
      this.matCondition,
      telemetry.vehicleConditionPct < 80 || telemetry.fuelLow,
      0xf97316,
      1.7 * dim,
    );

    // Throttle CanvasTexture updates (~14 Hz + instant gear change)
    this.redrawTimerS += dt;
    if (this.redrawTimerS >= 0.07 || telemetry.gearLabel !== this.lastGearLabel) {
      this.redrawTimerS = 0;
      this.lastGearLabel = telemetry.gearLabel;
      this.drawDisplayCanvas(telemetry, lights);
    }
  }

  private setLamp(
    mats: THREE.MeshStandardMaterial[],
    active: boolean,
    hex: number,
    intensity: number,
  ): void {
    for (const mat of mats) {
      mat.emissive.setHex(active ? hex : 0x101318);
      mat.emissiveIntensity = active ? intensity : 0.08;
    }
  }

  private drawDisplayCanvas(tel: VehicleTelemetrySnapshot, lights: TruckLightingState): void {
    const ctx = this.displayCtx;
    const canvas = this.displayCanvas;
    if (!ctx || !canvas || !this.displayTexture) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0d131a';
    ctx.fillRect(0, 0, w, h);

    // Outer instrument bezel border
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Draw Speedometer (left) and Tachometer (right) dial markings
    this.drawDial(
      ctx,
      118,
      128,
      86,
      'KM/H',
      `${Math.round(tel.speedKmh)}`,
      this.smoothSpeedRatio,
      false,
    );
    this.drawDial(
      ctx,
      394,
      128,
      86,
      'RPM x100',
      `${(tel.rpm / 100).toFixed(0)}`,
      this.smoothRpmRatio,
      true,
    );

    // Center Multi-Information Cluster
    ctx.fillStyle = '#111a24';
    ctx.fillRect(214, 22, 84, 212);
    ctx.strokeStyle = '#f6a12b';
    ctx.lineWidth = 2;
    ctx.strokeRect(214, 22, 84, 212);

    // Gear & Transmission
    ctx.fillStyle = '#f6a12b';
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(tel.gearLabel, 256, 86);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(tel.transmissionMode === 'automatic' ? 'AUTO' : 'MANUAL', 256, 108);

    // Fuel Progress Bar
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`FUEL ${Math.round(tel.fuelPct)}%`, 256, 138);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(224, 146, 64, 10);
    ctx.fillStyle = tel.fuelLow ? '#ef4444' : '#f6a12b';
    ctx.fillRect(224, 146, Math.round(64 * clamp(tel.fuelPct / 100, 0, 1)), 10);

    // Vehicle Condition & Status Flags
    ctx.fillStyle = tel.vehicleConditionPct < 75 ? '#f59e0b' : '#e2e8f0';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`VEH ${Math.round(tel.vehicleConditionPct)}%`, 256, 180);

    ctx.fillStyle = tel.handbrake ? '#ef4444' : lights.headlightsOn ? '#34d399' : '#64748b';
    ctx.font = 'bold 12px monospace';
    const flag = tel.handbrake
      ? 'PARK'
      : !tel.engineRunning
        ? 'ENG OFF'
        : lights.headlightsOn
          ? 'LIGHTS'
          : 'READY';
    ctx.fillText(flag, 256, 206);

    this.displayTexture.needsUpdate = true;
  }

  private drawDial(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    unit: string,
    digitalValue: string,
    ratio: number,
    redline: boolean,
  ): void {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#090e14';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#475569';
    ctx.stroke();

    const start = Math.PI * 0.78;
    const sweep = Math.PI * 1.44;
    const ticks = 10;
    for (let i = 0; i <= ticks; i++) {
      const t = i / ticks;
      const ang = start + t * sweep;
      const r0 = radius - 14;
      const r1 = radius - 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.strokeStyle = redline && i >= 8 ? '#ef4444' : '#e2e8f0';
      ctx.lineWidth = i % 2 === 0 ? 3 : 2;
      ctx.stroke();
    }

    // Illuminated needle inside digital dial too (pairs cleanly with 3D needles)
    const needleAng = start + clamp(ratio, 0, 1) * sweep;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAng) * (radius - 16), cy + Math.sin(needleAng) * (radius - 16));
    ctx.strokeStyle = '#f6a12b';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(digitalValue, cx, cy + 44);

    ctx.fillStyle = '#f6a12b';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(unit, cx, cy + 62);
  }

  public getSpeedNeedleAngle(): number {
    return this.nodes.needleSpeed?.rotation.z ?? 0;
  }

  public getRpmNeedleAngle(): number {
    return this.nodes.needleRpm?.rotation.z ?? 0;
  }

  public dispose(): void {
    this.displayTexture?.dispose();
    this.displayTexture = null;
    this.displayCtx = null;
    this.displayCanvas = null;
  }
}
