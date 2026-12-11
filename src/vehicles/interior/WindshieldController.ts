import * as THREE from 'three';

/**
 * Calibrates cabin windshield & side window clarity, subtle glass reflection,
 * renderOrder ordering, and exposes hooks for future Phase 08 rain/fog droplets.
 */
export class WindshieldController {
  private readonly glassMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly glassMeshes: THREE.Mesh[] = [];
  private weatherMoisture = 0;

  public bindFromSubtree(root: THREE.Object3D): void {
    this.glassMaterials.length = 0;
    this.glassMeshes.length = 0;

    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of list) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        if (mat.name.includes('Glass') || mat.name.includes('Windshield')) {
          mat.transparent = true;
          mat.opacity = 0.15;
          mat.roughness = 0.05;
          mat.metalness = 0.1;
          mat.envMapIntensity = 0.48;
          mat.depthWrite = false;
          mat.needsUpdate = true;

          child.renderOrder = 4;
          child.castShadow = false;
          child.receiveShadow = false;
          if (!this.glassMaterials.includes(mat)) {
            this.glassMaterials.push(mat);
          }
          if (!this.glassMeshes.includes(child)) {
            this.glassMeshes.push(child);
          }
        }
      }
    });
  }

  /** Reserved hook for Phase 08 rain/mist effects. */
  public setWeatherMoisture(amount01: number): void {
    this.weatherMoisture = Math.min(1, Math.max(0, amount01));
    for (const mat of this.glassMaterials) {
      mat.roughness = 0.05 + this.weatherMoisture * 0.16;
      mat.opacity = 0.15 + this.weatherMoisture * 0.08;
    }
  }

  public getWeatherMoisture(): number {
    return this.weatherMoisture;
  }

  public clear(): void {
    this.glassMaterials.length = 0;
    this.glassMeshes.length = 0;
  }
}
