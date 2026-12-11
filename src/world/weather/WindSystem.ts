import { clamp } from '@utils/math';

export interface WindSample {
  strength: number;
  gustStrength: number;
  angleRad: number;
  dirX: number;
  dirZ: number;
  speedKmh: number;
  timeS: number;
}

/**
 * Generates coherent, smooth gusting wind forces driven by weather severity.
 */
export class WindSystem {
  private elapsedS = 0;
  private baseAngleRad = 0.65;
  private currentStrength = 0.16;

  public update(dt: number, targetBaseStrength: number): WindSample {
    const safeDt = clamp(dt, 0, 0.2);
    this.elapsedS += safeDt;

    const gust =
      0.5 + 0.32 * Math.sin(this.elapsedS * 0.42) + 0.18 * Math.sin(this.elapsedS * 1.17 + 1.4);

    const effective = clamp(targetBaseStrength * (0.72 + gust * 0.52), 0, 1.4);
    this.currentStrength += (effective - this.currentStrength) * (1 - Math.exp(-safeDt * 1.8));
    this.baseAngleRad += Math.sin(this.elapsedS * 0.09) * safeDt * 0.04;

    const dirX = Math.cos(this.baseAngleRad);
    const dirZ = Math.sin(this.baseAngleRad);

    return {
      strength: this.currentStrength,
      gustStrength: clamp(gust * targetBaseStrength, 0, 1.4),
      angleRad: this.baseAngleRad,
      dirX,
      dirZ,
      speedKmh: Math.round(this.currentStrength * 46),
      timeS: this.elapsedS,
    };
  }

  public reset(): void {
    this.elapsedS = 0;
    this.currentStrength = 0.16;
  }
}
