export interface TimeStepResult {
  rawDelta: number;
  clampedDelta: number;
  substeps: number;
  alpha: number;
}

export class TimeManager {
  public static readonly FIXED_TIMESTEP = 1 / 60;
  public static readonly MAX_FRAME_DELTA = 0.1;
  public static readonly MAX_SUBSTEPS = 4;
  private static readonly SAMPLE_COUNT = 60;

  private lastTimestampMs: number | null = null;
  private accumulator = 0;
  private elapsedSeconds = 0;
  private alpha = 0;

  private readonly frameSamplesMs = new Float32Array(TimeManager.SAMPLE_COUNT);
  private sampleIndex = 0;
  private filledSamples = 0;
  private sampleSumMs = 0;

  private currentFps = 60;
  private currentFrameTimeMs = 16.67;

  private readonly stepResult: TimeStepResult = {
    rawDelta: 0,
    clampedDelta: 0,
    substeps: 0,
    alpha: 0,
  };

  public reset(): void {
    this.lastTimestampMs = null;
    this.accumulator = 0;
    this.alpha = 0;
  }

  public resetAll(): void {
    this.reset();
    this.elapsedSeconds = 0;
    this.frameSamplesMs.fill(0);
    this.sampleIndex = 0;
    this.filledSamples = 0;
    this.sampleSumMs = 0;
    this.currentFps = 60;
    this.currentFrameTimeMs = 16.67;
  }

  public advance(nowMs: number): TimeStepResult {
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = nowMs;
      this.stepResult.rawDelta = 0;
      this.stepResult.clampedDelta = 0;
      this.stepResult.substeps = 0;
      this.stepResult.alpha = this.alpha;
      return this.stepResult;
    }

    const rawDeltaMs = Math.max(0, nowMs - this.lastTimestampMs);
    this.lastTimestampMs = nowMs;

    const rawDelta = rawDeltaMs * 0.001;
    const clampedDelta = Math.min(rawDelta, TimeManager.MAX_FRAME_DELTA);
    this.elapsedSeconds += clampedDelta;

    if (rawDeltaMs > 0 && rawDeltaMs < 1000) {
      this.recordSample(rawDeltaMs);
    }

    this.accumulator += clampedDelta;
    let substeps = 0;
    while (this.accumulator >= TimeManager.FIXED_TIMESTEP && substeps < TimeManager.MAX_SUBSTEPS) {
      this.accumulator -= TimeManager.FIXED_TIMESTEP;
      substeps++;
    }

    if (substeps === TimeManager.MAX_SUBSTEPS && this.accumulator > TimeManager.FIXED_TIMESTEP) {
      this.accumulator = TimeManager.FIXED_TIMESTEP * 0.5;
    }

    this.alpha = this.accumulator / TimeManager.FIXED_TIMESTEP;

    this.stepResult.rawDelta = rawDelta;
    this.stepResult.clampedDelta = clampedDelta;
    this.stepResult.substeps = substeps;
    this.stepResult.alpha = this.alpha;
    return this.stepResult;
  }

  private recordSample(frameMs: number): void {
    const previous = this.frameSamplesMs[this.sampleIndex] ?? 0;
    this.sampleSumMs -= previous;
    this.frameSamplesMs[this.sampleIndex] = frameMs;
    this.sampleSumMs += frameMs;
    this.sampleIndex = (this.sampleIndex + 1) % TimeManager.SAMPLE_COUNT;
    if (this.filledSamples < TimeManager.SAMPLE_COUNT) {
      this.filledSamples++;
    }
    const avgMs = this.sampleSumMs / this.filledSamples;
    this.currentFrameTimeMs = avgMs;
    this.currentFps = avgMs > 0 ? Math.min(240, 1000 / avgMs) : 60;
  }

  public getFps(): number {
    return this.currentFps;
  }

  public getOnePercentLowFps(): number {
    if (this.filledSamples === 0) return this.currentFps;
    let maxMs = 0;
    let secondMaxMs = 0;
    for (let i = 0; i < this.filledSamples; i++) {
      const ms = this.frameSamplesMs[i] ?? 0;
      if (ms > maxMs) {
        secondMaxMs = maxMs;
        maxMs = ms;
      } else if (ms > secondMaxMs) {
        secondMaxMs = ms;
      }
    }
    const p99Ms = this.filledSamples >= 20 ? (maxMs + secondMaxMs) * 0.5 : maxMs;
    return p99Ms > 0 ? Math.min(240, 1000 / p99Ms) : this.currentFps;
  }

  public getFrameTimeMs(): number {
    return this.currentFrameTimeMs;
  }

  public getElapsedSeconds(): number {
    return this.elapsedSeconds;
  }

  public getAlpha(): number {
    return this.alpha;
  }
}
