import type { QualityPreset } from '@/types/graphics';
import type { QualityManager } from './QualityManager';

export interface PerformanceAdjustment {
  renderScaleChanged: boolean;
  newRenderScale: number;
  presetChanged: QualityPreset | null;
}

export class PerformanceManager {
  private readonly qualityManager: QualityManager;

  private adaptiveRenderScale = 1.0;
  private lowFpsDuration = 0;
  private highFpsDuration = 0;
  private cooldownRemaining = 0;

  private drawCalls = 0;
  private triangles = 0;
  private physicsMs = 0;
  private terrainMs = 0;
  private roadMs = 0;
  private vegetationMs = 0;
  private renderMs = 0;
  private fpsSum = 0;
  private fpsSamples = 0;
  private rollingAvgFps = 60;

  private static readonly LOW_FPS_THRESHOLD = 28;
  private static readonly HIGH_FPS_THRESHOLD = 57;
  private static readonly DOWNGRADE_HOLD_SECONDS = 4.0;
  private static readonly UPGRADE_HOLD_SECONDS = 8.0;
  private static readonly COOLDOWN_SECONDS = 6.0;
  private static readonly MIN_ADAPTIVE_SCALE = 0.65;

  private readonly lastAdjustment: PerformanceAdjustment = {
    renderScaleChanged: false,
    newRenderScale: 1.0,
    presetChanged: null,
  };

  constructor(qualityManager: QualityManager) {
    this.qualityManager = qualityManager;
    this.adaptiveRenderScale = qualityManager.getProfile().renderScale;
  }

  public syncFromProfile(): void {
    this.adaptiveRenderScale = this.qualityManager.getProfile().renderScale;
    this.lowFpsDuration = 0;
    this.highFpsDuration = 0;
  }

  public setRenderStats(drawCalls: number, triangles: number): void {
    this.drawCalls = drawCalls;
    this.triangles = triangles;
  }

  public recordSubsystemTimings(
    physicsMs: number,
    terrainMs: number,
    roadMs: number,
    vegetationMs: number,
    renderMs: number,
  ): void {
    const k = 0.15;
    this.physicsMs = this.physicsMs * (1 - k) + physicsMs * k;
    this.terrainMs = this.terrainMs * (1 - k) + terrainMs * k;
    this.roadMs = this.roadMs * (1 - k) + roadMs * k;
    this.vegetationMs = this.vegetationMs * (1 - k) + vegetationMs * k;
    this.renderMs = this.renderMs * (1 - k) + renderMs * k;
  }

  public getSubsystemTimings(): {
    physicsMs: number;
    terrainMs: number;
    roadMs: number;
    vegetationMs: number;
    renderMs: number;
  } {
    return {
      physicsMs: Number(this.physicsMs.toFixed(2)),
      terrainMs: Number(this.terrainMs.toFixed(2)),
      roadMs: Number(this.roadMs.toFixed(2)),
      vegetationMs: Number(this.vegetationMs.toFixed(2)),
      renderMs: Number(this.renderMs.toFixed(2)),
    };
  }

  public getDrawCalls(): number {
    return this.drawCalls;
  }

  public getTriangles(): number {
    return this.triangles;
  }

  public getEffectiveRenderScale(): number {
    return this.adaptiveRenderScale;
  }

  public getAverageFps(): number {
    return Math.round(this.rollingAvgFps);
  }

  public isAutoAdaptive(): boolean {
    return this.qualityManager.isAutoAdaptive() && !this.qualityManager.isManualOverride();
  }

  public update(dt: number, currentFps: number): PerformanceAdjustment {
    if (Number.isFinite(currentFps) && currentFps > 0 && currentFps <= 240) {
      if (this.fpsSamples < 120) {
        this.fpsSum += currentFps;
        this.fpsSamples++;
        this.rollingAvgFps = this.fpsSum / this.fpsSamples;
      } else {
        this.rollingAvgFps = this.rollingAvgFps * 0.96 + currentFps * 0.04;
      }
    }

    this.lastAdjustment.renderScaleChanged = false;
    this.lastAdjustment.newRenderScale = this.adaptiveRenderScale;
    this.lastAdjustment.presetChanged = null;

    if (!this.qualityManager.isAutoAdaptive() || this.qualityManager.isManualOverride()) {
      return this.lastAdjustment;
    }

    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
      return this.lastAdjustment;
    }

    if (currentFps < PerformanceManager.LOW_FPS_THRESHOLD) {
      this.lowFpsDuration += dt;
      this.highFpsDuration = 0;

      if (this.lowFpsDuration >= PerformanceManager.DOWNGRADE_HOLD_SECONDS) {
        this.lowFpsDuration = 0;
        this.cooldownRemaining = PerformanceManager.COOLDOWN_SECONDS;

        const targetBase = this.qualityManager.getProfile().renderScale;
        if (
          this.adaptiveRenderScale >
          Math.max(PerformanceManager.MIN_ADAPTIVE_SCALE, targetBase - 0.2)
        ) {
          this.adaptiveRenderScale = Math.max(
            PerformanceManager.MIN_ADAPTIVE_SCALE,
            Number((this.adaptiveRenderScale - 0.1).toFixed(2)),
          );
          this.lastAdjustment.renderScaleChanged = true;
          this.lastAdjustment.newRenderScale = this.adaptiveRenderScale;
        } else {
          const stepped = this.qualityManager.stepDown();
          if (stepped) {
            this.adaptiveRenderScale = this.qualityManager.getProfile().renderScale;
            this.lastAdjustment.presetChanged = stepped;
            this.lastAdjustment.renderScaleChanged = true;
            this.lastAdjustment.newRenderScale = this.adaptiveRenderScale;
          }
        }
      }
    } else if (currentFps >= PerformanceManager.HIGH_FPS_THRESHOLD) {
      this.highFpsDuration += dt;
      this.lowFpsDuration = 0;

      if (this.highFpsDuration >= PerformanceManager.UPGRADE_HOLD_SECONDS) {
        this.highFpsDuration = 0;
        this.cooldownRemaining = PerformanceManager.COOLDOWN_SECONDS;

        const profileScale = this.qualityManager.getProfile().renderScale;
        if (this.adaptiveRenderScale < profileScale) {
          this.adaptiveRenderScale = Math.min(
            profileScale,
            Number((this.adaptiveRenderScale + 0.1).toFixed(2)),
          );
          this.lastAdjustment.renderScaleChanged = true;
          this.lastAdjustment.newRenderScale = this.adaptiveRenderScale;
        }
      }
    } else {
      this.lowFpsDuration = Math.max(0, this.lowFpsDuration - dt * 0.5);
      this.highFpsDuration = Math.max(0, this.highFpsDuration - dt * 0.5);
    }

    return this.lastAdjustment;
  }
}
