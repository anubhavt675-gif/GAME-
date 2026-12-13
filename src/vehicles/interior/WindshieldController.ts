import * as THREE from 'three';

/**
 * Calibrates cabin windshield & side window clarity so the exterior road remains
 * crisp and vivid without milky white haze, excessive sky reflection, or depth-write artifacts.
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
          mat.color.setHex(0xdce8f0);
          mat.transparent = true;
          mat.opacity = 0.035; // Crystal-clear minimal glass tint (zero milky haze)
          mat.roughness = 0.04;
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.08;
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

  public setWeatherMoisture(amount01: number): void {
    this.weatherMoisture = Math.min(1, Math.max(0, amount01));
    for (const mat of this.glassMaterials) {
      mat.roughness = 0.04 + this.weatherMoisture * 0.14;
      mat.opacity = 0.035 + this.weatherMoisture * 0.075;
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
