import * as THREE from 'three';

export interface DistanceCullTarget {
  object: THREE.Object3D;
  maxDistance: number;
  boundingRadius: number;
}

export class LODManager {
  private readonly lodNodes = new Set<THREE.LOD>();
  private readonly cullTargets = new Set<DistanceCullTarget>();

  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  private readonly tempPos = new THREE.Vector3();
  private readonly tempSphere = new THREE.Sphere();

  public registerLOD(lod: THREE.LOD): void {
    this.lodNodes.add(lod);
  }

  public unregisterLOD(lod: THREE.LOD): void {
    this.lodNodes.delete(lod);
  }

  public registerCullTarget(target: DistanceCullTarget): void {
    this.cullTargets.add(target);
  }

  public unregisterCullTarget(target: DistanceCullTarget): void {
    this.cullTargets.delete(target);
  }

  public update(camera: THREE.PerspectiveCamera, lodBias = 1.0): void {
    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    for (const lod of this.lodNodes) {
      lod.update(camera);
    }

    const bias = Math.max(0.4, lodBias);
    for (const target of this.cullTargets) {
      target.object.getWorldPosition(this.tempPos);
      const distSq = camera.position.distanceToSquared(this.tempPos);
      const effectiveMax = target.maxDistance * bias;

      if (distSq > effectiveMax * effectiveMax) {
        target.object.visible = false;
        continue;
      }

      this.tempSphere.center.copy(this.tempPos);
      this.tempSphere.radius = target.boundingRadius;
      target.object.visible = this.frustum.intersectsSphere(this.tempSphere);
    }
  }

  public clear(): void {
    this.lodNodes.clear();
    this.cullTargets.clear();
  }
}
