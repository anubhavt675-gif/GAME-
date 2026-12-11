import * as THREE from 'three';
import type { HeightmapGenerator } from './HeightmapGenerator';
import type { SurfaceType } from './TerrainTypes';

export class TerrainSampler {
  private readonly heightmap: HeightmapGenerator;
  private readonly chunkSize: number;
  private readonly isChunkLoadedFn: (chunkX: number, chunkZ: number) => boolean;

  constructor(
    heightmap: HeightmapGenerator,
    isChunkLoadedFn: (chunkX: number, chunkZ: number) => boolean = () => true,
  ) {
    this.heightmap = heightmap;
    this.chunkSize = heightmap.config.chunkSize;
    this.isChunkLoadedFn = isChunkLoadedFn;
  }

  public getHeightAt(x: number, z: number): number {
    return this.heightmap.sampleHeight(x, z);
  }

  public getNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const [nx, ny, nz] = this.heightmap.sampleNormal(x, z);
    return out.set(nx, ny, nz);
  }

  public getSlopeAt(x: number, z: number): number {
    return this.heightmap.sampleSlopeDeg(x, z);
  }

  public getSurfaceTypeAt(x: number, z: number): SurfaceType {
    return this.heightmap.classifySurface(x, z);
  }

  public isTerrainLoaded(x: number, z: number): boolean {
    const chunkX = Math.round(x / this.chunkSize);
    const chunkZ = Math.round(z / this.chunkSize);
    return this.isChunkLoadedFn(chunkX, chunkZ);
  }
}
