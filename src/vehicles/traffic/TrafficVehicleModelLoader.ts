import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ALL_SPAWNABLE_TRAFFIC_CATEGORIES,
  TRAFFIC_CATEGORY_SPECS,
} from '@gameplay/traffic/TrafficConfig';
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
      ALL_SPAWNABLE_TRAFFIC_CATEGORIES.map(async (cat) => {
        const spec = TRAFFIC_CATEGORY_SPECS[cat];
        if (spec.modelUrl.startsWith('procedural://')) {
          this.templates.set(cat, this.createProceduralIndianTemplate(cat));
          return;
        }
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

  private createProceduralIndianTemplate(category: TrafficVehicleCategory): THREE.Group {
    const g = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({
      name: 'BodyPaint',
      color: TRAFFIC_CATEGORY_SPECS[category].paints[0] ?? 0x15803d,
      roughness: 0.45,
      metalness: 0.22,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.12,
      metalness: 0.2,
      transparent: true,
      opacity: 0.55,
    });
    const headMat = new THREE.MeshStandardMaterial({ name: 'Headlights', color: 0xfff8e2 });
    const brakeMat = new THREE.MeshStandardMaterial({ name: 'BrakeLights', color: 0x991b1b });

    const makeWheel = (name: string, r: number, w: number, x: number, y: number, z: number) => {
      const geo = new THREE.CylinderGeometry(r, r, w, 12);
      geo.rotateZ(Math.PI * 0.5);
      const m = new THREE.Mesh(geo, tireMat);
      m.name = name;
      m.position.set(x, y, z);
      g.add(m);
    };

    if (category === 'auto_rickshaw') {
      // Iconic Indian Green & Yellow 3-Wheeler Auto-Rickshaw
      const yellowTop = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.58, 2.35), paintMat);
      lower.position.set(0, 0.52, 0.05);
      g.add(lower);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.78, 1.95), yellowTop);
      canopy.position.set(0, 1.24, 0.2);
      g.add(canopy);

      const frontNose = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.75, 0.45), paintMat);
      frontNose.position.set(0, 0.62, -1.08);
      g.add(frontNose);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.46, 0.06), glassMat);
      windshield.position.set(0, 1.18, -0.84);
      g.add(windshield);

      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), headMat);
      hl.rotation.x = Math.PI * 0.5;
      hl.position.set(0, 0.68, -1.32);
      g.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.05), brakeMat);
      tl.position.set(0, 0.58, 1.24);
      g.add(tl);

      makeWheel('Wheel_FL', 0.22, 0.14, 0, 0.22, -0.96);
      makeWheel('Wheel_RL', 0.22, 0.14, -0.56, 0.22, 0.82);
      makeWheel('Wheel_RR', 0.22, 0.14, 0.56, 0.22, 0.82);
      return g;
    }

    if (category === 'motorcycle') {
      // Indian Commuter Motorcycle + Rider
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.25), paintMat);
      frame.position.set(0, 0.68, 0.02);
      g.add(frame);

      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.72), darkTrim);
      seat.position.set(0, 0.88, 0.22);
      g.add(seat);

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6), darkTrim);
      handle.rotation.z = Math.PI * 0.5;
      handle.position.set(0, 0.98, -0.42);
      g.add(handle);

      // Rider torso + helmet
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.26), darkTrim);
      torso.position.set(0, 1.18, 0.12);
      torso.rotation.x = 0.2;
      g.add(torso);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), paintMat);
      helmet.position.set(0, 1.54, 0.04);
      g.add(helmet);

      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), headMat);
      hl.position.set(0, 0.92, -0.62);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), brakeMat);
      tl.position.set(0, 0.84, 0.72);
      g.add(tl);

      makeWheel('Wheel_FL', 0.29, 0.1, 0, 0.29, -0.66);
      makeWheel('Wheel_RL', 0.29, 0.12, 0, 0.29, 0.64);
      return g;
    }

    // Agricultural Indian Tractor (tall hood, exhaust stack, huge rear tyres)
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.76, 1.95), paintMat);
    hood.position.set(0, 1.15, -0.45);
    g.add(hood);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 2.8), darkTrim);
    chassis.position.set(0, 0.65, 0.05);
    g.add(chassis);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.05, 8), darkTrim);
    exhaust.position.set(0.42, 1.82, -0.62);
    g.add(exhaust);

    const canopyTop = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.09, 1.45), paintMat);
    canopyTop.position.set(0, 2.26, 0.65);
    g.add(canopyTop);
    for (const px of [-0.62, 0.62]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6), darkTrim);
      post.position.set(px, 1.62, 1.15);
      g.add(post);
    }

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.08), headMat);
    hl.position.set(0, 1.12, -1.44);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.08), brakeMat);
    tl.position.set(0, 1.05, 1.42);
    g.add(tl);

    makeWheel('Wheel_FL', 0.38, 0.22, -0.78, 0.38, -1.1);
    makeWheel('Wheel_FR', 0.38, 0.22, 0.78, 0.38, -1.1);
    makeWheel('Wheel_RL', 0.68, 0.38, -0.86, 0.68, 0.78);
    makeWheel('Wheel_RR', 0.68, 0.38, 0.86, 0.68, 0.78);
    return g;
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
