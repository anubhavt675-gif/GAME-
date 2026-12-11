import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';

export class LightingManager {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly ambientLight: THREE.AmbientLight;
  public readonly sunDirection = new THREE.Vector3(0.68, 0.44, 0.58).normalize();

  private readonly sunDistance = 260;
  private shadowExtent = 95;
  private currentMapSize = 1024;
  private targetScene: THREE.Scene;

  constructor(scene: THREE.Scene, initialProfile: QualityProfile) {
    this.targetScene = scene;
    this.sunLight = new THREE.DirectionalLight(0xfff3e0, 2.35);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(this.sunDistance);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 650;
    this.sunLight.shadow.camera.left = -this.shadowExtent;
    this.sunLight.shadow.camera.right = this.shadowExtent;
    this.sunLight.shadow.camera.top = this.shadowExtent;
    this.sunLight.shadow.camera.bottom = -this.shadowExtent;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.028;

    this.hemiLight = new THREE.HemisphereLight(0x9ac5ee, 0x5c664e, 0.54);
    this.ambientLight = new THREE.AmbientLight(0xd2e2f2, 0.08);

    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
    scene.add(this.hemiLight);
    scene.add(this.ambientLight);

    this.applyQuality(initialProfile);
  }

  public applyEnvironmentMap(
    scene: THREE.Scene,
    envMap: THREE.Texture,
    profile: QualityProfile,
  ): void {
    this.targetScene = scene;
    scene.environment = envMap;
    this.updateEnvironmentIntensity(profile);
  }

  private updateEnvironmentIntensity(profile: QualityProfile): void {
    const intensityByPreset = {
      LOW: 0.45,
      MEDIUM: 0.55,
      HIGH: 0.62,
      ULTRA: 0.68,
    } as const;
    this.targetScene.environmentIntensity = intensityByPreset[profile.preset];
  }

  public applyQuality(profile: QualityProfile): void {
    this.sunLight.castShadow = profile.shadowsEnabled;
    this.shadowExtent = profile.preset === 'ULTRA' ? 120 : profile.preset === 'HIGH' ? 95 : 70;
    this.sunLight.shadow.camera.left = -this.shadowExtent;
    this.sunLight.shadow.camera.right = this.shadowExtent;
    this.sunLight.shadow.camera.top = this.shadowExtent;
    this.sunLight.shadow.camera.bottom = -this.shadowExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    if (profile.shadowsEnabled && this.currentMapSize !== profile.shadowMapSize) {
      this.currentMapSize = profile.shadowMapSize;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    }

    this.updateEnvironmentIntensity(profile);
  }

  public followTarget(targetPos: THREE.Vector3): void {
    const texelWorldSize = (this.shadowExtent * 2) / this.currentMapSize;
    const snappedX = Math.round(targetPos.x / texelWorldSize) * texelWorldSize;
    const snappedZ = Math.round(targetPos.z / texelWorldSize) * texelWorldSize;

    this.sunLight.target.position.set(snappedX, targetPos.y, snappedZ);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.position
      .set(snappedX, targetPos.y, snappedZ)
      .addScaledVector(this.sunDirection, this.sunDistance);
  }

  public dispose(): void {
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.dispose();
    this.hemiLight.dispose();
    this.ambientLight.dispose();
  }
}
