import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { StaticBoxDescriptor } from '@rendering/SceneManager';
import { disposeObject3D } from '@utils/disposal';

export interface YardAnchorPose {
  position: [number, number, number];
  yawRad: number;
}

function makeSignTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Permanent starting location for THE LAST HIGHWAY: Sharma Transport Yard.
 * Situated on the flat foothill plateau (y = 76m) directly connected to NH-58 (x = 0, z = 42..-64).
 * Uses shared low-poly geometries, shared materials, and distance culling for smooth Intel iGPU performance.
 */
export class SharmaTransportYard {
  public readonly group = new THREE.Group();
  public readonly groundY = 76.16;

  // Key interactive coordinates in world space
  public readonly truckSpawnXZ: readonly [number, number] = [-15.0, 24.5];
  public readonly truckSpawnYawRad = 0; // faces -Z toward cargo bay & highway exit
  public readonly cargoBayPos = new THREE.Vector3(-15.0, 76.16, 7.0);
  public readonly garageBayPos = new THREE.Vector3(-23.5, 76.16, 17.5);
  public readonly yardExitPos = new THREE.Vector3(-7.0, 76.16, -6.5);

  private readonly staticColliders: StaticBoxDescriptor[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly nightEmissiveMats: THREE.MeshStandardMaterial[] = [];
  private readonly yardCenter = new THREE.Vector3(-16, 76.2, 12);
  private lastCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);

  constructor() {
    this.group.name = 'SharmaTransportYard';
  }

  public init(scene: THREE.Scene, profile: QualityProfile): void {
    const castShadows = profile.shadowsEnabled && profile.preset !== 'LOW';
    const y = this.groundY;

    // Shared materials (low draw-call / memory footprint)
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x8f949b,
      roughness: 0.92,
      metalness: 0.02,
    });
    const yardPadMat = new THREE.MeshStandardMaterial({
      color: 0x676b70,
      roughness: 0.95,
      metalness: 0.02,
    });
    const plasterCreamMat = new THREE.MeshStandardMaterial({
      color: 0xe7dcc6,
      roughness: 0.88,
      metalness: 0.02,
    });
    const terracottaMat = new THREE.MeshStandardMaterial({
      color: 0xa64b2a,
      roughness: 0.82,
      metalness: 0.04,
    });
    const tinRoofMat = new THREE.MeshStandardMaterial({
      color: 0x4b5c6e,
      roughness: 0.62,
      metalness: 0.42,
    });
    const rustSteelMat = new THREE.MeshStandardMaterial({
      color: 0x363d46,
      roughness: 0.68,
      metalness: 0.5,
    });
    const saffronPaintMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.58,
      metalness: 0.08,
    });
    const yellowLineMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.82,
      metalness: 0.02,
    });
    const woodCrateMat = new THREE.MeshStandardMaterial({
      color: 0x8c6239,
      roughness: 0.86,
      metalness: 0.02,
    });
    const darkRubberMat = new THREE.MeshStandardMaterial({
      color: 0x1b1e23,
      roughness: 0.9,
      metalness: 0.05,
    });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    this.nightEmissiveMats.push(warmWindowMat);

    // 1. Flat Compacted Yard Pad & Seamless Highway Apron (x = -33..-5, z = -12..+35)
    const padMesh = new THREE.Mesh(new THREE.BoxGeometry(30, 0.36, 48), yardPadMat);
    padMesh.position.set(-19, y - 0.18, 11.5);
    padMesh.receiveShadow = true;
    this.group.add(padMesh);

    // Connector apron bridging yard exit to NH-58 road shoulder smoothly
    const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 0.34, 18), yardPadMat);
    apronMesh.position.set(-5.0, y - 0.17, -4.5);
    apronMesh.receiveShadow = true;
    this.group.add(apronMesh);

    // Static ground collider for the entire yard pad (ensures truck sits 100% flush with zero terrain bumps)
    this.staticColliders.push({
      tag: 'surface:gravel',
      position: [-19, y - 0.5, 11.5],
      halfExtents: [15.5, 0.5, 24.5],
    });
    this.staticColliders.push({
      tag: 'surface:asphalt',
      position: [-5.5, y - 0.5, -4.5],
      halfExtents: [5.5, 0.5, 9.5],
    });

    // 2. Truck Parking Bay Markings (around [-15, 24.5])
    const bayLineGeo = new THREE.BoxGeometry(0.18, 0.03, 11.0);
    for (const dx of [-2.4, 2.4]) {
      const line = new THREE.Mesh(bayLineGeo, yellowLineMat);
      line.position.set(this.truckSpawnXZ[0] + dx, y + 0.02, this.truckSpawnXZ[1]);
      this.group.add(line);
    }
    const backStop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.32), concreteMat);
    backStop.position.set(this.truckSpawnXZ[0], y + 0.11, this.truckSpawnXZ[1] + 5.8);
    this.group.add(backStop);

    // 3. Sharma Transport Office (x = -28, z = 27)
    const officeGroup = new THREE.Group();
    officeGroup.position.set(-28.5, y, 27.5);
    const officeBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 8.2), plasterCreamMat);
    officeBody.position.y = 1.8;
    officeBody.castShadow = castShadows;
    officeBody.receiveShadow = true;
    officeGroup.add(officeBody);

    const officeTrim = new THREE.Mesh(new THREE.BoxGeometry(7.36, 0.55, 8.36), terracottaMat);
    officeTrim.position.y = 0.28;
    officeGroup.add(officeTrim);

    const officeRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.28, 9.0), concreteMat);
    officeRoof.position.y = 3.74;
    officeRoof.castShadow = castShadows;
    officeGroup.add(officeRoof);

    // Roof water tank (iconic Indian building detail)
    const waterTank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 1.35, 10),
      darkRubberMat,
    );
    waterTank.position.set(-1.8, 4.55, 1.8);
    officeGroup.add(waterTank);

    // Office window & signboard facing the yard (+X)
    const officeWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 2.6), warmWindowMat);
    officeWin.position.set(3.62, 1.95, 0);
    officeGroup.add(officeWin);

    const officeSignTex = makeSignTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 14, w, 14);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SHARMA TRANSPORT CO.', w / 2, 58);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('EST. 1989 · ALL INDIA GOODS CARRIER', w / 2, 96);
    });
    if (officeSignTex) this.textures.push(officeSignTex);
    const officeSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.15, 5.4),
      new THREE.MeshStandardMaterial({ map: officeSignTex, roughness: 0.45 }),
    );
    officeSign.position.set(3.75, 3.4, 0);
    officeGroup.add(officeSign);
    this.group.add(officeGroup);

    this.staticColliders.push({
      tag: 'yard-office',
      position: [-28.5, y + 1.8, 27.5],
      halfExtents: [3.7, 1.9, 4.2],
    });

    // 4. Garage & Repair Station (x = -29, z = 14)
    const garageGroup = new THREE.Group();
    garageGroup.position.set(-29.5, y, 14.5);
    const garageBack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.6, 9.6), concreteMat);
    garageBack.position.set(-3.2, 2.3, 0);
    garageBack.castShadow = castShadows;
    garageGroup.add(garageBack);

    const garageRoof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 10.2), tinRoofMat);
    garageRoof.position.set(0, 4.75, 0);
    garageRoof.rotation.z = -0.06;
    garageRoof.castShadow = castShadows;
    garageGroup.add(garageRoof);

    const postGeo = new THREE.BoxGeometry(0.28, 4.6, 0.28);
    for (const pz of [-4.6, 0, 4.6]) {
      const post = new THREE.Mesh(postGeo, rustSteelMat);
      post.position.set(3.1, 2.3, pz);
      garageGroup.add(post);
    }

    const garageSignTex = makeSignTexture(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SHARMA GARAGE · DIESEL & REPAIR', w / 2, 60);
    });
    if (garageSignTex) this.textures.push(garageSignTex);
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.85, 6.2),
      new THREE.MeshStandardMaterial({ map: garageSignTex, roughness: 0.5 }),
    );
    garageSign.position.set(3.25, 4.3, 0);
    garageGroup.add(garageSign);
    this.group.add(garageGroup);

    this.staticColliders.push({
      tag: 'yard-garage-wall',
      position: [-32.5, y + 2.2, 14.5],
      halfExtents: [0.6, 2.3, 5.0],
    });

    // 5. Cargo Warehouse & Loading Bay (warehouse building at x = -27, z = 2; open loading bay at [-15, 7])
    const whGroup = new THREE.Group();
    whGroup.position.set(-26.8, y, 2.5);
    const whBody = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.8, 10.0), tinRoofMat);
    whBody.position.y = 2.4;
    whBody.castShadow = castShadows;
    whBody.receiveShadow = true;
    whGroup.add(whBody);

    const whRoof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.3, 10.6), terracottaMat);
    whRoof.position.y = 4.95;
    whGroup.add(whRoof);

    const whSignTex = makeSignTexture(512, 112, (ctx, w, h) => {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CARGO WAREHOUSE · BAY 1', w / 2, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('GROCERY · HARDWARE · MOUNTAIN FREIGHT', w / 2, 88);
    });
    if (whSignTex) this.textures.push(whSignTex);
    const whSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.0, 6.4),
      new THREE.MeshStandardMaterial({ map: whSignTex, roughness: 0.5 }),
    );
    whSign.position.set(4.35, 3.9, 0);
    whGroup.add(whSign);

    // Stacked grocery crates along loading dock edge
    const crateGeo = new THREE.BoxGeometry(1.1, 0.95, 1.1);
    const crateOffsets: Array<[number, number, number]> = [
      [5.1, 0.48, -2.5],
      [5.1, 0.48, -1.2],
      [5.1, 1.43, -1.8],
      [5.1, 0.48, 2.4],
      [5.1, 0.48, 3.6],
    ];
    for (const [cx, cy, cz] of crateOffsets) {
      const crate = new THREE.Mesh(crateGeo, woodCrateMat);
      crate.position.set(cx, cy, cz);
      whGroup.add(crate);
    }
    this.group.add(whGroup);

    this.staticColliders.push({
      tag: 'yard-warehouse',
      position: [-26.8, y + 2.4, 2.5],
      halfExtents: [4.4, 2.5, 5.1],
    });

    // 6. Security Gate & Highway Exit Arch (spanning x = -11.5..-2.5 at z = -7.5, clearance 5.6m)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(-7.0, y, -7.5);
    const pillarGeo = new THREE.BoxGeometry(0.75, 5.8, 0.75);
    for (const gx of [-4.6, 4.6]) {
      const pillar = new THREE.Mesh(pillarGeo, terracottaMat);
      pillar.position.set(gx, 2.9, 0);
      pillar.castShadow = castShadows;
      gateGroup.add(pillar);
    }

    const archSignTex = makeSignTexture(1024, 160, (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(0, 0, w, 16);
      ctx.fillRect(0, h - 16, w, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SHARMA TRANSPORT YARD', w / 2, 82);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 26px monospace';
      ctx.fillText('NH-58 HIGHWAY EXIT  ·  DRIVE SAFE  ·  USE HORN', w / 2, 126);
    });
    if (archSignTex) this.textures.push(archSignTex);
    const archBoard = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 1.35, 0.35),
      new THREE.MeshStandardMaterial({ map: archSignTex, roughness: 0.42 }),
    );
    archBoard.position.set(0, 5.85, 0);
    gateGroup.add(archBoard);

    // Security guard cabin beside left gate pillar
    const guardCabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 2.2), plasterCreamMat);
    guardCabin.position.set(-6.4, 1.3, 0.6);
    gateGroup.add(guardCabin);
    const guardWin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.12), warmWindowMat);
    guardWin.position.set(-6.4, 1.6, 1.72);
    gateGroup.add(guardWin);
    this.group.add(gateGroup);

    // Highway direction board just outside the gate
    const dirSignTex = makeSignTexture(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#047857';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('↑ RAMPUR STORE     5 KM', 34, 82);
      ctx.fillText('↑ PINE RIDGE       3.3 KM', 34, 146);
      ctx.fillStyle = '#fde047';
      ctx.fillText('↑ ALPINE SUMMIT    7.3 KM', 34, 210);
    });
    if (dirSignTex) this.textures.push(dirSignTex);
    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.14), rustSteelMat);
    signPost.position.set(-5.8, y + 1.8, -14.5);
    this.group.add(signPost);
    const dirBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.6, 0.12),
      new THREE.MeshStandardMaterial({ map: dirSignTex, roughness: 0.45 }),
    );
    dirBoard.position.set(-5.8, y + 3.2, -14.5);
    this.group.add(dirBoard);

    // 7. Nearby Roadside Dhaba across the highway exit (x = +13.5, z = -8.5)
    const dhabaGroup = new THREE.Group();
    dhabaGroup.position.set(13.5, y, -8.5);
    const dhabaBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 6.0), plasterCreamMat);
    dhabaBody.position.y = 1.6;
    dhabaBody.castShadow = castShadows;
    dhabaGroup.add(dhabaBody);
    const dhabaAwning = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 6.4), saffronPaintMat);
    dhabaAwning.position.set(-4.2, 2.75, 0);
    dhabaAwning.rotation.z = 0.16;
    dhabaGroup.add(dhabaAwning);
    const dhabaLamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), warmWindowMat);
    dhabaLamp.position.set(-3.6, 2.4, 0);
    dhabaGroup.add(dhabaLamp);

    const dhabaSignTex = makeSignTexture(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PUNJABI HIGHWAY DHABA · CHAI', w / 2, 60);
    });
    if (dhabaSignTex) this.textures.push(dhabaSignTex);
    const dhabaSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.85, 5.4),
      new THREE.MeshStandardMaterial({ map: dhabaSignTex, roughness: 0.5 }),
    );
    dhabaSign.position.set(-3.55, 3.45, 0);
    dhabaGroup.add(dhabaSign);
    this.group.add(dhabaGroup);

    this.staticColliders.push({
      tag: 'yard-roadside-dhaba',
      position: [13.5, y + 1.6, -8.5],
      halfExtents: [3.6, 1.7, 3.2],
    });

    // 8. Compound Boundary Wall (South & East yard perimeter, leaving exit clear) & Spare Tyres / Drums
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 0.4), concreteMat);
    southWall.position.set(-19, y + 0.8, 35.2);
    this.group.add(southWall);
    this.staticColliders.push({
      tag: 'yard-south-wall',
      position: [-19, y + 0.8, 35.2],
      halfExtents: [14, 0.9, 0.35],
    });

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.5, 29), concreteMat);
    eastWall.position.set(-6.0, y + 0.75, 20.5);
    this.group.add(eastWall);
    this.staticColliders.push({
      tag: 'yard-east-wall',
      position: [-6.0, y + 0.75, 20.5],
      halfExtents: [0.35, 0.9, 14.5],
    });

    // Spare tyres & fuel drums near garage
    const tyreGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.28, 10);
    for (let i = 0; i < 3; i++) {
      const tyre = new THREE.Mesh(tyreGeo, darkRubberMat);
      tyre.position.set(-24.2, y + 0.14 + i * 0.28, 21.8);
      this.group.add(tyre);
    }
    const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.92, 10);
    for (const dz of [20.4, 21.2]) {
      const drum = new THREE.Mesh(drumGeo, saffronPaintMat);
      drum.position.set(-25.3, y + 0.46, dz);
      this.group.add(drum);
    }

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
    const emissive = 0.28 + Math.max(0, Math.min(1, nightFactor01)) * 1.9;
    for (let i = 0; i < this.nightEmissiveMats.length; i++) {
      this.nightEmissiveMats[i]!.emissiveIntensity = emissive;
    }

    if (cameraPos.distanceToSquared(this.lastCamPos) < 400) return;
    this.lastCamPos.copy(cameraPos);
    const distSq = cameraPos.distanceToSquared(this.yardCenter);
    this.group.visible = distSq <= 480 * 480;
  }

  public dispose(): void {
    this.group.removeFromParent();
    disposeObject3D(this.group);
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    this.nightEmissiveMats.length = 0;
    this.staticColliders.length = 0;
  }
}
