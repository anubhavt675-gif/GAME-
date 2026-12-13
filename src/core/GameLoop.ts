import { TimeManager } from './TimeManager';

export interface GameLoopCallbacks {
  onInput: (dt: number) => void;
  onFixedUpdate: (fixedDt: number, isFinalSubstep: boolean) => void;
  onUpdate: (dt: number, alpha: number) => void;
  onRender: (alpha: number) => void;
  onTelemetryTick?: (fps: number, frameTimeMs: number) => void;
  onVisibilityPaused?: () => void;
  onError?: (error: unknown) => void;
}

export class GameLoop {
  private readonly timeManager = new TimeManager();
  private readonly callbacks: GameLoopCallbacks;

  private rafId: number | null = null;
  private running = false;
  private paused = false;
  private lastTelemetryEmitMs = 0;
  private readonly telemetryIntervalMs = 200;

  private readonly boundTick = (nowMs: number): void => this.tick(nowMs);
  private readonly boundVisibilityChange = (): void => this.handleVisibilityChange();

  constructor(callbacks: GameLoopCallbacks) {
    this.callbacks = callbacks;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.timeManager.resetAll();
    this.lastTelemetryEmitMs = performance.now();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundVisibilityChange);
    }

    this.rafId = requestAnimationFrame(this.boundTick);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    this.paused = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    }
  }

  public pause(): void {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.timeManager.reset();
  }

  public resume(): void {
    if (!this.running || !this.paused) return;
    this.paused = false;
    this.timeManager.reset();
  }

  public isRunning(): boolean {
    return this.running;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getFps(): number {
    return this.timeManager.getFps();
  }

  public getOnePercentLowFps(): number {
    return this.timeManager.getOnePercentLowFps();
  }

  public getFrameTimeMs(): number {
    return this.timeManager.getFrameTimeMs();
  }

  private handleVisibilityChange(): void {
    if (typeof document === 'undefined') return;
    if (document.hidden && this.running && !this.paused) {
      this.pause();
      this.callbacks.onVisibilityPaused?.();
    } else if (!document.hidden && this.running && !this.paused) {
      this.timeManager.reset();
    }
  }

  private tick(nowMs: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.boundTick);

    try {
      if (this.paused) {
        return;
      }

      const step = this.timeManager.advance(nowMs);
      if (step.clampedDelta <= 0 && step.substeps === 0) {
        return;
      }

      this.callbacks.onInput(step.clampedDelta);

      for (let i = 0; i < step.substeps; i++) {
        this.callbacks.onFixedUpdate(TimeManager.FIXED_TIMESTEP, i === step.substeps - 1);
      }

      this.callbacks.onUpdate(step.clampedDelta, step.alpha);
      this.callbacks.onRender(step.alpha);

      if (
        this.callbacks.onTelemetryTick &&
        nowMs - this.lastTelemetryEmitMs >= this.telemetryIntervalMs
      ) {
        this.lastTelemetryEmitMs = nowMs;
        this.callbacks.onTelemetryTick(
          this.timeManager.getFps(),
          this.timeManager.getFrameTimeMs(),
        );
      }
    } catch (error) {
      this.pause();
      this.callbacks.onError?.(error);
    }
  }
}
