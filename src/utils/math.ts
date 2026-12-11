export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function msToKmh(metersPerSecond: number): number {
  return metersPerSecond * 3.6;
}
