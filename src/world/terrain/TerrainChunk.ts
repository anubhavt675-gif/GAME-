import * as THREE from 'three';
import type { TerrainChunkGeometryData } from './TerrainTypes';

export class TerrainChunk {
  public readonly key: string;
  public readonly chunkX: number;
  public readonly chunkZ: number;
  public readonly chunkSize: number;
  public readonly mesh: THREE.Mesh;

  private readonly geometry: THREE.BufferGeometry;
  private boundsLine: THREE.LineSegments | null = null;
  private lodLevel = 0;
  private segments = 0;
  private minY = 0;
  private maxY = 100;

  constructor(
    key: string,
    chunkX: number,
    chunkZ: number,
    chunkSize: number,
    material: THREE.Material,
  ) {
    this.key = key;
    this.chunkX = chunkX;
    this.chunkZ = chunkZ;
    this.chunkSize = chunkSize;

    this.geometry = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.name = `TerrainChunk_${chunkX}_${chunkZ}`;
    this.mesh.position.set(chunkX * chunkSize, 0, chunkZ * chunkSize);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = true;
  }

  public getLodLevel(): number {
    return this.lodLevel;
  }

  public getSegments(): number {
    return this.segments;
  }

  public applyGeometry(data: TerrainChunkGeometryData): void {
    this.lodLevel = data.lodLevel;
    this.segments = data.segments;
    this.minY = data.minY;
    this.maxY = data.maxY;

    this.geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    this.geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));

    const half = this.chunkSize * 0.5;
    if (!this.geometry.boundingBox) {
      this.geometry.boundingBox = new THREE.Box3();
    }
    this.geometry.boundingBox.min.set(-half, data.minY, -half);
    this.geometry.boundingBox.max.set(half, data.maxY, half);

    if (!this.geometry.boundingSphere) {
      this.geometry.boundingSphere = new THREE.Sphere();
    }
    this.geometry.boundingBox.getBoundingSphere(this.geometry.boundingSphere);

    this.updateBoundsVisualGeometry();
  }

  public setShowBounds(visible: boolean): void {
    if (visible && !this.boundsLine) {
      const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
      const boxMat = new THREE.LineBasicMaterial({
        color: 0xf6a12b,
        transparent: true,
        opacity: 0.75,
      });
      this.boundsLine = new THREE.LineSegments(boxGeo, boxMat);
      this.boundsLine.name = `ChunkBounds_${this.chunkX}_${this.chunkZ}`;
      this.mesh.add(this.boundsLine);
      this.updateBoundsVisualGeometry();
    }

    if (this.boundsLine) {
      this.boundsLine.visible = visible;
    }
  }

  private updateBoundsVisualGeometry(): void {
    if (!this.boundsLine) return;
    const height = Math.max(4, this.maxY - this.minY);
    this.boundsLine.scale.set(this.chunkSize, height, this.chunkSize);
    this.boundsLine.position.set(0, this.minY + height * 0.5, 0);
  }

  public dispose(): void {
    if (this.boundsLine) {
      this.boundsLine.removeFromParent();
      this.boundsLine.geometry.dispose();
      if (this.boundsLine.material instanceof THREE.Material) {
        this.boundsLine.material.dispose();
      }
      this.boundsLine = null;
    }
    this.mesh.removeFromParent();
    this.geometry.dispose();
  }
}
