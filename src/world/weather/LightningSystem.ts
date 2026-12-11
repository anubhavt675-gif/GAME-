import { clamp } from '@utils/math';

export interface LightningStepResult {
  flashIntensity: number;
  thunderTriggered: boolean;
}

/**
 * Controlled thunderstorm flash & thunder event scheduler with accessibility toggle.
 * Avoids harsh rapid strobing by enforcing minimum cooldown intervals & gentle exponential decay.
 */
export class LightningSystem {
  private nextStrikeTimerS = 4.5;
  private flashIntensity = 0;
  private seedState = 918273;

  private nextRand(): number {
    this.seedState = (this.seedState * 1664525 + 1013904223) >>> 0;
    return this.seedState / 4294967296;
  }

  public update(dt: number, active: boolean, accessibilityEnabled: boolean): LightningStepResult {
    const safeDt = clamp(dt, 0, 0.2);
    let thunderTriggered = false;

    if (!active || !accessibilityEnabled) {
      this.flashIntensity = Math.max(0, this.flashIntensity - safeDt * 6);
      return { flashIntensity: this.flashIntensity, thunderTriggered: false };
    }

    this.nextStrikeTimerS -= safeDt;
    if (this.nextStrikeTimerS <= 0) {
      // Controlled moderate flash envelope (capped at 0.85 to respect reduced-motion comfort)
      this.flashIntensity = 0.55 + this.nextRand() * 0.3;
      this.nextStrikeTimerS = 5.5 + this.nextRand() * 8.5;
      thunderTriggered = true;
    } else {
      this.flashIntensity = Math.max(0, this.flashIntensity * Math.exp(-safeDt * 7.5));
    }

    return {
      flashIntensity: this.flashIntensity,
      thunderTriggered,
    };
  }

  public triggerTestStrike(): void {
    this.flashIntensity = 0.8;
    this.nextStrikeTimerS = 6.0;
  }

  public reset(): void {
    this.flashIntensity = 0;
    this.nextStrikeTimerS = 4.5;
  }
}
