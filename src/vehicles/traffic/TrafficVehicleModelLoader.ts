import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TRAFFIC_CATEGORY_ORDER, TRAFFIC_CATEGORY_SPECS } from '@gameplay/traffic/TrafficConfig';
import type { TrafficVehicleCategory } from '@gameplay/traffic/TrafficTypes';

export interface TrafficSharedLightMaterials {
  headlightsOff: THREE.MeshStandardMaterial;
  headlightsOn: THREE.MeshStandardMaterial;
  brakeOff: THREE.MeshStandardMaterial;
  brakeOn: THREE.MeshStandardMaterial;
  rearOff: THREE.MeshStandardMaterial;
  rearOn: THREE.MeshStandardMaterial;
}

export interface ClonedTrafficRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheels: THREE.Object3D[];
  headlightMeshes: THREE.Mesh[];
  brakeMeshes: THREE.Mesh[];
  rearMeshes: THREE.Mesh[];
  proxyMesh: THREE.Mesh;
}

/**
 * Loads, caches, and clones the 8 Phase 11 Himalayan AI traffic GLB templates with shared
 * PBR paint, wheel, glass, and lighting materials to minimize GPU state changes & memory.
 */
export class TrafficVehicleModelLoader {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<TrafficVehicleCategory, THREE.Group>();
  private readonly paintMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private readonly sharedProxyGeo = new THREE.BoxGeometry(1, 1, 1);

  public readonly sharedLights: TrafficSharedLightMaterials = {
    headlightsOff: new THREE.MeshStandardMaterial({
      color: 0xd9e0e8,
      roughness: 0.22,
      metalness: 0.1,
    }),
    headlightsOn: new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xfff0c4,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    }),
    brakeOff: new THREE.MeshStandardMaterial({
      color: 0x6e1414,
      emissive: 0x2a0404,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    }),
    brakeOn: new THREE.MeshStandardMaterial({
      color: 0xff2620,
      emissive: 0xff1e18,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    }),
    rearOff: new THREE.MeshStandardMaterial({
      color: 0x551412,
      roughness: 0.35,
    }),
    rearOn: new THREE.MeshStandardMaterial({
      color: 0xc8221c,
      emissive: 0xa81612,
      emissiveIntensity: 1.15,
      roughness: 0.25,
    }),
  };

  private loadPromise: Promise<void> | null = null;

  public async preloadAll(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = Promise.all(
      TRAFFIC_CATEGORY_ORDER.map(async (cat) => {
        const spec = TRAFFIC_CATEGORY_SPECS[cat];
        try {
          const gltf = await this.loader.loadAsync(spec.modelUrl);
          this.templates.set(cat, gltf.scene);
        } catch (err) {
          console.warn(`[TrafficModelLoader] Failed to load ${spec.modelUrl}; using proxy:`, err);
          this.templates.set(cat, this.createFallbackTemplate(cat));
        }
      }),
    ).then(() => undefined);
    return this.loadPromise;
  }

  public getLoadedTemplateCount(): number {
    return this.templates.size;
  }

  public instantiateRig(category: TrafficVehicleCategory, paintHex: number): ClonedTrafficRig {
    const spec = TRAFFIC_CATEGORY_SPECS[category];
    const template = this.templates.get(category) ?? this.createFallbackTemplate(category);
    const cloned = template.clone(true);
    cloned.name = `AI_${category}`;

    const paintMat = this.getOrCreatePaintMaterial(paintHex);
    const wheels: THREE.Object3D[] = [];
    const frontWheels: THREE.Object3D[] = [];
    const headlightMeshes: THREE.Mesh[] = [];
    const brakeMeshes: THREE.Mesh[] = [];
    const rearMeshes: THREE.Mesh[] = [];

    cloned.traverse((obj) => {
      if (obj.name.startsWith('Wheel_')) {
        wheels.push(obj);
        if (obj.name === 'Wheel_FL' || obj.name === 'Wheel_FR') {
          frontWheels.push(obj);
        }
      }
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nextMats = mats.map((m) => {
          const mname = m?.name ?? '';
          if (mname === 'BodyPaint') return paintMat;
          if (mname === 'Headlights') {
            headlightMeshes.push(obj);
            return this.sharedLights.headlightsOff;
          }
          if (mname === 'BrakeLights') {
            brakeMeshes.push(obj);
            return this.sharedLights.brakeOff;
          }
          if (mname === 'RearLights') {
            rearMeshes.push(obj);
            return this.sharedLights.rearOff;
          }
          return m;
        });
        obj.material = Array.isArray(obj.material) ? nextMats : (nextMats[0] ?? obj.material);
      }
    });

    const proxyMesh = new THREE.Mesh(this.sharedProxyGeo, paintMat);
    proxyMesh.scale.set(spec.widthM * 0.9, spec.heightM * 0.72, spec.lengthM * 0.94);
    proxyMesh.position.y = spec.heightM * 0.42;
    proxyMesh.visible = false;

    const root = new THREE.Group();
    root.name = `TrafficRig_${category}`;
    root.add(cloned);
    root.add(proxyMesh);

    return {
      root,
      wheels,
      frontWheels,
      headlightMeshes,
      brakeMeshes,
      rearMeshes,
      proxyMesh,
    };
  }

  public dispose(): void {
    this.templates.forEach((tpl) => {
      tpl.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material?.dispose();
        }
      });
    });
    this.templates.clear();
    this.paintMaterials.forEach((m) => m.dispose());
    this.paintMaterials.clear();
    Object.values(this.sharedLights).forEach((m) => m.dispose());
    this.sharedProxyGeo.dispose();
    this.loadPromise = null;
  }

  private getOrCreatePaintMaterial(hex: number): THREE.MeshStandardMaterial {
    let mat = this.paintMaterials.get(hex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        name: `TrafficPaint_${hex.toString(16)}`,
        color: hex,
        roughness: 0.42,
        metalness: 0.25,
      });
      this.paintMaterials.set(hex, mat);
    }
    return mat;
  }

  private createFallbackTemplate(category: TrafficVehicleCategory): THREE.Group {
    const spec = TRAFFIC_CATEGORY_SPECS[category];
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(spec.widthM, spec.heightM * 0.7, spec.lengthM),
      this.getOrCreatePaintMaterial(spec.paints[0] ?? 0x9ca3af),
    );
    mesh.position.y = spec.heightM * 0.45;
    g.add(mesh);
    return g;
  }
}
