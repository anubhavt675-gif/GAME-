import * as THREE from 'three';
import type { ResourceManager } from '@core/ResourceManager';
import type { QualityPreset } from '@/types/graphics';
import { buildCockpitInterior } from './interior/CockpitInteriorBuilder';
import type { CustomInteriorGlbConfig, TruckLodTier, TruckModelConfig } from './TruckConfig';

export interface LoadedTruckWheels {
  frontLeft: THREE.Object3D | null;
  frontRight: THREE.Object3D | null;
  middleLeft: THREE.Object3D | null;
  middleRight: THREE.Object3D | null;
  rearLeft: THREE.Object3D | null;
  rearRight: THREE.Object3D | null;
}

export interface LoadedTruckRig {
  root: THREE.Group;
  lod: TruckLodTier;
  triangleCount: number;
  isFallback: boolean;
  chassis: THREE.Object3D | null;
  cabin: THREE.Object3D | null;
  cargo: THREE.Object3D | null;
  interiorMount: THREE.Object3D | null;
  interiorLoaded: boolean;
  interiorQuality?: QualityPreset;
  interiorRoot?: THREE.Group | null;
  disposeInterior?: (() => void) | null;
  steeringWheel: THREE.Object3D | null;
  mirrors: THREE.Object3D | null;
  exhaust: THREE.Object3D | null;
  headlights: THREE.Object3D | null;
  brakeLights: THREE.Object3D | null;
  indicators: THREE.Object3D | null;
  cameraAnchors: THREE.Object3D | null;
  wheels: LoadedTruckWheels;
}

interface ExternalModelConfigJson {
  normalization?: {
    scale?: [number, number, number];
    rotationY?: number;
    offset?: [number, number, number];
  };
  lods?: Partial<Record<TruckLodTier, string>>;
  interiorUrl?: string;
  customInterior?: CustomInteriorGlbConfig;
  nodeAliases?: Partial<Record<keyof TruckModelConfig['nodeAliases'], string[]>>;
}

function findObjectByAliases(
  root: THREE.Object3D,
  aliases: readonly string[],
): THREE.Object3D | null {
  for (const candidate of aliases) {
    const direct = root.getObjectByName(candidate);
    if (direct) return direct;
  }

  const lowerAliases = aliases.map((a) => a.toLowerCase());
  let fuzzyMatch: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (fuzzyMatch) return;
    const lower = obj.name.toLowerCase();
    for (const alias of lowerAliases) {
      if (lower.includes(alias)) {
        fuzzyMatch = obj;
        return;
      }
    }
  });
  return fuzzyMatch;
}

function cloneSceneWithUniqueMaterials(source: THREE.Object3D): THREE.Group {
  const clone = source.clone(true);
  clone.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (Array.isArray(node.material)) {
      node.material = node.material.map((m) => (m instanceof THREE.Material ? m.clone() : m));
    } else if (node.material instanceof THREE.Material) {
      node.material = node.material.clone();
    }
  });

  if (clone instanceof THREE.Group) {
    return clone;
  }
  const wrapper = new THREE.Group();
  wrapper.name = 'TruckRoot';
  wrapper.add(clone);
  return wrapper;
}

export function countSubtreeTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const geom = node.geometry;
    if (!(geom instanceof THREE.BufferGeometry)) return;
    if (geom.index) {
      tris += Math.round(geom.index.count / 3);
    } else {
      const pos = geom.getAttribute('position');
      if (pos) {
        tris += Math.round(pos.count / 3);
      }
    }
  });
  return tris;
}

/**
 * Loads GLB truck assets (with optional external `model-config.json` overrides),
 * normalizes orientation/scale, resolves semantic node aliases, and handles lazy interior loading.
 */
export class TruckModelLoader {
  private resolvedConfigCache: TruckModelConfig | null = null;

  public async resolveConfig(baseConfig: TruckModelConfig): Promise<TruckModelConfig> {
    if (this.resolvedConfigCache) {
      return this.resolvedConfigCache;
    }

    if (typeof fetch !== 'function') {
      this.resolvedConfigCache = baseConfig;
      return baseConfig;
    }

    try {
      const res = await fetch(baseConfig.configJsonUrl);
      if (!res.ok) {
        this.resolvedConfigCache = baseConfig;
        return baseConfig;
      }
      const json = (await res.json()) as ExternalModelConfigJson;
      const merged: TruckModelConfig = {
        ...baseConfig,
        lods: {
          ...baseConfig.lods,
          ...(json.lods ?? {}),
        },
        interiorUrl: json.interiorUrl ?? baseConfig.interiorUrl,
        customInterior: json.customInterior ?? baseConfig.customInterior,
        normalization: {
          scale: json.normalization?.scale ?? baseConfig.normalization.scale,
          rotationY: json.normalization?.rotationY ?? baseConfig.normalization.rotationY,
          offset: json.normalization?.offset ?? baseConfig.normalization.offset,
        },
        nodeAliases: {
          ...baseConfig.nodeAliases,
          ...(json.nodeAliases ?? {}),
        },
      };
      this.resolvedConfigCache = merged;
      return merged;
    } catch {
      this.resolvedConfigCache = baseConfig;
      return baseConfig;
    }
  }

  public async loadExterior(
    resourceManager: ResourceManager,
    config: TruckModelConfig,
    lod: TruckLodTier,
    onProgress?: (ratio: number) => void,
  ): Promise<LoadedTruckRig> {
    const effectiveConfig = await this.resolveConfig(config);
    const url = effectiveConfig.lods[lod];

    try {
      const gltf = await resourceManager.loadGLTF(url, onProgress);
      const rigRoot = cloneSceneWithUniqueMaterials(gltf.scene);
      rigRoot.name = 'TruckRoot';

      const { scale, rotationY, offset } = effectiveConfig.normalization;
      rigRoot.scale.set(scale[0], scale[1], scale[2]);
      rigRoot.rotation.y = rotationY;
      rigRoot.position.set(offset[0], offset[1], offset[2]);
      rigRoot.updateMatrixWorld(true);

      const aliases = effectiveConfig.nodeAliases;
      return {
        root: rigRoot,
        lod,
        triangleCount: countSubtreeTriangles(rigRoot),
        isFallback: false,
        chassis: findObjectByAliases(rigRoot, aliases.chassis),
        cabin: findObjectByAliases(rigRoot, aliases.cabin),
        cargo: findObjectByAliases(rigRoot, aliases.cargo),
        interiorMount: findObjectByAliases(rigRoot, aliases.interior),
        interiorLoaded: false,
        steeringWheel: findObjectByAliases(rigRoot, aliases.steeringWheel),
        mirrors: findObjectByAliases(rigRoot, aliases.mirrors),
        exhaust: findObjectByAliases(rigRoot, aliases.exhaust),
        headlights: findObjectByAliases(rigRoot, aliases.headlights),
        brakeLights: findObjectByAliases(rigRoot, aliases.brakeLights),
        indicators: findObjectByAliases(rigRoot, aliases.indicators),
        cameraAnchors: findObjectByAliases(rigRoot, aliases.cameraAnchors),
        wheels: {
          frontLeft: findObjectByAliases(rigRoot, aliases.frontLeftWheel),
          frontRight: findObjectByAliases(rigRoot, aliases.frontRightWheel),
          middleLeft: findObjectByAliases(rigRoot, aliases.middleLeftWheel),
          middleRight: findObjectByAliases(rigRoot, aliases.middleRightWheel),
          rearLeft: findObjectByAliases(rigRoot, aliases.rearLeftWheel),
          rearRight: findObjectByAliases(rigRoot, aliases.rearRightWheel),
        },
      };
    } catch (error) {
      console.warn(
        `[TruckModelLoader] Failed to load "${url}", mounting emergency recovery rig:`,
        error,
      );
      onProgress?.(1);
      return this.buildEmergencyFallbackRig(effectiveConfig, lod);
    }
  }

  /**
   * Normalizes an external Sketchfab / glTF cockpit model into the RHD Shivalik cabin envelope
   * (`X: [-1.08, 1.08], Y: [1.38, 2.82], Z: [-2.82, -1.42]`), optionally mirroring LHD interiors to RHD.
   */
  public normalizeExternalInterior(
    group: THREE.Group,
    cfg: CustomInteriorGlbConfig,
  ): void {
    group.updateMatrixWorld(true);

    if (cfg.autoFitCabin) {
      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      if (size.x > 0.01 && size.y > 0.01 && size.z > 0.01) {
        const targetWidth = 2.16;
        const targetHeight = 1.4;
        const targetDepth = 1.38;
        const uniformScale = Math.min(
          targetWidth / size.x,
          targetHeight / size.y,
          targetDepth / size.z,
        );
        group.scale.multiplyScalar(uniformScale);
        group.position.set(
          -center.x * uniformScale,
          2.08 - center.y * uniformScale,
          -2.14 - center.z * uniformScale,
        );
      }
    }

    if (cfg.scale) {
      group.scale.multiply(new THREE.Vector3(cfg.scale[0], cfg.scale[1], cfg.scale[2]));
    }
    if (cfg.mirrorToRhd) {
      group.scale.x *= -1;
      group.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (m instanceof THREE.Material) {
            m.side = THREE.DoubleSide;
          }
        }
      });
    }
    if (cfg.rotationY) {
      group.rotation.y += cfg.rotationY;
    }
    if (cfg.offset) {
      group.position.x += cfg.offset[0];
      group.position.y += cfg.offset[1];
      group.position.z += cfg.offset[2];
    }
    group.updateMatrixWorld(true);
  }

  public async loadInteriorIntoRig(
    resourceManager: ResourceManager,
    config: TruckModelConfig,
    rig: LoadedTruckRig,
    preset: QualityPreset = 'HIGH',
    maxAnisotropy = 4,
  ): Promise<THREE.Object3D | null> {
    if (rig.isFallback) {
      return rig.interiorMount;
    }
    if (rig.interiorLoaded && rig.interiorQuality === preset && rig.interiorRoot) {
      return rig.interiorRoot;
    }

    // Dispose any previously mounted cockpit before rebuilding at new quality tier
    if (rig.interiorRoot) {
      rig.interiorRoot.removeFromParent();
      rig.interiorRoot = null;
    }
    if (rig.disposeInterior) {
      rig.disposeInterior();
      rig.disposeInterior = null;
    }

    const effectiveConfig = await this.resolveConfig(config);
    const mount = rig.interiorMount ?? rig.root;

    // Optional external Sketchfab / custom GLB cockpit (configured in model-config.json)
    if (effectiveConfig.customInterior?.enabled && effectiveConfig.customInterior.url) {
      try {
        const gltf = await resourceManager.loadGLTF(effectiveConfig.customInterior.url);
        const externalRoot = cloneSceneWithUniqueMaterials(gltf.scene);
        externalRoot.name = 'LoadedCabinInterior';
        this.normalizeExternalInterior(externalRoot, effectiveConfig.customInterior);
        mount.add(externalRoot);

        rig.interiorLoaded = true;
        rig.interiorQuality = preset;
        rig.interiorRoot = externalRoot;
        rig.disposeInterior = () => {
          externalRoot.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const m of mats) {
              if (m instanceof THREE.Material) m.dispose();
            }
          });
        };
        rig.steeringWheel =
          findObjectByAliases(externalRoot, effectiveConfig.nodeAliases.steeringWheel) ??
          rig.steeringWheel;
        rig.triangleCount = countSubtreeTriangles(rig.root);
        return externalRoot;
      } catch (error) {
        console.warn(
          `[TruckModelLoader] Custom cockpit GLB "${effectiveConfig.customInterior.url}" unavailable; falling back to procedural 3D cockpit:`,
          error,
        );
      }
    }

    const built = buildCockpitInterior(preset, maxAnisotropy);
    mount.add(built.root);

    rig.interiorLoaded = true;
    rig.interiorQuality = preset;
    rig.interiorRoot = built.root;
    rig.disposeInterior = built.dispose;
    rig.steeringWheel =
      built.steeringWheel ??
      findObjectByAliases(built.root, effectiveConfig.nodeAliases.steeringWheel) ??
      rig.steeringWheel;
    rig.triangleCount = countSubtreeTriangles(rig.root);
    return built.root;
  }

  private buildEmergencyFallbackRig(config: TruckModelConfig, lod: TruckLodTier): LoadedTruckRig {
    const root = new THREE.Group();
    root.name = 'TruckRootFallback';

    const chassisMat = new THREE.MeshStandardMaterial({
      name: 'Mat_ChassisSteel',
      color: 0x26292e,
      roughness: 0.72,
      metalness: 0.45,
    });
    const cabMat = new THREE.MeshStandardMaterial({
      name: 'Mat_CabPaint',
      color: 0xd8621e,
      roughness: 0.48,
      metalness: 0.32,
    });
    const tarpMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Tarpaulin',
      color: 0x3e422e,
      roughness: 0.88,
      metalness: 0.02,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      name: 'Mat_TireRubber',
      color: 0x1d1f22,
      roughness: 0.88,
      metalness: 0.04,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.36, 8.1), chassisMat);
    chassis.name = 'Chassis';
    chassis.position.set(0, 0.84, 0.05);
    root.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.32, 1.85, 2.2), cabMat);
    cabin.name = 'Cabin';
    cabin.position.set(0, 1.95, -2.55);
    root.add(cabin);

    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.2, 5.2), tarpMat);
    cargo.name = 'CargoBody';
    cargo.position.set(0, 2.15, 1.5);
    root.add(cargo);

    const wheelGeo = new THREE.CylinderGeometry(
      config.dimensionsM.wheelRadius,
      config.dimensionsM.wheelRadius,
      0.32,
      16,
    );
    wheelGeo.rotateZ(Math.PI * 0.5);

    const makeWheel = (name: string, pos: [number, number, number]): THREE.Group => {
      const grp = new THREE.Group();
      grp.name = name;
      grp.position.set(pos[0], pos[1], pos[2]);
      grp.add(new THREE.Mesh(wheelGeo, tireMat));
      root.add(grp);
      return grp;
    };

    const wp = config.wheels;
    const wheels: LoadedTruckWheels = {
      frontLeft: makeWheel('FrontLeftWheel', wp[0]!.defaultPosition),
      frontRight: makeWheel('FrontRightWheel', wp[1]!.defaultPosition),
      middleLeft: makeWheel('MiddleLeftWheel', wp[2]!.defaultPosition),
      middleRight: makeWheel('MiddleRightWheel', wp[3]!.defaultPosition),
      rearLeft: makeWheel('RearLeftWheel', wp[4]!.defaultPosition),
      rearRight: makeWheel('RearRightWheel', wp[5]!.defaultPosition),
    };

    return {
      root,
      lod,
      triangleCount: countSubtreeTriangles(root),
      isFallback: true,
      chassis,
      cabin,
      cargo,
      interiorMount: null,
      interiorLoaded: false,
      steeringWheel: null,
      mirrors: null,
      exhaust: null,
      headlights: null,
      brakeLights: null,
      indicators: null,
      cameraAnchors: null,
      wheels,
    };
  }
}
