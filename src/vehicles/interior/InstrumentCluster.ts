import * as THREE from 'three';
import type { VehicleTelemetrySnapshot } from '@physics/vehicle/VehicleTelemetry';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import { clamp, damp } from '@utils/math';

export interface GpsRoutePoint {
  x: number;
  z: number;
}

export interface InstrumentNodes {
  screen: THREE.Object3D | null;
  needleSpeed: THREE.Object3D | null;
  needleRpm: THREE.Object3D | null;
  needleFuel: THREE.Object3D | null;
  needleTemp?: THREE.Object3D | null;
  infotainmentScreen?: THREE.Object3D | null;
  climateDisplay?: THREE.Object3D | null;
  warnEngine: THREE.Object3D | null;
  warnParkBrake: THREE.Object3D | null;
  warnHeadlight: THREE.Object3D | null;
  warnLeftTurn: THREE.Object3D | null;
  warnRightTurn: THREE.Object3D | null;
  warnCondition: THREE.Object3D | null;
}

const NEEDLE_MIN_RAD = Math.PI * 0.72; // ~7 o'clock resting position
const NEEDLE_SWEEP_RAD = Math.PI * 1.44; // sweeps clockwise to ~5 o'clock max
const SUB_NEEDLE_MIN_RAD = Math.PI * 0.62;
const SUB_NEEDLE_SWEEP_RAD = Math.PI * 1.24;
const SPEEDO_MAX_KMH = 120;
const BASE_ODOMETER_KM = 24673.0;

/**
 * Updates 3D analog dashboard gauge needles (Speedometer, RPM, Fuel, Engine Temp),
 * emissive warning bulbs, throttled high-res CanvasTexture instrument cluster + digital odometer,
 * center infotainment display, and climate control readout — all driven by live vehicle telemetry.
 */
export class InstrumentCluster {
  private nodes: InstrumentNodes = {
    screen: null,
    needleSpeed: null,
    needleRpm: null,
    needleFuel: null,
    needleTemp: null,
    infotainmentScreen: null,
    climateDisplay: null,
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

  private infoCanvas: HTMLCanvasElement | null = null;
  private infoCtx: CanvasRenderingContext2D | null = null;
  private infoTexture: THREE.CanvasTexture | null = null;

  private climateTexture: THREE.CanvasTexture | null = null;

  private readonly matEngine: THREE.MeshStandardMaterial[] = [];
  private readonly matParkBrake: THREE.MeshStandardMaterial[] = [];
  private readonly matHeadlight: THREE.MeshStandardMaterial[] = [];
  private readonly matLeftTurn: THREE.MeshStandardMaterial[] = [];
  private readonly matRightTurn: THREE.MeshStandardMaterial[] = [];
  private readonly matCondition: THREE.MeshStandardMaterial[] = [];
  private readonly matScreen: THREE.MeshStandardMaterial[] = [];
  private readonly matInfo: THREE.MeshStandardMaterial[] = [];
  private readonly matClimate: THREE.MeshStandardMaterial[] = [];

  private smoothSpeedRatio = 0;
  private smoothRpmRatio = 0;
  private smoothFuelRatio = 0.8;
  private engineTempC = 52;
  private smoothTempRatio = 0.25;
  private tripKm = 0;
  private nightDimFactor = 1.0;
  private nightFactor01 = 0;
  private redrawTimerS = 0;
  private infoRedrawTimerS = 0;
  private lastGearLabel = '';

  // Live route GPS data (shared from RoadManager.getMinimapPath)
  private routePoints: GpsRoutePoint[] = [];
  private routeBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
  private gpsPlayerX = 0;
  private gpsPlayerZ = 0;
  private gpsHeadingRad = 0;
  private gpsDirty = true;

  public bind(nodes: InstrumentNodes): void {
    this.nodes = nodes;
    this.matEngine.length = 0;
    this.matParkBrake.length = 0;
    this.matHeadlight.length = 0;
    this.matLeftTurn.length = 0;
    this.matRightTurn.length = 0;
    this.matCondition.length = 0;
    this.matScreen.length = 0;
    this.matInfo.length = 0;
    this.matClimate.length = 0;

    this.collectMats(nodes.warnEngine, this.matEngine);
    this.collectMats(nodes.warnParkBrake, this.matParkBrake);
    this.collectMats(nodes.warnHeadlight, this.matHeadlight);
    this.collectMats(nodes.warnLeftTurn, this.matLeftTurn);
    this.collectMats(nodes.warnRightTurn, this.matRightTurn);
    this.collectMats(nodes.warnCondition, this.matCondition);
    this.collectMats(nodes.screen, this.matScreen);
    this.collectMats(nodes.infotainmentScreen ?? null, this.matInfo);
    this.collectMats(nodes.climateDisplay ?? null, this.matClimate);

    this.ensureDisplayTextures();

    if (this.displayTexture) {
      for (const mat of this.matScreen) {
        mat.map = this.displayTexture;
        mat.emissiveMap = this.displayTexture;
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = this.computeScreenEmissive();
        mat.needsUpdate = true;
      }
    }
    if (this.infoTexture) {
      for (const mat of this.matInfo) {
        mat.map = this.infoTexture;
        mat.emissiveMap = this.infoTexture;
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = this.computeInfoEmissive();
        mat.needsUpdate = true;
      }
    }
    this.gpsDirty = true;
    this.redrawTimerS = 1.0;
    this.infoRedrawTimerS = 1.0;
    if (this.climateTexture) {
      for (const mat of this.matClimate) {
        mat.map = this.climateTexture;
        mat.emissiveMap = this.climateTexture;
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = this.computeInfoEmissive() * 0.95;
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

  private ensureDisplayTextures(): void {
    if (typeof document === 'undefined') return;

    if (!this.displayTexture) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 384;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        tex.anisotropy = 4;
        this.displayCanvas = canvas;
        this.displayCtx = ctx;
        this.displayTexture = tex;
      }
    }

    if (!this.infoTexture) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        tex.anisotropy = 4;
        this.infoCanvas = canvas;
        this.infoCtx = ctx;
        this.infoTexture = tex;
      }
    }

    if (!this.climateTexture) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        this.drawClimateCanvas(ctx, 256, 128);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        tex.anisotropy = 2;
        this.climateTexture = tex;
      }
    }
  }

  private computeScreenEmissive(): number {
    // At dusk/night, boost instrument readability smoothly without causing bloom blow-out
    const nightBoost = 0.72 + this.nightFactor01 * 0.42;
    return clamp(nightBoost * this.nightDimFactor, 0.35, 1.35);
  }

  private computeInfoEmissive(): number {
    const nightScale = 0.68 + this.nightFactor01 * 0.22;
    return clamp(nightScale * this.nightDimFactor, 0.32, 1.15);
  }

  public setRoutePoints(points: readonly GpsRoutePoint[]): void {
    this.routePoints = points.slice();
    if (points.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      const padX = Math.max(25, (maxX - minX) * 0.14);
      const padZ = Math.max(25, (maxZ - minZ) * 0.14);
      this.routeBounds = {
        minX: minX - padX,
        maxX: maxX + padX,
        minZ: minZ - padZ,
        maxZ: maxZ + padZ,
      };
    }
    this.gpsDirty = true;
  }

  public setGpsPose(worldX: number, worldZ: number, headingRad: number): void {
    if (
      Math.abs(worldX - this.gpsPlayerX) > 1.2 ||
      Math.abs(worldZ - this.gpsPlayerZ) > 1.2 ||
      Math.abs(headingRad - this.gpsHeadingRad) > 0.04
    ) {
      this.gpsPlayerX = worldX;
      this.gpsPlayerZ = worldZ;
      this.gpsHeadingRad = headingRad;
      this.gpsDirty = true;
    }
  }

  public setNightDimming(factor: number): void {
    this.nightDimFactor = clamp(factor, 0.35, 1.4);
    this.applyScreenIntensities();
  }

  public setNightFactor(night01: number): void {
    const clamped = clamp(night01, 0, 1);
    if (Math.abs(clamped - this.nightFactor01) < 0.01) return;
    this.nightFactor01 = clamped;
    this.applyScreenIntensities();
  }

  private applyScreenIntensities(): void {
    const scr = this.computeScreenEmissive();
    for (const mat of this.matScreen) {
      mat.emissiveIntensity = scr;
    }
    const inf = this.computeInfoEmissive();
    for (const mat of this.matInfo) {
      mat.emissiveIntensity = inf;
    }
    for (const mat of this.matClimate) {
      mat.emissiveIntensity = inf * 0.95;
    }
  }

  public update(dt: number, telemetry: VehicleTelemetrySnapshot, lights: TruckLightingState): void {
    const safeDt = clamp(dt, 0, 0.25);
    const speedRatio = clamp(telemetry.speedKmh / SPEEDO_MAX_KMH, 0, 1);
    const rpmRatio = clamp(telemetry.rpm / Math.max(1, telemetry.maxRpm), 0, 1);
    const fuelRatio = clamp(telemetry.fuelPct / 100, 0, 1);

    // Real odometer / trip accumulation from actual simulated vehicle speed
    if (telemetry.speedKmh > 0.2) {
      this.tripKm += (telemetry.speedKmh / 3600) * safeDt;
    }

    // Physically grounded coolant temperature derived from engine state, load & condition
    const targetTempC = !telemetry.engineRunning
      ? 46
      : 82 +
        clamp(telemetry.engineLoad, 0, 1) * 14 +
        clamp(rpmRatio, 0, 1) * 6 +
        Math.max(0, 80 - telemetry.engineConditionPct) * 0.28;
    const thermalRate = telemetry.engineRunning ? 0.14 : 0.04;
    this.engineTempC = damp(this.engineTempC, clamp(targetTempC, 40, 118), thermalRate, safeDt);
    const tempRatio = clamp((this.engineTempC - 40) / 80, 0, 1);

    this.smoothSpeedRatio = damp(this.smoothSpeedRatio, speedRatio, 10, safeDt);
    this.smoothRpmRatio = damp(this.smoothRpmRatio, rpmRatio, 12, safeDt);
    this.smoothFuelRatio = damp(this.smoothFuelRatio, fuelRatio, 6, safeDt);
    this.smoothTempRatio = damp(this.smoothTempRatio, tempRatio, 5, safeDt);

    if (this.nodes.needleSpeed) {
      this.nodes.needleSpeed.rotation.z = NEEDLE_MIN_RAD - this.smoothSpeedRatio * NEEDLE_SWEEP_RAD;
    }
    if (this.nodes.needleRpm) {
      this.nodes.needleRpm.rotation.z = NEEDLE_MIN_RAD - this.smoothRpmRatio * NEEDLE_SWEEP_RAD;
    }
    if (this.nodes.needleFuel) {
      this.nodes.needleFuel.rotation.z =
        SUB_NEEDLE_MIN_RAD - this.smoothFuelRatio * SUB_NEEDLE_SWEEP_RAD;
    }
    if (this.nodes.needleTemp) {
      this.nodes.needleTemp.rotation.z =
        SUB_NEEDLE_MIN_RAD - this.smoothTempRatio * SUB_NEEDLE_SWEEP_RAD;
    }

    // Emissive dashboard indicator bulbs
    const dim = this.nightDimFactor * (0.9 + this.nightFactor01 * 0.3);
    this.setLamp(
      this.matEngine,
      !telemetry.engineRunning || telemetry.engineStalled || telemetry.engineConditionPct < 75,
      telemetry.engineStalled ? 0xff2b2b : 0xf59e0b,
      1.65 * dim,
    );
    this.setLamp(this.matParkBrake, telemetry.handbrake, 0xff2424, 1.85 * dim);
    this.setLamp(this.matHeadlight, lights.headlightsOn, 0x34d399, 1.55 * dim);
    const leftOn =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'left');
    const rightOn =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'right');
    this.setLamp(this.matLeftTurn, leftOn, 0x22c55e, 1.8 * dim);
    this.setLamp(this.matRightTurn, rightOn, 0x22c55e, 1.8 * dim);
    this.setLamp(
      this.matCondition,
      telemetry.vehicleConditionPct < 80 || telemetry.fuelLow || this.engineTempC > 102,
      0xf97316,
      1.7 * dim,
    );

    // Throttle Instrument CanvasTexture updates (~14 Hz + instant gear change)
    this.redrawTimerS += safeDt;
    if (this.redrawTimerS >= 0.07 || telemetry.gearLabel !== this.lastGearLabel) {
      this.redrawTimerS = 0;
      this.lastGearLabel = telemetry.gearLabel;
      this.drawDisplayCanvas(telemetry, lights);
    }

    // Throttle GPS CanvasTexture updates (~4 Hz and only when dirty or moving)
    this.infoRedrawTimerS += safeDt;
    if (this.infoRedrawTimerS >= 0.25 && (this.gpsDirty || telemetry.speedKmh > 0.5)) {
      this.infoRedrawTimerS = 0;
      this.gpsDirty = false;
      this.drawInfotainmentCanvas(telemetry, lights);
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

    // Deep automotive matte cluster background
    ctx.fillStyle = '#090d12';
    ctx.fillRect(0, 0, w, h);

    // Subtle brushed bezel border
    ctx.strokeStyle = '#242c37';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Left Analog Dial: RPM x1000 Tachometer (0–6 scale matching reference layout)
    this.drawPrimaryDial(ctx, 213, 200, 138, 'RPM x1000', 0, 6, 1, true);

    // Right Analog Dial: Speedometer (0–120 km/h)
    this.drawPrimaryDial(ctx, 811, 200, 138, 'km/h', 0, SPEEDO_MAX_KMH, 20, false);

    // Lower-left sub-gauge: Fuel (E..F)
    this.drawSubGauge(ctx, 56, 298, 44, 'FUEL', 'E', 'F', this.smoothFuelRatio, tel.fuelLow);

    // Lower-right sub-gauge: Engine Coolant Temp (C..H)
    this.drawSubGauge(
      ctx,
      968,
      298,
      44,
      'TEMP',
      'C',
      'H',
      this.smoothTempRatio,
      this.engineTempC > 102,
    );

    // Center Multi-Information TFT Display (crisp automotive layout matching reference)
    const cx = w * 0.5;
    ctx.fillStyle = '#0d141d';
    ctx.fillRect(376, 36, 272, 316);
    ctx.strokeStyle = '#2c394b';
    ctx.lineWidth = 2;
    ctx.strokeRect(376, 36, 272, 316);

    // Top indicator bar inside TFT (Left Turn, Gear, Right Turn)
    const leftBlink =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'left');
    const rightBlink =
      lights.indicatorBlinkOn && (lights.hazardLightsOn || lights.turnSignal === 'right');

    ctx.fillStyle = leftBlink ? '#22c55e' : '#1e293b';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('◀', 392, 74);

    ctx.fillStyle = rightBlink ? '#22c55e' : '#1e293b';
    ctx.textAlign = 'right';
    ctx.fillText('▶', 632, 74);

    // Gear badge (e.g. D4 / N / R / 3)
    const gearDisplay =
      tel.transmissionMode === 'automatic' && tel.gear > 0 ? `D${tel.gear}` : tel.gearLabel;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearDisplay, cx, 78);

    // Divider
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(392, 94);
    ctx.lineTo(632, 94);
    ctx.stroke();

    // Large Digital Speed Readout
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 68px monospace';
    ctx.fillText(`${Math.round(tel.speedKmh)}`, cx - 18, 174);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('km/h', cx + 46, 172);

    // Status pills (LIGHTS / PARK / ENGINE)
    ctx.textAlign = 'center';
    ctx.font = 'bold 14px monospace';
    const statusText = tel.handbrake
      ? 'PARK BRAKE'
      : !tel.engineRunning
        ? 'ENGINE OFF'
        : lights.headlightsOn
          ? 'HEADLIGHTS ON'
          : tel.hillHoldActive
            ? 'HILL HOLD'
            : tel.transmissionMode === 'automatic'
              ? 'AUTO DRIVE'
              : 'MANUAL';
    ctx.fillStyle = tel.handbrake
      ? '#ef4444'
      : !tel.engineRunning
        ? '#f59e0b'
        : lights.headlightsOn
          ? '#34d399'
          : '#64748b';
    ctx.fillText(statusText, cx, 206);

    // Divider
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(392, 222);
    ctx.lineTo(632, 222);
    ctx.stroke();

    // Trip & Digital Odometer
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '18px monospace';
    ctx.fillText('Trip', 396, 254);
    ctx.fillText('ODO', 396, 284);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`${this.tripKm.toFixed(1)} km`, 628, 254);
    ctx.fillText(`${Math.round(BASE_ODOMETER_KM + this.tripKm).toLocaleString()} km`, 628, 284);

    // Fuel & Engine Temp footer row
    ctx.textAlign = 'left';
    ctx.fillStyle = tel.fuelLow ? '#ef4444' : '#f59e0b';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`FUEL ${Math.round(tel.fuelPct)}%`, 396, 326);

    ctx.textAlign = 'right';
    ctx.fillStyle = this.engineTempC > 102 ? '#ef4444' : '#38bdf8';
    ctx.fillText(`${Math.round(this.engineTempC)}°C`, 628, 326);

    this.displayTexture.needsUpdate = true;
  }

  private drawPrimaryDial(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    unit: string,
    minVal: number,
    maxVal: number,
    step: number,
    hasRedline: boolean,
  ): void {
    // Dial face
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
    grad.addColorStop(0, '#131a23');
    grad.addColorStop(0.85, '#0b1017');
    grad.addColorStop(1, '#070a0f');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Ticks & numerals matching NEEDLE_MIN_RAD -> clockwise sweep
    // Canvas angle: 0 is 3 o'clock, +angle is clockwise.
    // Three.js needle rotation.z = NEEDLE_MIN_RAD (pointing ~7:30) sweeps clockwise by -angle.
    // In canvas coordinates (Y down): 7:30 is PI*0.78, sweeping +PI*1.44 to 4:30.
    const startAng = Math.PI * 0.78;
    const sweepAng = Math.PI * 1.44;
    const majorCount = Math.max(1, Math.round((maxVal - minVal) / step));
    const totalTicks = majorCount * 2;

    for (let i = 0; i <= totalTicks; i++) {
      const t = i / totalTicks;
      const ang = startAng + t * sweepAng;
      const isMajor = i % 2 === 0;
      const isRed = hasRedline && t >= 0.8;

      const rOuter = radius - 10;
      const rInner = isMajor ? radius - 26 : radius - 18;

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
      ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
      ctx.strokeStyle = isRed ? '#ef4444' : isMajor ? '#f1f5f9' : '#64748b';
      ctx.lineWidth = isMajor ? 3.5 : 2;
      ctx.stroke();

      if (isMajor) {
        const val = Math.round(minVal + t * (maxVal - minVal));
        const rText = radius - 44;
        ctx.fillStyle = isRed ? '#f87171' : '#e2e8f0';
        ctx.font = 'bold 19px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${val}`, cx + Math.cos(ang) * rText, cy + Math.sin(ang) * rText);
      }
    }

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(unit, cx, cy + 56);
  }

  private drawSubGauge(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    label: string,
    lowChar: string,
    highChar: string,
    ratio: number,
    alert: boolean,
  ): void {
    const start = Math.PI * 0.85;
    const sweep = Math.PI * 1.3;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, start + sweep);
    ctx.strokeStyle = '#253040';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, start + sweep * clamp(ratio, 0, 1));
    ctx.strokeStyle = alert ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 32);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(lowChar, cx - radius + 6, cy + 16);
    ctx.fillText(highChar, cx + radius - 6, cy + 16);
  }

  private drawInfotainmentCanvas(tel: VehicleTelemetrySnapshot, _lights: TruckLightingState): void {
    const ctx = this.infoCtx;
    const canvas = this.infoCanvas;
    if (!ctx || !canvas || !this.infoTexture) return;

    const w = canvas.width;
    const h = canvas.height;

    // Clean dark GPS map backdrop matching reference
    ctx.fillStyle = '#0b121c';
    ctx.fillRect(0, 0, w, h);

    // Subtle topographic map grid
    ctx.strokeStyle = '#152233';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 32; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const pad = 22;
    const mapW = w - pad * 2;
    const mapH = h - pad * 2 - 20;

    if (this.routePoints.length >= 2) {
      const spanX = Math.max(1, this.routeBounds.maxX - this.routeBounds.minX);
      const spanZ = Math.max(1, this.routeBounds.maxZ - this.routeBounds.minZ);
      const toX = (wx: number) => pad + ((wx - this.routeBounds.minX) / spanX) * mapW;
      const toY = (wz: number) => pad + ((wz - this.routeBounds.minZ) / spanZ) * mapH;

      // Yellow route path from actual RoadManager minimap waypoints
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < this.routePoints.length; i++) {
        const pt = this.routePoints[i]!;
        const px = toX(pt.x);
        const py = toY(pt.z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Green destination / summit marker
      const dest = this.routePoints[this.routePoints.length - 1]!;
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(toX(dest.x), toY(dest.z), 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Blue live player position arrow
      const pX = clamp(toX(this.gpsPlayerX), pad, w - pad);
      const pY = clamp(toY(this.gpsPlayerZ), pad, h - pad - 16);
      ctx.save();
      ctx.translate(pX, pY);
      ctx.rotate(-this.gpsHeadingRad);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(10, 11);
      ctx.lineTo(0, 5);
      ctx.lineTo(-10, 11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    } else {
      // No route loaded yet — clearly indicate waiting state (never fake data)
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GPS ACQUIRING ROUTE...', w * 0.5, h * 0.48);
    }

    // Compact bottom live progress bar
    ctx.fillStyle = 'rgba(7, 11, 18, 0.9)';
    ctx.fillRect(0, h - 28, w, 28);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`TRIP ${this.tripKm.toFixed(1)} km`, 12, h - 9);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${Math.round(tel.speedKmh)} km/h  |  ${tel.slopeDeg.toFixed(1)}°`, w - 12, h - 9);

    this.infoTexture.needsUpdate = true;
  }

  private drawClimateCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#090d12';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#253140';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = '#e2f1ff';
    ctx.font = 'bold 46px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('22°C', w * 0.5, 66);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('A/C   AUTO   CAB', w * 0.5, 104);
  }

  public getSpeedNeedleAngle(): number {
    return this.nodes.needleSpeed?.rotation.z ?? 0;
  }

  public getRpmNeedleAngle(): number {
    return this.nodes.needleRpm?.rotation.z ?? 0;
  }

  public getEngineTempC(): number {
    return this.engineTempC;
  }

  public getTripKm(): number {
    return this.tripKm;
  }

  public reset(): void {
    this.tripKm = 0;
    this.engineTempC = 52;
    this.smoothSpeedRatio = 0;
    this.smoothRpmRatio = 0;
    this.smoothTempRatio = 0.25;
  }

  public dispose(): void {
    this.displayTexture?.dispose();
    this.displayTexture = null;
    this.displayCtx = null;
    this.displayCanvas = null;

    this.infoTexture?.dispose();
    this.infoTexture = null;
    this.infoCtx = null;
    this.infoCanvas = null;

    this.climateTexture?.dispose();
    this.climateTexture = null;
  }
}
