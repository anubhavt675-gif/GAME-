import * as THREE from 'three';

const TEXTURE_MAP_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
] as const;

export function disposeMaterial(material: THREE.Material): void {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_MAP_KEYS) {
    const candidate = matRecord[key];
    if (candidate instanceof THREE.Texture) {
      candidate.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ('geometry' in child && child.geometry instanceof THREE.BufferGeometry) {
      child.geometry.dispose();
    }
    if ('material' in child && child.material) {
      if (Array.isArray(child.material)) {
        for (const mat of child.material) {
          if (mat instanceof THREE.Material) {
            disposeMaterial(mat);
          }
        }
      } else if (child.material instanceof THREE.Material) {
        disposeMaterial(child.material);
      }
    }
  });
}
