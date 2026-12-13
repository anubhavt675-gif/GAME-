import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { ResourceManager } from '@core/ResourceManager';
import type { StaticBoxDescriptor } from '@rendering/SceneManager';
import { disposeObject3D } from '@utils/disposal';

export interface YardAnchorPose {
  position: [number, number, number];
  yawRad: number;
}

interface GlbPlacement {
  x: number;
  y: number;
  z: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  targetHeight?: number;
  targetSize?: readonly [number, number, number];
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  options: { repeatX?: number; repeatY?: number; isColor?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.isColor === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.repeatX || options.repeatY) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = options.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Reference-faithful, realistic 3D Indian Logistics Complex: Sharma Transport Yard.
 * Built with 5 photo-scanned CC0 Poly Haven PBR texture sets (Albedo + Normal + ARM)
 * and 19 real CC0 Poly Haven 3D GLB models (rolling shutter door, architectural windows,
 * exterior AC unit, oil barrels, sculpted tyres, warehouse racks, cargo boxes/crates,
 * hand truck, hanging industrial lamps, gutters, floodlights, CCTV cameras, fire extinguisher,
 * electrical utility boxes, planter boxes, and dense botanical shrubs).
 */
export class SharmaTransportYard {
  public readonly group = new THREE.Group();
  public readonly groundY = 76.16;

  // Preserved world-space anchor coordinates for seamless mission & spawn alignment
  public readonly truckSpawnXZ: readonly [number, number] = [-15.0, 24.5];
  public readonly truckSpawnYawRad = 0; // faces -Z toward cargo bay & orange highway gateway
  public readonly cargoBayPos = new THREE.Vector3(-15.0, 76.16, 7.0);
  public readonly garageBayPos = new THREE.Vector3(-23.5, 76.16, 17.5);
  public readonly yardExitPos = new THREE.Vector3(-7.0, 76.16, -6.5);

  private readonly staticColliders: StaticBoxDescriptor[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly nightEmissiveMats: THREE.MeshStandardMaterial[] = [];
  private readonly yardCenter = new THREE.Vector3(-16, 76.2, 12);
  private interiorLight: THREE.PointLight | null = null;
  private lastCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private disposed = false;

  constructor() {
    this.group.name = 'SharmaTransportYard';
  }

  /**
   * World-space exclusion discs so procedural grass tufts, wild rocks, and highway bushes
   * never poke through the interlocking paver courtyard, gateway apron, or roadside dhaba.
   */
  public getExclusionZones(): Array<{ x: number; z: number; radiusM: number }> {
    return [
      { x: -19.0, z: 12.0, radiusM: 28.0 },
      { x: -7.0, z: -7.0, radiusM: 13.0 },
      { x: 13.5, z: -8.5, radiusM: 10.0 },
    ];
  }

  private loadOptionalWebp(
    url: string,
    repeatX: number,
    repeatY: number,
    isColor: boolean,
    anisotropy: number,
  ): THREE.Texture | null {
    if (typeof document === 'undefined') return null;
    try {
      const loader = new THREE.TextureLoader();
      const tex = loader.load(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = anisotropy;
      this.textures.push(tex);
      return tex;
    } catch {
      return null;
    }
  }

  private loadPbrSet(
    basePath: string,
    repeatX: number,
    repeatY: number,
    anisotropy: number,
  ): {
    albedo: THREE.Texture | null;
    normal: THREE.Texture | null;
    arm: THREE.Texture | null;
  } {
    return {
      albedo: this.loadOptionalWebp(`${basePath}_albedo.webp`, repeatX, repeatY, true, anisotropy),
      normal: this.loadOptionalWebp(`${basePath}_normal.webp`, repeatX, repeatY, false, anisotropy),
      arm: this.loadOptionalWebp(`${basePath}_arm.webp`, repeatX, repeatY, false, anisotropy),
    };
  }

  /**
   * Asynchronously loads a cached CC0 GLB model via ResourceManager, normalizes its pivot
   * so X/Z are centered and bottom sits flush at y=0, scales to target dimensions, and adds
   * all requested instances to `parent`.
   */
  private placeGlbInstances(
    resourceManager: ResourceManager | undefined,
    url: string,
    parent: THREE.Object3D,
    placements: readonly GlbPlacement[],
    castShadows: boolean,
  ): void {
    if (!resourceManager || typeof document === 'undefined' || placements.length === 0) return;

    void resourceManager
      .loadGLTF(url)
      .then((gltf) => {
        if (this.disposed) return;
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(template);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const nativeW = Math.max(0.05, size.x);
        const nativeH = Math.max(0.05, size.y);
        const nativeD = Math.max(0.05, size.z);
        const nativeMinY = box.min.y;

        // Collect static child meshes so repeated placements (>=2) batch into GPU InstancedMesh!
        const templateMeshes: THREE.Mesh[] = [];
        let hasSkinned = false;
        template.traverse((child) => {
          if ((child as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true;
          if ((child as THREE.Mesh).isMesh) {
            templateMeshes.push(child as THREE.Mesh);
          }
        });

        if (placements.length >= 2 && templateMeshes.length > 0 && !hasSkinned) {
          const instGroup = new THREE.Group();
          const pivotMat = new THREE.Matrix4();
          const normMat = new THREE.Matrix4();
          const finalMat = new THREE.Matrix4();
          const posVec = new THREE.Vector3();
          const quat = new THREE.Quaternion();
          const euler = new THREE.Euler();
          const oneVec = new THREE.Vector3(1, 1, 1);
          const scaleVec = new THREE.Vector3();
          const offsetVec = new THREE.Vector3();
          const identQuat = new THREE.Quaternion();

          for (const srcMesh of templateMeshes) {
            const instMesh = new THREE.InstancedMesh(
              srcMesh.geometry,
              srcMesh.material,
              placements.length,
            );
            instMesh.castShadow = castShadows;
            instMesh.receiveShadow = true;

            for (let i = 0; i < placements.length; i++) {
              const p = placements[i]!;
              euler.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);
              quat.setFromEuler(euler);
              posVec.set(p.x, p.y, p.z);
              pivotMat.compose(posVec, quat, oneVec);

              if (p.targetSize) {
                const sx = p.targetSize[0] / nativeW;
                const sy = p.targetSize[1] / nativeH;
                const sz = p.targetSize[2] / nativeD;
                scaleVec.set(sx, sy, sz);
                offsetVec.set(-center.x * sx, -nativeMinY * sy, -center.z * sz);
              } else {
                const s = (p.targetHeight ?? nativeH) / nativeH;
                scaleVec.set(s, s, s);
                offsetVec.set(-center.x * s, -nativeMinY * s, -center.z * s);
              }
              normMat.compose(offsetVec, identQuat, scaleVec);

              finalMat.copy(pivotMat).multiply(normMat).multiply(srcMesh.matrixWorld);
              instMesh.setMatrixAt(i, finalMat);
            }
            instMesh.instanceMatrix.needsUpdate = true;
            instMesh.computeBoundingSphere();
            instGroup.add(instMesh);
          }

          parent.add(instGroup);
          return;
        }

        for (const p of placements) {
          const pivot = new THREE.Group();
          pivot.position.set(p.x, p.y, p.z);
          pivot.rotation.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);

          const clone = template.clone(true);
          if (p.targetSize) {
            const sx = p.targetSize[0] / nativeW;
            const sy = p.targetSize[1] / nativeH;
            const sz = p.targetSize[2] / nativeD;
            clone.scale.set(sx, sy, sz);
            clone.position.set(-center.x * sx, -nativeMinY * sy, -center.z * sz);
          } else {
            const s = (p.targetHeight ?? nativeH) / nativeH;
            clone.scale.setScalar(s);
            clone.position.set(-center.x * s, -nativeMinY * s, -center.z * s);
          }

          clone.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.castShadow = castShadows;
              m.receiveShadow = true;
            }
          });

          pivot.add(clone);
          parent.add(pivot);
        }
      })
      .catch(() => {
        // Graceful fallback if model fetch fails in offline/test mode
      });
  }

  public init(
    scene: THREE.Scene,
    profile: QualityProfile,
    resourceManager?: ResourceManager,
  ): void {
    this.disposed = false;
    const castShadows = profile.shadowsEnabled && profile.preset !== 'LOW';
    const aniso = Math.max(1, profile.maxAnisotropy);
    const y = this.groundY;
    const surfaceY = y + 0.03; // clears any slight heightmap undulation beneath the courtyard pad

    const trackTex = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
      if (t) this.textures.push(t);
      return t;
    };

    // ==================== REAL PHOTO-SCANNED CC0 POLY HAVEN PBR SETS ====================
    const paversPbr = this.loadPbrSet('/assets/pbr/roads/interlocking_pavers', 16, 26, aniso);
    const corrPbr = this.loadPbrSet('/assets/pbr/warehouses/corrugated_iron', 8, 3, aniso);
    const plasterPbr = this.loadPbrSet('/assets/pbr/buildings/painted_plaster', 3, 2, aniso);
    const concretePbr = this.loadPbrSet('/assets/pbr/buildings/concrete_wall', 6, 1, aniso);
    const metalPlatePbr = this.loadPbrSet('/assets/pbr/garages/metal_plate', 1, 3, aniso);

    // Ground-Contact Baked AO Skirt Texture (soft dark gradient around building footprints)
    const groundAOTex = trackTex(
      makeCanvasTexture(
        128,
        128,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          const grad = ctx.createRadialGradient(
            w * 0.5,
            h * 0.5,
            w * 0.22,
            w * 0.5,
            h * 0.5,
            w * 0.5,
          );
          grad.addColorStop(0, 'rgba(10, 12, 16, 0.52)');
          grad.addColorStop(0.7, 'rgba(10, 12, 16, 0.26)');
          grad.addColorStop(1, 'rgba(10, 12, 16, 0.0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        },
        { anisotropy: 2 },
      ),
    );
    const groundAOMat = new THREE.MeshBasicMaterial({
      map: groundAOTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const addGroundAO = (
      parent: THREE.Object3D,
      cx: number,
      cz: number,
      widthX: number,
      depthZ: number,
      localY = 0.015,
    ): void => {
      const aoPlane = new THREE.Mesh(new THREE.PlaneGeometry(widthX, depthZ), groundAOMat);
      aoPlane.rotation.x = -Math.PI * 0.5;
      aoPlane.position.set(cx, localY, cz);
      parent.add(aoPlane);
    };

    // Weathered Yellow & Black Hazard Curb Texture (paint markings)
    const curbTex = trackTex(
      makeCanvasTexture(
        256,
        64,
        (ctx, w, h) => {
          for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = (x / 64) % 2 === 0 ? '#dca412' : '#1b1e24';
            ctx.fillRect(x, 0, 64, h);
          }
          for (let i = 0; i < 45; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(90, 82, 68, 0.16)' : 'rgba(20, 22, 26, 0.14)';
            ctx.fillRect((i * 47) % w, (i * 19) % h, 10 + (i % 14), 4);
          }
        },
        { repeatX: 12, repeatY: 1, anisotropy: aniso },
      ),
    );

    // ==================== SHARED PBR MATERIALS (FULL ALBEDO + NORMAL + ARM) ====================
    const yardPadMat = new THREE.MeshStandardMaterial({
      map: paversPbr.albedo,
      normalMap: paversPbr.normal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      aoMap: paversPbr.arm,
      aoMapIntensity: 0.5,
      roughnessMap: paversPbr.arm,
      color: 0xd8dde2,
      roughness: 0.92,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: concretePbr.albedo,
      normalMap: concretePbr.normal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      aoMap: concretePbr.arm,
      aoMapIntensity: 0.3,
      roughnessMap: concretePbr.arm,
      color: 0xebeff3,
      roughness: 0.88,
      metalness: 0.02,
    });
    const concreteCapMat = new THREE.MeshStandardMaterial({
      map: concretePbr.albedo,
      normalMap: concretePbr.normal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0xe4e8ec,
      roughness: 0.85,
      metalness: 0.02,
    });
    const plasterCreamMat = new THREE.MeshStandardMaterial({
      map: plasterPbr.albedo,
      normalMap: plasterPbr.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      aoMap: plasterPbr.arm,
      aoMapIntensity: 0.45,
      roughnessMap: plasterPbr.arm,
      color: 0xf7f0e2,
      roughness: 0.92,
      metalness: 0.02,
    });
    const orangeDadoMat = new THREE.MeshStandardMaterial({
      map: plasterPbr.albedo,
      normalMap: plasterPbr.normal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: plasterPbr.arm,
      color: 0xe36222,
      roughness: 0.82,
      metalness: 0.04,
    });
    const gatewayOrangeMat = new THREE.MeshStandardMaterial({
      map: metalPlatePbr.albedo,
      normalMap: metalPlatePbr.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      aoMap: metalPlatePbr.arm,
      aoMapIntensity: 0.25,
      roughnessMap: metalPlatePbr.arm,
      color: 0xff752b,
      roughness: 0.52,
      metalness: 0.12,
    });
    const corrugatedWallMat = new THREE.MeshStandardMaterial({
      map: corrPbr.albedo,
      normalMap: corrPbr.normal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      aoMap: corrPbr.arm,
      aoMapIntensity: 0.35,
      roughnessMap: corrPbr.arm,
      color: 0xe6ecf2,
      roughness: 0.68,
      metalness: 0.18,
    });
    const gableWallMat = new THREE.MeshStandardMaterial({
      map: corrPbr.albedo,
      normalMap: corrPbr.normal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      aoMap: corrPbr.arm,
      aoMapIntensity: 0.35,
      roughnessMap: corrPbr.arm,
      color: 0xe0e6ee,
      roughness: 0.7,
      metalness: 0.18,
      side: THREE.DoubleSide,
    });
    const roofDarkSteelMat = new THREE.MeshStandardMaterial({
      map: corrPbr.albedo,
      normalMap: corrPbr.normal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: corrPbr.arm,
      color: 0x64707f,
      roughness: 0.68,
      metalness: 0.35,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      map: metalPlatePbr.albedo,
      normalMap: metalPlatePbr.normal,
      roughnessMap: metalPlatePbr.arm,
      color: 0x353f4b,
      roughness: 0.62,
      metalness: 0.42,
    });
    const interiorDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1a2028,
      roughness: 0.92,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const clerestoryGlassMat = new THREE.MeshStandardMaterial({
      color: 0x94b8d4,
      roughness: 0.22,
      metalness: 0.18,
      emissive: 0x3b4d61,
      emissiveIntensity: 0.22,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.04,
    });
    const yellowSafetyMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.64,
      metalness: 0.08,
    });
    const darkRubberMat = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      roughness: 0.9,
      metalness: 0.05,
    });
    const warmLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    this.nightEmissiveMats.push(warmLampMat);

    // ==================== 1. INTERLOCKING PAVER COURTYARD & MARKINGS ====================
    const padMesh = new THREE.Mesh(new THREE.BoxGeometry(30, 0.56, 48), yardPadMat);
    padMesh.position.set(-19, surfaceY - 0.28, 11.5);
    padMesh.receiveShadow = true;
    this.group.add(padMesh);

    const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.52, 18), yardPadMat);
    apronMesh.position.set(-5.0, surfaceY - 0.265, -4.5);
    apronMesh.receiveShadow = true;
    this.group.add(apronMesh);

    // Static ground colliders (flush with highway surface)
    this.staticColliders.push({
      tag: 'surface:asphalt',
      position: [-19, y - 0.5, 11.5],
      halfExtents: [15.5, 0.5, 24.5],
    });
    this.staticColliders.push({
      tag: 'surface:asphalt',
      position: [-5.5, y - 0.5, -4.5],
      halfExtents: [5.5, 0.5, 9.5],
    });

    // Painted Truck Parking Bay lines + concrete wheel stop
    const bayLineGeo = new THREE.BoxGeometry(0.18, 0.02, 11.2);
    for (const dx of [-2.45, 2.45]) {
      const line = new THREE.Mesh(bayLineGeo, yellowSafetyMat);
      line.position.set(this.truckSpawnXZ[0] + dx, surfaceY + 0.012, this.truckSpawnXZ[1]);
      line.receiveShadow = true;
      this.group.add(line);
    }
    const backStop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.32), concreteCapMat);
    backStop.position.set(this.truckSpawnXZ[0], surfaceY + 0.11, this.truckSpawnXZ[1] + 5.9);
    backStop.castShadow = castShadows;
    backStop.receiveShadow = true;
    this.group.add(backStop);

    const apronStripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 22.0), curbMat);
    apronStripe.position.set(-20.6, surfaceY + 0.012, 10.5);
    apronStripe.receiveShadow = true;
    this.group.add(apronStripe);

    // White directional exit arrow painted on interlocking pavers near orange gateway
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 2.4), arrowMat);
    arrowShaft.position.set(-8.5, surfaceY + 0.012, -2.2);
    arrowShaft.receiveShadow = true;
    this.group.add(arrowShaft);
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 3), arrowMat);
    arrowHead.rotation.x = -Math.PI * 0.5;
    arrowHead.position.set(-8.5, surfaceY + 0.014, -3.7);
    arrowHead.receiveShadow = true;
    this.group.add(arrowHead);

    // ==================== 2. SHARMA TRANSPORT CO. OFFICE (LEFT) ====================
    const officeGroup = new THREE.Group();
    officeGroup.name = 'SharmaTransportOffice';
    officeGroup.position.set(-28.5, surfaceY, 27.5);
    addGroundAO(officeGroup, 0, 0, 10.6, 12.2);

    const officeBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 8.6), plasterCreamMat);
    officeBody.position.y = 1.8;
    officeBody.castShadow = castShadows;
    officeBody.receiveShadow = true;
    officeGroup.add(officeBody);

    const officePlinth = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.22, 8.92), concreteCapMat);
    officePlinth.position.y = 0.11;
    officePlinth.receiveShadow = true;
    officeGroup.add(officePlinth);

    const officeDado = new THREE.Mesh(new THREE.BoxGeometry(7.32, 0.9, 8.72), orangeDadoMat);
    officeDado.position.y = 0.56;
    officeDado.receiveShadow = true;
    officeGroup.add(officeDado);

    const officeRoof = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.28, 9.5), concreteCapMat);
    officeRoof.position.y = 3.74;
    officeRoof.castShadow = castShadows;
    officeRoof.receiveShadow = true;
    officeGroup.add(officeRoof);
    const officeParapet = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.44, 9.0), plasterCreamMat);
    officeParapet.position.y = 4.06;
    officeParapet.castShadow = castShadows;
    officeGroup.add(officeParapet);
    const officeParapetCap = new THREE.Mesh(new THREE.BoxGeometry(7.78, 0.09, 9.18), concreteCapMat);
    officeParapetCap.position.y = 4.31;
    officeGroup.add(officeParapetCap);

    // Concrete chhajja sun-shades & sills framing the REAL 3D GLB architectural windows
    for (const wz of [-1.85, 1.85]) {
      const chhajja = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 2.25), concreteCapMat);
      chhajja.position.set(3.78, 2.84, wz);
      chhajja.castShadow = castShadows;
      officeGroup.add(chhajja);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 2.15), concreteCapMat);
      sill.position.set(3.72, 1.32, wz);
      sill.castShadow = castShadows;
      officeGroup.add(sill);
    }

    // REAL 3D CC0 GLB Architectural Windows on Office (+X facade, proud of wall surface)
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/rollershutter_window_01.glb',
      officeGroup,
      [
        { x: 3.74, y: 1.36, z: -1.85, rotY: Math.PI * 0.5, targetHeight: 1.42 },
        { x: 3.74, y: 1.36, z: 1.85, rotY: Math.PI * 0.5, targetHeight: 1.42 },
      ],
      castShadows,
    );

    // REAL 3D CC0 GLB Exterior AC Condenser Unit mounted on Office facade
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/exterior_aircon_unit.glb',
      officeGroup,
      [{ x: 3.92, y: 1.95, z: 3.6, rotY: Math.PI * 0.5, targetHeight: 0.78 }],
      castShadows,
    );

    // REAL 3D CC0 GLB Electrical Utility Box on Office side wall
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/utility_box_01.glb',
      officeGroup,
      [{ x: 2.3, y: 1.35, z: -4.42, rotY: Math.PI, targetHeight: 0.72 }],
      false,
    );

    // Side recessed steel entry door with concrete step & awning (facing -Z toward garage)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.3, 0.18), concreteCapMat);
    doorFrame.position.set(1.2, 1.15, -4.3);
    officeGroup.add(doorFrame);
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.18, 0.16), darkSteelMat);
    doorMesh.position.set(1.2, 1.1, -4.34);
    officeGroup.add(doorMesh);
    const doorChhajja = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.48), concreteCapMat);
    doorChhajja.position.set(1.2, 2.36, -4.52);
    officeGroup.add(doorChhajja);

    // Rooftop Ribbed Black Sintex Water Tank on concrete plinth
    const tankPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.35, 1.85), concreteCapMat);
    tankPlinth.position.set(-1.2, 4.42, 1.2);
    officeGroup.add(tankPlinth);
    const waterTank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.78, 1.48, 16),
      darkRubberMat,
    );
    waterTank.position.set(-1.2, 5.3, 1.2);
    waterTank.castShadow = castShadows;
    officeGroup.add(waterTank);
    for (const ry of [4.92, 5.3, 5.68]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.035, 6, 16), darkSteelMat);
      rib.rotation.x = Math.PI * 0.5;
      rib.position.set(-1.2, ry, 1.2);
      officeGroup.add(rib);
    }
    const tankLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.35, 0.16, 12),
      darkSteelMat,
    );
    tankLid.position.set(-1.2, 6.1, 1.2);
    officeGroup.add(tankLid);

    // Sharma Transport Co. Steel-Framed Fascia Signboard
    const officeSignTex = trackTex(
      makeCanvasTexture(512, 128, (ctx, w, h) => {
        ctx.fillStyle = '#151e2c';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#e65c19';
        ctx.fillRect(0, 0, w, 10);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, h - 10, w, 10);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHARMA TRANSPORT CO.', w / 2, 58);
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 17px monospace';
        ctx.fillText('FLEET OPERATIONS · LOGISTICS · ALL INDIA CARRIER', w / 2, 94);
      }),
    );
    const officeSignFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.14, 6.32), darkSteelMat);
    officeSignFrame.position.set(3.84, 3.88, 0);
    officeGroup.add(officeSignFrame);
    const officeSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.04, 6.18),
      new THREE.MeshStandardMaterial({ map: officeSignTex, roughness: 0.42 }),
    );
    officeSign.position.set(3.88, 3.88, 0);
    officeGroup.add(officeSign);
    this.group.add(officeGroup);

    this.staticColliders.push({
      tag: 'yard-office',
      position: [-28.5, y + 1.8, 27.5],
      halfExtents: [3.7, 1.9, 4.4],
    });

    // ==================== 3. INDUSTRIAL WAREHOUSE & SHARMA GARAGE (CENTER) ====================
    const hallGroup = new THREE.Group();
    hallGroup.name = 'SharmaIndustrialWarehouse';
    hallGroup.position.set(-28.0, surfaceY, 8.5);
    addGroundAO(hallGroup, 0, 0, 14.2, 25.5);

    const hallW = 10.4;
    const hallL = 22.0;
    const wallH = 5.4;
    const roofPeakOffset = 1.24;

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH, hallL), corrugatedWallMat);
    backWall.position.set(-hallW * 0.5, wallH * 0.5, 0);
    backWall.castShadow = castShadows;
    backWall.receiveShadow = true;
    hallGroup.add(backWall);

    // Closed triangular gable walls
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-hallW * 0.5, 0);
    gableShape.lineTo(hallW * 0.5, 0);
    gableShape.lineTo(0, roofPeakOffset);
    gableShape.closePath();
    const gableGeo = new THREE.ShapeGeometry(gableShape);

    for (const sz of [-hallL * 0.5, hallL * 0.5]) {
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(hallW, wallH, 0.32), corrugatedWallMat);
      endWall.position.set(0, wallH * 0.5, sz);
      endWall.castShadow = castShadows;
      endWall.receiveShadow = true;
      hallGroup.add(endWall);

      const gableTri = new THREE.Mesh(gableGeo, gableWallMat);
      gableTri.position.set(0, wallH, sz);
      gableTri.castShadow = castShadows;
      hallGroup.add(gableTri);
    }

    const frontUpperSpandrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 1.35, hallL),
      corrugatedWallMat,
    );
    frontUpperSpandrel.position.set(hallW * 0.5, wallH - 0.68, 0);
    frontUpperSpandrel.castShadow = castShadows;
    hallGroup.add(frontUpperSpandrel);

    const clerestory = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.52, hallL - 1.2),
      clerestoryGlassMat,
    );
    clerestory.position.set(hallW * 0.5, wallH - 1.36, 0);
    hallGroup.add(clerestory);

    const garageFrontWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, wallH - 1.35, 8.0),
      corrugatedWallMat,
    );
    garageFrontWall.position.set(hallW * 0.5, (wallH - 1.35) * 0.5, 7.0);
    garageFrontWall.castShadow = castShadows;
    garageFrontWall.receiveShadow = true;
    hallGroup.add(garageFrontWall);

    // Extruded dark-steel structural I-beam columns
    const colGeo = new THREE.BoxGeometry(0.38, wallH, 0.34);
    for (const cz of [-10.9, -8.8, 2.8, 4.9, 9.6, 10.9]) {
      const col = new THREE.Mesh(colGeo, darkSteelMat);
      col.position.set(hallW * 0.5 + 0.06, wallH * 0.5, cz);
      col.castShadow = castShadows;
      hallGroup.add(col);
    }

    // Pitched corrugated gable roof + ridge cap
    const roofHalfSpan = hallW * 0.58;
    const roofPitchRad = 0.22;
    const roofSlopeGeo = new THREE.BoxGeometry(roofHalfSpan, 0.2, hallL + 1.3);
    const roofLeft = new THREE.Mesh(roofSlopeGeo, roofDarkSteelMat);
    roofLeft.position.set(-roofHalfSpan * 0.47, wallH + 0.62, 0);
    roofLeft.rotation.z = roofPitchRad;
    roofLeft.castShadow = castShadows;
    roofLeft.receiveShadow = true;
    hallGroup.add(roofLeft);

    const roofRight = new THREE.Mesh(roofSlopeGeo, roofDarkSteelMat);
    roofRight.position.set(roofHalfSpan * 0.47, wallH + 0.62, 0);
    roofRight.rotation.z = -roofPitchRad;
    roofRight.castShadow = castShadows;
    roofRight.receiveShadow = true;
    hallGroup.add(roofRight);

    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, hallL + 1.4), darkSteelMat);
    ridgeCap.position.set(0, wallH + 1.26, 0);
    hallGroup.add(ridgeCap);

    // Sleek dark-steel eaves gutter & corner downspouts (keeps garage facade 100% unobstructed)
    const frontGutter = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, hallL + 1.2), darkSteelMat);
    frontGutter.position.set(hallW * 0.5 + 0.52, wallH - 0.02, 0);
    hallGroup.add(frontGutter);
    const downspoutGeo = new THREE.CylinderGeometry(0.065, 0.065, wallH, 8);
    for (const dz of [-10.8, 10.8]) {
      const pipe = new THREE.Mesh(downspoutGeo, darkSteelMat);
      pipe.position.set(hallW * 0.5 + 0.36, wallH * 0.5, dz);
      hallGroup.add(pipe);
    }

    // Interior floor & dark ceiling inside open loading bay
    const bayInteriorFloor = new THREE.Mesh(
      new THREE.BoxGeometry(hallW - 0.4, 0.06, 13.0),
      concreteMat,
    );
    bayInteriorFloor.position.set(0, 0.03, -3.5);
    bayInteriorFloor.receiveShadow = true;
    hallGroup.add(bayInteriorFloor);
    const bayInteriorCeil = new THREE.Mesh(
      new THREE.BoxGeometry(hallW - 0.4, 0.12, 13.0),
      interiorDarkMat,
    );
    bayInteriorCeil.position.set(0, wallH - 0.1, -3.5);
    hallGroup.add(bayInteriorCeil);

    // REAL 3D CC0 GLB Hanging Industrial Pendant Lamps inside loading bay + warm PointLight
    this.placeGlbInstances(
      resourceManager,
      '/models/warehouses/hanging_industrial_lamp.glb',
      hallGroup,
      [
        { x: 0.9, y: wallH - 1.35, z: -6.0, targetHeight: 1.25 },
        { x: 0.9, y: wallH - 1.35, z: -2.5, targetHeight: 1.25 },
        { x: 0.9, y: wallH - 1.35, z: 0.8, targetHeight: 1.25 },
      ],
      false,
    );
    this.interiorLight = new THREE.PointLight(0xffd9a0, 16, 26, 2);
    this.interiorLight.position.set(0.8, wallH - 1.2, -3.0);
    this.interiorLight.castShadow = false;
    hallGroup.add(this.interiorLight);

    // REAL 3D CC0 GLB Steel Warehouse Racks & Shelving inside the open loading bay
    this.placeGlbInstances(
      resourceManager,
      '/models/warehouses/steel_frame_shelves_01.glb',
      hallGroup,
      [
        { x: -3.2, y: 0.06, z: -6.8, rotY: Math.PI * 0.5, targetHeight: 2.85 },
        { x: -3.2, y: 0.06, z: -3.6, rotY: Math.PI * 0.5, targetHeight: 2.85 },
      ],
      castShadows,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/warehouses/worn_metal_rack.glb',
      hallGroup,
      [{ x: -3.1, y: 0.06, z: -0.4, rotY: Math.PI * 0.5, targetHeight: 2.65 }],
      castShadows,
    );

    // REAL 3D CC0 GLB Cardboard Cargo Cartons, Wooden Crates & Hand Truck in loading bay
    this.placeGlbInstances(
      resourceManager,
      '/models/props/wooden_crate_01.glb',
      hallGroup,
      [
        { x: -0.5, y: 0.06, z: -6.4, rotY: 0.14, targetHeight: 1.05 },
        { x: -0.5, y: 1.11, z: -6.4, rotY: -0.1, targetHeight: 0.92 },
        { x: -0.7, y: 0.06, z: -4.8, rotY: 0.42, targetHeight: 1.05 },
        { x: 1.2, y: 0.06, z: -7.1, rotY: -0.25, targetHeight: 0.95 },
      ],
      false,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/props/cardboard_box_01.glb',
      hallGroup,
      [
        { x: -0.3, y: 0.06, z: -2.1, rotY: 0.2, targetHeight: 0.82 },
        { x: 0.65, y: 0.06, z: -2.4, rotY: -0.35, targetHeight: 0.72 },
        { x: -0.2, y: 0.88, z: -2.1, rotY: 0.55, targetHeight: 0.68 },
        { x: 1.4, y: 0.06, z: -0.6, rotY: 0.15, targetHeight: 0.78 },
      ],
      false,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/warehouses/hand_truck.glb',
      hallGroup,
      [{ x: 2.6, y: 0.06, z: 1.4, rotY: -0.85, targetHeight: 1.35 }],
      false,
    );

    // Yellow steel safety bollards guarding the open loading bay jambs (GPU InstancedMesh)
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 10);
    const bollardZs = [-8.8, 2.7];
    const bollardInst = new THREE.InstancedMesh(bollardGeo, yellowSafetyMat, bollardZs.length);
    bollardInst.castShadow = castShadows;
    bollardInst.receiveShadow = true;
    const dummyBollard = new THREE.Object3D();
    bollardZs.forEach((bz, idx) => {
      dummyBollard.position.set(hallW * 0.5 + 0.45, 0.53, bz);
      dummyBollard.updateMatrix();
      bollardInst.setMatrixAt(idx, dummyBollard.matrix);
    });
    bollardInst.instanceMatrix.needsUpdate = true;
    hallGroup.add(bollardInst);

    // REAL 3D CC0 GLB Rolling Shutter Door for SHARMA GARAGE (proud of garage wall face)
    this.placeGlbInstances(
      resourceManager,
      '/models/garages/rollershutter_door.glb',
      hallGroup,
      [
        {
          x: hallW * 0.5 + 0.34,
          y: 0.0,
          z: 7.2,
          rotY: Math.PI * 0.5,
          targetSize: [4.45, 3.72, 0.36],
        },
      ],
      castShadows,
    );

    const garageSignTex = trackTex(
      makeCanvasTexture(512, 96, (ctx, w, h) => {
        ctx.fillStyle = '#12263f';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 5;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 38px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHARMA GARAGE', w / 2, 62);
      }),
    );
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.82, 5.0),
      new THREE.MeshStandardMaterial({ map: garageSignTex, roughness: 0.42 }),
    );
    garageSign.position.set(hallW * 0.5 + 0.26, 4.42, 7.2);
    hallGroup.add(garageSign);

    // REAL 3D CC0 GLB Red Fire Extinguisher + Electrical Utility Box beside Garage Shutter
    this.placeGlbInstances(
      resourceManager,
      '/models/garages/korean_fire_extinguisher_01.glb',
      hallGroup,
      [{ x: hallW * 0.5 + 0.34, y: 0.0, z: 4.3, rotY: Math.PI * 0.5, targetHeight: 0.72 }],
      false,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/utility_box_01.glb',
      hallGroup,
      [{ x: hallW * 0.5 + 0.22, y: 1.55, z: 3.55, rotY: Math.PI * 0.5, targetHeight: 0.74 }],
      false,
    );

    this.group.add(hallGroup);

    this.staticColliders.push({
      tag: 'yard-warehouse-hall',
      position: [-28.0, y + 2.6, 8.5],
      halfExtents: [5.3, 2.7, 11.1],
    });

    // REAL 3D CC0 GLB Industrial Oil Barrels & Sculpted Rubber Spare Tyres outside Sharma Garage
    this.placeGlbInstances(
      resourceManager,
      '/models/props/barrel_01.glb',
      this.group,
      [
        { x: -22.2, y: surfaceY, z: 18.8, rotY: 0.4, targetHeight: 0.94 },
        { x: -22.2, y: surfaceY, z: 20.3, rotY: 1.9, targetHeight: 0.94 },
      ],
      castShadows,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/props/barrel_02.glb',
      this.group,
      [
        { x: -22.2, y: surfaceY, z: 19.55, rotY: 2.5, targetHeight: 0.92 },
        { x: -21.45, y: surfaceY, z: 19.2, rotY: 0.9, targetHeight: 0.92 },
      ],
      castShadows,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/props/old_tyre.glb',
      this.group,
      [
        { x: -22.1, y: surfaceY, z: 17.3, rotX: Math.PI * 0.5, rotY: 0.3, targetHeight: 0.95 },
        { x: -22.1, y: surfaceY + 0.28, z: 17.3, rotX: Math.PI * 0.5, rotY: 1.4, targetHeight: 0.95 },
        { x: -22.1, y: surfaceY + 0.56, z: 17.3, rotX: Math.PI * 0.5, rotY: 2.7, targetHeight: 0.95 },
        { x: -22.2, y: surfaceY, z: 16.3, rotY: 0.65, targetHeight: 0.92 },
      ],
      castShadows,
    );

    // ==================== 4. ICONIC ORANGE ENTRANCE GATEWAY & GUARD CABIN ====================
    const gateGroup = new THREE.Group();
    gateGroup.name = 'SharmaOrangeGateway';
    gateGroup.position.set(-7.0, surfaceY, -7.5);

    const pierGeo = new THREE.BoxGeometry(1.15, 6.2, 1.15);
    for (const gx of [-4.8, 4.8]) {
      addGroundAO(gateGroup, gx, 0, 2.8, 2.8);
      const pier = new THREE.Mesh(pierGeo, gatewayOrangeMat);
      pier.position.set(gx, 3.1, 0);
      pier.castShadow = castShadows;
      pier.receiveShadow = true;
      gateGroup.add(pier);
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 1.32), darkSteelMat);
      basePlate.position.set(gx, 0.5, 0);
      gateGroup.add(basePlate);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 1.44), concreteCapMat);
      plinth.position.set(gx, 0.22, 0);
      plinth.receiveShadow = true;
      gateGroup.add(plinth);
    }

    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.65, 1.1), gatewayOrangeMat);
    topBeam.position.set(0, 6.4, 0);
    topBeam.castShadow = castShadows;
    gateGroup.add(topBeam);

    const archSignTex = trackTex(
      makeCanvasTexture(1024, 192, (ctx, w, h) => {
        ctx.fillStyle = '#121e31';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#e65c19';
        ctx.fillRect(0, 0, w, 14);
        ctx.fillRect(0, h - 14, w, 14);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 62px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHARMA TRANSPORT YARD', w / 2, 92);
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 28px monospace';
        ctx.fillText('NH-44 EAST  |  DRIVER CAFE  |  FUEL  |  WASH BAY', w / 2, 148);
      }),
    );
    const archSignMat = new THREE.MeshStandardMaterial({ map: archSignTex, roughness: 0.38 });
    for (const fz of [-0.58, 0.58]) {
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.38, 0.08), archSignMat);
      fascia.position.set(0, 6.4, fz);
      if (fz < 0) fascia.rotation.y = Math.PI;
      gateGroup.add(fascia);
    }

    // REAL 3D CC0 GLB Outdoor Security Floodlights atop the orange gateway
    this.placeGlbInstances(
      resourceManager,
      '/models/props/security_light.glb',
      gateGroup,
      [
        { x: -2.8, y: 7.22, z: 0.42, rotY: 0, targetHeight: 0.62 },
        { x: 2.8, y: 7.22, z: 0.42, rotY: 0, targetHeight: 0.62 },
      ],
      false,
    );

    // REAL 3D CC0 GLB CCTV Security Cameras on Gateway Pier & Guard Cabin
    this.placeGlbInstances(
      resourceManager,
      '/models/props/security_camera_01.glb',
      gateGroup,
      [
        { x: -4.2, y: 4.8, z: 0.55, rotY: 0.45, targetHeight: 0.38 },
        { x: 4.2, y: 4.8, z: 0.55, rotY: -0.45, targetHeight: 0.38 },
      ],
      false,
    );

    // Security Guard Cabin nestled beside the left orange gate pier
    const cabinX = -7.0;
    addGroundAO(gateGroup, cabinX, 0.2, 4.2, 4.2);
    const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.75, 2.6), plasterCreamMat);
    cabinBody.position.set(cabinX, 1.38, 0.2);
    cabinBody.castShadow = castShadows;
    cabinBody.receiveShadow = true;
    gateGroup.add(cabinBody);
    const cabinDado = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.72, 2.68), orangeDadoMat);
    cabinDado.position.set(cabinX, 0.36, 0.2);
    gateGroup.add(cabinDado);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.22, 3.25), concreteCapMat);
    cabinRoof.position.set(cabinX, 2.86, 0.2);
    cabinRoof.castShadow = castShadows;
    gateGroup.add(cabinRoof);

    // REAL 3D CC0 GLB Windows on Guard Cabin
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/rollershutter_window_01.glb',
      gateGroup,
      [
        { x: cabinX, y: 1.18, z: 1.54, rotY: 0, targetSize: [1.62, 1.0, 0.22] },
        { x: cabinX + 1.34, y: 1.18, z: 0.2, rotY: Math.PI * 0.5, targetSize: [1.48, 1.0, 0.22] },
      ],
      castShadows,
    );

    this.group.add(gateGroup);

    // Authentic Green Indian NH Highway Direction Board outside the orange gateway
    const dirSignTex = trackTex(
      makeCanvasTexture(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#046c4e';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('↑ RAMPUR TOWN      5 KM', 34, 80);
        ctx.fillText('↑ TEHRI ROAD      33 KM', 34, 146);
        ctx.fillStyle = '#fde047';
        ctx.fillText('↑ ALPINE ROUTE    73 KM', 34, 212);
      }),
    );
    const signPostGeo = new THREE.CylinderGeometry(0.07, 0.07, 3.9, 8);
    for (const sx of [-6.9, -4.7]) {
      const post = new THREE.Mesh(signPostGeo, darkSteelMat);
      post.position.set(sx, surfaceY + 1.95, -14.2);
      post.castShadow = castShadows;
      this.group.add(post);
    }
    const dirBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.65, 0.12),
      new THREE.MeshStandardMaterial({ map: dirSignTex, roughness: 0.4 }),
    );
    dirBoard.position.set(-5.8, surfaceY + 3.25, -14.2);
    dirBoard.castShadow = castShadows;
    this.group.add(dirBoard);

    // ==================== 5. PRECAST COMPOUND WALL, CURBS & BOTANICAL LANDSCAPING ====================
    addGroundAO(this.group, -19.2, 35.2, 30.0, 2.2, surfaceY + 0.014);
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.7, 0.34), concreteMat);
    southWall.position.set(-19.2, surfaceY + 0.85, 35.2);
    southWall.castShadow = castShadows;
    southWall.receiveShadow = true;
    this.group.add(southWall);
    const southCap = new THREE.Mesh(new THREE.BoxGeometry(28.7, 0.14, 0.48), concreteCapMat);
    southCap.position.set(-19.2, surfaceY + 1.75, 35.2);
    this.group.add(southCap);
    this.staticColliders.push({
      tag: 'yard-south-wall',
      position: [-19.2, y + 0.85, 35.2],
      halfExtents: [14.3, 0.9, 0.35],
    });

    addGroundAO(this.group, -6.0, 20.5, 2.2, 30.5, surfaceY + 0.014);
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.6, 29.0), concreteMat);
    eastWall.position.set(-6.0, surfaceY + 0.8, 20.5);
    eastWall.castShadow = castShadows;
    eastWall.receiveShadow = true;
    this.group.add(eastWall);
    const eastCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 29.2), concreteCapMat);
    eastCap.position.set(-6.0, surfaceY + 1.66, 20.5);
    this.group.add(eastCap);

    const wallPillarGeo = new THREE.BoxGeometry(0.56, 1.85, 0.56);
    const pillarCapGeo = new THREE.BoxGeometry(0.68, 0.12, 0.68);
    const pillarZs: number[] = [];
    for (let pz = 6.5; pz <= 35.0; pz += 5.7) {
      pillarZs.push(pz);
    }
    const pillarInst = new THREE.InstancedMesh(wallPillarGeo, concreteCapMat, pillarZs.length);
    pillarInst.castShadow = castShadows;
    pillarInst.receiveShadow = true;
    const capInst = new THREE.InstancedMesh(pillarCapGeo, concreteCapMat, pillarZs.length);
    const dummyPillar = new THREE.Object3D();
    pillarZs.forEach((pz, idx) => {
      dummyPillar.position.set(-6.0, surfaceY + 0.92, pz);
      dummyPillar.updateMatrix();
      pillarInst.setMatrixAt(idx, dummyPillar.matrix);
      dummyPillar.position.set(-6.0, surfaceY + 1.9, pz);
      dummyPillar.updateMatrix();
      capInst.setMatrixAt(idx, dummyPillar.matrix);
    });
    pillarInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    this.group.add(pillarInst, capInst);
    this.staticColliders.push({
      tag: 'yard-east-wall',
      position: [-6.0, y + 0.8, 20.5],
      halfExtents: [0.35, 0.9, 14.5],
    });

    const highwayCurb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 30.0), curbMat);
    highwayCurb.position.set(-5.05, surfaceY + 0.12, 20.5);
    highwayCurb.receiveShadow = true;
    this.group.add(highwayCurb);

    // REAL 3D CC0 GLB Architectural Planter Boxes flanking the orange gateway & office entrance
    this.placeGlbInstances(
      resourceManager,
      '/models/buildings/planter_box_01.glb',
      this.group,
      [
        { x: -2.0, y: surfaceY, z: -6.2, rotY: 0, targetSize: [1.35, 0.56, 1.35] },
        { x: -11.8, y: surfaceY, z: -6.2, rotY: Math.PI * 0.5, targetSize: [1.35, 0.56, 1.35] },
        { x: -24.5, y: surfaceY, z: 22.8, rotY: 0.4, targetSize: [0.85, 0.48, 0.85] },
      ],
      castShadows,
    );

    // REAL 3D CC0 GLB Botanical Shrubs (mix of Poly Haven shrub_02.glb + alpine_bush_01.glb)
    const hedgeGroup = new THREE.Group();
    hedgeGroup.name = 'SharmaYardHedgeShrubs';
    this.group.add(hedgeGroup);

    const shrub02Placements: GlbPlacement[] = [];
    const alpineBushPlacements: GlbPlacement[] = [];
    let shrubIdx = 0;
    for (let sz = 7.6; sz <= 33.8; sz += 2.75) {
      const target = shrubIdx % 2 === 0 ? shrub02Placements : alpineBushPlacements;
      target.push({
        x: -5.42,
        y: surfaceY,
        z: sz,
        targetHeight: 0.86 + (shrubIdx % 3) * 0.14,
        rotY: shrubIdx * 1.37,
      });
      shrubIdx++;
    }
    // Dense showcase shrubs inside the three 3D planter boxes
    shrub02Placements.push(
      { x: -2.0, y: surfaceY + 0.52, z: -6.2, targetHeight: 1.25, rotY: 0.5 },
      { x: -11.8, y: surfaceY + 0.52, z: -6.2, targetHeight: 1.25, rotY: 2.1 },
      { x: -24.5, y: surfaceY + 0.48, z: 22.8, targetHeight: 1.15, rotY: 1.1 },
    );

    this.placeGlbInstances(
      resourceManager,
      '/models/vegetation/shrub_02.glb',
      hedgeGroup,
      shrub02Placements,
      false,
    );
    this.placeGlbInstances(
      resourceManager,
      '/models/environment/alpine_bush_01.glb',
      hedgeGroup,
      alpineBushPlacements,
      false,
    );

    // ==================== 6. NEARBY ROADSIDE DHABA ACROSS HIGHWAY ====================
    const dhabaGroup = new THREE.Group();
    dhabaGroup.name = 'RoadsidePunjabiDhaba';
    dhabaGroup.position.set(13.5, surfaceY, -8.5);
    addGroundAO(dhabaGroup, 0, 0, 10.0, 9.2);

    const dhabaBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 6.2), plasterCreamMat);
    dhabaBody.position.y = 1.6;
    dhabaBody.castShadow = castShadows;
    dhabaBody.receiveShadow = true;
    dhabaGroup.add(dhabaBody);
    const dhabaDado = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.8, 6.3), orangeDadoMat);
    dhabaDado.position.y = 0.4;
    dhabaGroup.add(dhabaDado);
    const dhabaAwning = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 6.5), corrugatedWallMat);
    dhabaAwning.position.set(-4.2, 2.75, 0);
    dhabaAwning.rotation.z = 0.16;
    dhabaAwning.castShadow = castShadows;
    dhabaGroup.add(dhabaAwning);
    const dhabaLamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.36), warmLampMat);
    dhabaLamp.position.set(-3.6, 2.42, 0);
    dhabaGroup.add(dhabaLamp);

    const dhabaSignTex = trackTex(
      makeCanvasTexture(512, 96, (ctx, w, h) => {
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('PUNJABI HIGHWAY DHABA · CHAI', w / 2, 60);
      }),
    );
    const dhabaSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.85, 5.4),
      new THREE.MeshStandardMaterial({ map: dhabaSignTex, roughness: 0.48 }),
    );
    dhabaSign.position.set(-3.55, 3.45, 0);
    dhabaGroup.add(dhabaSign);
    this.group.add(dhabaGroup);

    this.staticColliders.push({
      tag: 'yard-roadside-dhaba',
      position: [13.5, y + 1.6, -8.5],
      halfExtents: [3.6, 1.7, 3.2],
    });

    scene.add(this.group);
  }

  public getTruckSpawnPose(rideClearanceY: number): YardAnchorPose {
    return {
      position: [this.truckSpawnXZ[0], this.groundY + rideClearanceY, this.truckSpawnXZ[1]],
      yawRad: this.truckSpawnYawRad,
    };
  }

  public getColliderSpecs(): readonly StaticBoxDescriptor[] {
    return this.staticColliders;
  }

  public update(cameraPos: THREE.Vector3, nightFactor01 = 0): void {
    const nightClamped = Math.max(0, Math.min(1, nightFactor01));
    const emissive = 0.32 + nightClamped * 2.1;
    for (let i = 0; i < this.nightEmissiveMats.length; i++) {
      this.nightEmissiveMats[i]!.emissiveIntensity = emissive;
    }
    if (this.interiorLight) {
      this.interiorLight.intensity = 16 + nightClamped * 16;
    }

    if (cameraPos.distanceToSquared(this.lastCamPos) < 400) return;
    this.lastCamPos.copy(cameraPos);
    const distSq = cameraPos.distanceToSquared(this.yardCenter);
    this.group.visible = distSq <= 540 * 540;
  }

  public dispose(): void {
    this.disposed = true;
    this.group.removeFromParent();
    disposeObject3D(this.group);
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    this.nightEmissiveMats.length = 0;
    this.staticColliders.length = 0;
    this.interiorLight = null;
  }
}
