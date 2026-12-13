import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { StaticBoxDescriptor } from '@rendering/SceneManager';
import { disposeObject3D } from '@utils/disposal';

export interface YardAnchorPose {
  position: [number, number, number];
  yawRad: number;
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
 * Features interlocking paver courtyard, corrugated steel gabled industrial warehouse with open
 * illuminated storage racks & pallets, Sharma Garage with ribbed rolling shutter, Sharma Transport Co.
 * office with AC unit & rooftop Sintex water tank, iconic tall orange entrance gateway with twin
 * gooseneck floodlights & guard cabin, panelled concrete boundary wall with yellow-black curbs,
 * manicured hedge shrubs, concrete planter boxes, oil drums, spare tyres, and NH direction board.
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
  private lastCamPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);

  constructor() {
    this.group.name = 'SharmaTransportYard';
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

  public init(scene: THREE.Scene, profile: QualityProfile): void {
    const castShadows = profile.shadowsEnabled && profile.preset !== 'LOW';
    const aniso = Math.max(1, profile.maxAnisotropy);
    const y = this.groundY;

    const trackTex = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
      if (t) this.textures.push(t);
      return t;
    };

    // ==================== PROCEDURAL + LOCAL CC0 PBR TEXTURES ====================
    // 1. Interlocking Grey Concrete Paver Courtyard Texture (albedo + bump)
    const paverAlbedo = trackTex(
      makeCanvasTexture(
        512,
        512,
        (ctx, w, h) => {
          ctx.fillStyle = '#6f757c';
          ctx.fillRect(0, 0, w, h);
          const bw = 32;
          const bh = 16;
          for (let row = 0; row < h / bh; row++) {
            const offset = (row % 2) * (bw * 0.5);
            for (let col = -1; col < w / bw + 1; col++) {
              const x = col * bw + offset;
              const py = row * bh;
              const shade = 116 + (((row * 17 + col * 31) & 15) - 7) * 2;
              ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
              ctx.fillRect(x + 1.5, py + 1.5, bw - 3, bh - 3);
              ctx.strokeStyle = 'rgba(42, 46, 52, 0.55)';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(x + 1, py + 1, bw - 2, bh - 2);
            }
          }
          // Subtle dust/tyre wear mottling
          ctx.fillStyle = 'rgba(130, 120, 102, 0.09)';
          for (let i = 0; i < 40; i++) {
            ctx.beginPath();
            ctx.arc((i * 73) % w, (i * 131) % h, 18 + (i % 16), 0, Math.PI * 2);
            ctx.fill();
          }
        },
        { repeatX: 10, repeatY: 16, anisotropy: aniso },
      ),
    );

    // 2. Corrugated Industrial Steel Siding (Local Poly Haven CC0 WebP with clean fallback)
    const corrAlbedo = this.loadOptionalWebp(
      '/assets/textures/buildings/corrugated_tin_albedo.webp',
      6,
      3,
      true,
      aniso,
    );
    const corrNormal = this.loadOptionalWebp(
      '/assets/textures/buildings/corrugated_tin_normal.webp',
      6,
      3,
      false,
      aniso,
    );
    const woodAlbedo = this.loadOptionalWebp(
      '/assets/textures/buildings/timber_wood_albedo.webp',
      2,
      2,
      true,
      aniso,
    );

    // 3. Ribbed Metal Rolling Shutter Texture (Sharma Garage)
    const shutterTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#7c858f';
          ctx.fillRect(0, 0, w, h);
          for (let row = 0; row < h; row += 12) {
            const g = ctx.createLinearGradient(0, row, 0, row + 12);
            g.addColorStop(0, '#9aa3ad');
            g.addColorStop(0.5, '#727b85');
            g.addColorStop(1, '#4b525c');
            ctx.fillStyle = g;
            ctx.fillRect(0, row, w, 12);
          }
          // Vertical guide rails & lock handle
          ctx.fillStyle = '#334155';
          ctx.fillRect(0, 0, 10, h);
          ctx.fillRect(w - 10, 0, 10, h);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(w * 0.44, h - 42, w * 0.12, 12);
        },
        { anisotropy: aniso },
      ),
    );

    // 4. Recessed Multi-Pane Mullioned Window Texture (Office & Guard Cabin)
    const windowTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          // Dark tinted interior glass with subtle sky reflection
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, '#334c66');
          g.addColorStop(0.5, '#1b2838');
          g.addColorStop(1, '#0f1722');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          // Subtle glass sheen diagonal
          ctx.fillStyle = 'rgba(200, 230, 255, 0.14)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(w * 0.55, 0);
          ctx.lineTo(0, h * 0.6);
          ctx.closePath();
          ctx.fill();
          // Outer charcoal steel frame & 3x2 mullions
          ctx.strokeStyle = '#1f2937';
          ctx.lineWidth = 14;
          ctx.strokeRect(7, 7, w - 14, h - 14);
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(w / 3, 0);
          ctx.lineTo(w / 3, h);
          ctx.moveTo((w * 2) / 3, 0);
          ctx.lineTo((w * 2) / 3, h);
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();
        },
        { anisotropy: aniso },
      ),
    );

    // 5. Yellow & Black Hazard Curb / Apron Texture
    const curbTex = trackTex(
      makeCanvasTexture(
        256,
        64,
        (ctx, w, h) => {
          for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = (x / 64) % 2 === 0 ? '#eab308' : '#181a1f';
            ctx.fillRect(x, 0, 64, h);
          }
        },
        { repeatX: 12, repeatY: 1, anisotropy: aniso },
      ),
    );

    // 6. Cream Stucco Plaster Texture (Office & Guard Cabin)
    const stuccoTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#ece3d0';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 900; i++) {
            const sx = (i * 53) % w;
            const sy = (i * 97) % h;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(180,165,140,0.14)' : 'rgba(255,252,244,0.14)';
            ctx.fillRect(sx, sy, 3, 3);
          }
        },
        { repeatX: 3, repeatY: 2, anisotropy: aniso },
      ),
    );

    // ==================== SHARED PBR MATERIALS ====================
    const yardPadMat = new THREE.MeshStandardMaterial({
      map: paverAlbedo,
      color: 0xd5dae0,
      roughness: 0.88,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xa6adb5,
      roughness: 0.9,
      metalness: 0.02,
    });
    const concreteCapMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8cf,
      roughness: 0.84,
      metalness: 0.03,
    });
    const plasterCreamMat = new THREE.MeshStandardMaterial({
      map: stuccoTex,
      color: 0xf4ecdc,
      roughness: 0.86,
      metalness: 0.02,
    });
    const orangeDadoMat = new THREE.MeshStandardMaterial({
      color: 0xd95b20,
      roughness: 0.72,
      metalness: 0.05,
    });
    const gatewayOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xe65c19,
      roughness: 0.44,
      metalness: 0.24,
    });
    const navyFasciaMat = new THREE.MeshStandardMaterial({
      color: 0x162235,
      roughness: 0.48,
      metalness: 0.28,
    });
    const corrugatedWallMat = new THREE.MeshStandardMaterial({
      map: corrAlbedo,
      normalMap: corrNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0x9aa4b0,
      roughness: 0.56,
      metalness: 0.48,
    });
    const roofDarkSteelMat = new THREE.MeshStandardMaterial({
      map: corrAlbedo,
      normalMap: corrNormal,
      color: 0x4b5563,
      roughness: 0.52,
      metalness: 0.55,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262d36,
      roughness: 0.54,
      metalness: 0.62,
    });
    const interiorDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1c222b,
      roughness: 0.92,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const shutterMat = new THREE.MeshStandardMaterial({
      map: shutterTex,
      color: 0xcbd5e1,
      roughness: 0.46,
      metalness: 0.58,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      map: windowTex,
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.35,
    });
    const clerestoryGlassMat = new THREE.MeshStandardMaterial({
      color: 0x94b8d4,
      roughness: 0.22,
      metalness: 0.18,
      emissive: 0x3b4d61,
      emissiveIntensity: 0.18,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.04,
    });
    const yellowSafetyMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.62,
      metalness: 0.08,
    });
    const woodPalletMat = new THREE.MeshStandardMaterial({
      map: woodAlbedo,
      color: 0xc2935b,
      roughness: 0.86,
      metalness: 0.02,
    });
    const cardboardMat = new THREE.MeshStandardMaterial({
      color: 0xb08452,
      roughness: 0.9,
      metalness: 0.0,
    });
    const darkRubberMat = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      roughness: 0.92,
      metalness: 0.04,
    });
    const blueDrumMat = new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      roughness: 0.48,
      metalness: 0.38,
    });
    const yellowDrumMat = new THREE.MeshStandardMaterial({
      color: 0xd99b08,
      roughness: 0.46,
      metalness: 0.35,
    });
    const terracottaPotMat = new THREE.MeshStandardMaterial({
      color: 0xb4532a,
      roughness: 0.84,
      metalness: 0.02,
    });
    const hedgeFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e28,
      roughness: 0.86,
      metalness: 0.02,
    });
    const warmLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    this.nightEmissiveMats.push(warmLampMat);

    // ==================== 1. INTERLOCKING PAVER COURTYARD & MARKINGS ====================
    const padMesh = new THREE.Mesh(new THREE.BoxGeometry(30, 0.36, 48), yardPadMat);
    padMesh.position.set(-19, y - 0.18, 11.5);
    padMesh.receiveShadow = true;
    this.group.add(padMesh);

    const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.34, 18), yardPadMat);
    apronMesh.position.set(-5.0, y - 0.17, -4.5);
    apronMesh.receiveShadow = true;
    this.group.add(apronMesh);

    // Static ground colliders (100% flush with highway surface)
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
    const bayLineGeo = new THREE.BoxGeometry(0.18, 0.025, 11.2);
    for (const dx of [-2.45, 2.45]) {
      const line = new THREE.Mesh(bayLineGeo, yellowSafetyMat);
      line.position.set(this.truckSpawnXZ[0] + dx, y + 0.015, this.truckSpawnXZ[1]);
      this.group.add(line);
    }
    const backStop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.32), concreteCapMat);
    backStop.position.set(this.truckSpawnXZ[0], y + 0.11, this.truckSpawnXZ[1] + 5.9);
    this.group.add(backStop);

    // Yellow & black safety apron strip along warehouse & garage loading frontage
    const apronStripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 22.0), curbMat);
    apronStripe.position.set(-20.6, y + 0.014, 10.5);
    this.group.add(apronStripe);

    // White directional exit arrow painted on interlocking pavers near orange gateway
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 2.4), arrowMat);
    arrowShaft.position.set(-8.5, y + 0.014, -2.2);
    this.group.add(arrowShaft);
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 3), arrowMat);
    arrowHead.rotation.x = -Math.PI * 0.5;
    arrowHead.position.set(-8.5, y + 0.015, -3.7);
    this.group.add(arrowHead);

    // ==================== 2. SHARMA TRANSPORT CO. OFFICE (LEFT) ====================
    const officeGroup = new THREE.Group();
    officeGroup.name = 'SharmaTransportOffice';
    officeGroup.position.set(-28.5, y, 27.5);

    const officeBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 8.6), plasterCreamMat);
    officeBody.position.y = 1.8;
    officeBody.castShadow = castShadows;
    officeBody.receiveShadow = true;
    officeGroup.add(officeBody);

    // Burnt-orange lower dado band wrapping building base (matches reference)
    const officeDado = new THREE.Mesh(new THREE.BoxGeometry(7.32, 0.95, 8.72), orangeDadoMat);
    officeDado.position.y = 0.48;
    officeGroup.add(officeDado);

    // Flat overhanging concrete roof slab + parapet coping
    const officeRoof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.28, 9.4), concreteCapMat);
    officeRoof.position.y = 3.74;
    officeRoof.castShadow = castShadows;
    officeGroup.add(officeRoof);
    const officeParapet = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.42, 9.0), plasterCreamMat);
    officeParapet.position.y = 4.05;
    officeGroup.add(officeParapet);

    // Two recessed multi-pane mullioned windows facing the courtyard (+X)
    const winGeo = new THREE.BoxGeometry(0.14, 1.25, 1.85);
    for (const wz of [-1.85, 1.85]) {
      const win = new THREE.Mesh(winGeo, windowMat);
      win.position.set(3.62, 2.0, wz);
      officeGroup.add(win);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 2.02), concreteCapMat);
      sill.position.set(3.68, 1.33, wz);
      officeGroup.add(sill);
    }

    // Side recessed entry door (facing -Z toward garage)
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.14), darkSteelMat);
    doorMesh.position.set(1.2, 1.1, -4.32);
    officeGroup.add(doorMesh);

    // Wall-mounted AC Outdoor Condenser Unit (white box + dark fan grille)
    const acBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.62, 0.88),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.15 }),
    );
    acBox.position.set(3.78, 2.35, 3.65);
    officeGroup.add(acBox);
    const acFan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 12), darkRubberMat);
    acFan.rotation.z = Math.PI * 0.5;
    acFan.position.set(3.96, 2.35, 3.55);
    officeGroup.add(acFan);

    // Rooftop Black Sintex Water Tank on concrete plinth
    const tankPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 1.8), concreteMat);
    tankPlinth.position.set(-1.2, 4.42, 1.2);
    officeGroup.add(tankPlinth);
    const waterTank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.78, 1.45, 14),
      darkRubberMat,
    );
    waterTank.position.set(-1.2, 5.28, 1.2);
    waterTank.castShadow = castShadows;
    officeGroup.add(waterTank);
    const tankLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.35, 0.16, 12),
      darkSteelMat,
    );
    tankLid.position.set(-1.2, 6.06, 1.2);
    officeGroup.add(tankLid);

    // Sharma Transport Co. Charcoal & Amber Fascia Signboard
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
    const officeSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.05, 6.2),
      new THREE.MeshStandardMaterial({ map: officeSignTex, roughness: 0.42 }),
    );
    officeSign.position.set(3.85, 3.88, 0);
    officeGroup.add(officeSign);
    this.group.add(officeGroup);

    this.staticColliders.push({
      tag: 'yard-office',
      position: [-28.5, y + 1.8, 27.5],
      halfExtents: [3.7, 1.9, 4.4],
    });

    // ==================== 3. INDUSTRIAL WAREHOUSE & SHARMA GARAGE (CENTER) ====================
    // Combined gabled steel facility spanning z = -2..+20 at x = -27.8 (open loading bay faces +X!)
    const hallGroup = new THREE.Group();
    hallGroup.name = 'SharmaIndustrialWarehouse';
    hallGroup.position.set(-28.0, y, 8.5);

    const hallW = 10.4; // depth along X
    const hallL = 22.0; // length along Z (Garage z=+6..+11, Open Loading Bay z=-8..+5)
    const wallH = 5.4;

    // Back wall (-X), north gable wall (-Z), south gable wall (+Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH, hallL), corrugatedWallMat);
    backWall.position.set(-hallW * 0.5, wallH * 0.5, 0);
    backWall.castShadow = castShadows;
    backWall.receiveShadow = true;
    hallGroup.add(backWall);

    for (const sz of [-hallL * 0.5, hallL * 0.5]) {
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(hallW, wallH, 0.32), corrugatedWallMat);
      endWall.position.set(0, wallH * 0.5, sz);
      endWall.castShadow = castShadows;
      hallGroup.add(endWall);
    }

    // Front (+X) corrugated wall sections leaving a wide open drive-through loading bay (z = -8.5..+2.5)
    const frontUpperSpandrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 1.35, hallL),
      corrugatedWallMat,
    );
    frontUpperSpandrel.position.set(hallW * 0.5, wallH - 0.68, 0);
    hallGroup.add(frontUpperSpandrel);

    // Translucent industrial clerestory skylight band across upper front facade
    const clerestory = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.55, hallL - 1.2),
      clerestoryGlassMat,
    );
    clerestory.position.set(hallW * 0.5, wallH - 1.35, 0);
    hallGroup.add(clerestory);

    // Garage side front wall (z = +3.0..+11.0)
    const garageFrontWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, wallH - 1.35, 8.0),
      corrugatedWallMat,
    );
    garageFrontWall.position.set(hallW * 0.5, (wallH - 1.35) * 0.5, 7.0);
    hallGroup.add(garageFrontWall);

    // Pitched standing-seam corrugated gable roof (2 sloped planes + gable triangular fill + ridge cap)
    const roofHalfSpan = hallW * 0.56;
    const roofPitchRad = 0.22;
    const roofSlopeGeo = new THREE.BoxGeometry(roofHalfSpan, 0.2, hallL + 1.2);
    const roofLeft = new THREE.Mesh(roofSlopeGeo, roofDarkSteelMat);
    roofLeft.position.set(-roofHalfSpan * 0.48, wallH + 0.62, 0);
    roofLeft.rotation.z = roofPitchRad;
    roofLeft.castShadow = castShadows;
    hallGroup.add(roofLeft);

    const roofRight = new THREE.Mesh(roofSlopeGeo, roofDarkSteelMat);
    roofRight.position.set(roofHalfSpan * 0.48, wallH + 0.62, 0);
    roofRight.rotation.z = -roofPitchRad;
    roofRight.castShadow = castShadows;
    hallGroup.add(roofRight);

    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, hallL + 1.3), darkSteelMat);
    ridgeCap.position.set(0, wallH + 1.26, 0);
    hallGroup.add(ridgeCap);

    // Dark interior ceiling & floor inside loading bay so open bay has realistic depth
    const bayInteriorFloor = new THREE.Mesh(new THREE.BoxGeometry(hallW - 0.4, 0.05, 13.0), concreteMat);
    bayInteriorFloor.position.set(0, 0.03, -3.5);
    hallGroup.add(bayInteriorFloor);
    const bayInteriorCeil = new THREE.Mesh(new THREE.BoxGeometry(hallW - 0.4, 0.12, 13.0), interiorDarkMat);
    bayInteriorCeil.position.set(0, wallH - 0.1, -3.5);
    hallGroup.add(bayInteriorCeil);

    // Glowing overhead industrial pendant lights inside open warehouse bay
    for (const lz of [-6.0, -2.5, 0.8]) {
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.22, 10), darkSteelMat);
      fixture.position.set(0.8, wallH - 0.45, lz);
      hallGroup.add(fixture);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), warmLampMat);
      bulb.position.set(0.8, wallH - 0.56, lz);
      hallGroup.add(bulb);
    }

    // Steel Warehouse Storage Racks + Wooden Pallets + Cargo Cartons inside loading bay
    const rackPostGeo = new THREE.BoxGeometry(0.12, 3.8, 0.12);
    const rackShelfGeo = new THREE.BoxGeometry(1.6, 0.1, 3.4);
    const palletGeo = new THREE.BoxGeometry(1.2, 0.16, 1.2);
    const cartonGeo = new THREE.BoxGeometry(0.95, 0.82, 0.95);
    for (const rz of [-6.8, -2.4]) {
      for (const px of [-3.4, -2.0]) {
        for (const pz of [rz - 1.5, rz + 1.5]) {
          const post = new THREE.Mesh(rackPostGeo, blueDrumMat);
          post.position.set(px, 1.9, pz);
          hallGroup.add(post);
        }
      }
      for (const sy of [1.3, 2.65]) {
        const shelf = new THREE.Mesh(rackShelfGeo, orangeDadoMat);
        shelf.position.set(-2.7, sy, rz);
        hallGroup.add(shelf);
        // Pallets & stacked cartons on rack shelves
        for (const cz of [rz - 0.85, rz + 0.85]) {
          const pal = new THREE.Mesh(palletGeo, woodPalletMat);
          pal.position.set(-2.7, sy + 0.12, cz);
          hallGroup.add(pal);
          const box = new THREE.Mesh(cartonGeo, cardboardMat);
          box.position.set(-2.7, sy + 0.6, cz);
          hallGroup.add(box);
        }
      }
      // Floor pallet stack
      const floorPal = new THREE.Mesh(palletGeo, woodPalletMat);
      floorPal.position.set(-0.4, 0.12, rz);
      hallGroup.add(floorPal);
      const floorBox = new THREE.Mesh(cartonGeo, cardboardMat);
      floorBox.position.set(-0.4, 0.62, rz);
      hallGroup.add(floorBox);
    }

    // Yellow & black steel safety bollards guarding the open loading bay jambs
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 8);
    for (const bz of [-8.8, 2.7]) {
      const bollard = new THREE.Mesh(bollardGeo, yellowSafetyMat);
      bollard.position.set(hallW * 0.5 + 0.45, 0.53, bz);
      hallGroup.add(bollard);
    }

    // SHARMA GARAGE Bay (Ribbed Rolling Metal Shutter + Navy Signboard + Fire Extinguisher)
    const shutterMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.65, 4.4), shutterMat);
    shutterMesh.position.set(hallW * 0.5 + 0.16, 1.85, 7.2);
    hallGroup.add(shutterMesh);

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
        ctx.fillText('SHARMA GARAGE  🔧', w / 2, 62);
      }),
    );
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.82, 5.0),
      new THREE.MeshStandardMaterial({ map: garageSignTex, roughness: 0.42 }),
    );
    garageSign.position.set(hallW * 0.5 + 0.22, 4.35, 7.2);
    hallGroup.add(garageSign);

    // Wall-mounted red fire extinguisher box beside garage shutter
    const fireBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.72, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.2 }),
    );
    fireBox.position.set(hallW * 0.5 + 0.22, 1.45, 4.2);
    hallGroup.add(fireBox);

    this.group.add(hallGroup);

    this.staticColliders.push({
      tag: 'yard-warehouse-hall',
      position: [-28.0, y + 2.6, 8.5],
      halfExtents: [5.3, 2.7, 11.1],
    });

    // Workshop Equipment: Yellow & Dark-Blue Steel Oil Drums + Stacked Black Spare Tyres
    const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.92, 12);
    const drumPositions: Array<[number, number, boolean]> = [
      [-22.2, 18.8, true],
      [-22.2, 19.6, false],
      [-22.2, 20.4, true],
      [-21.4, 19.2, false],
    ];
    for (const [dx, dz, isYellow] of drumPositions) {
      const drum = new THREE.Mesh(drumGeo, isYellow ? yellowDrumMat : blueDrumMat);
      drum.position.set(dx, y + 0.46, dz);
      drum.castShadow = castShadows;
      this.group.add(drum);
    }

    const tyreGeo = new THREE.TorusGeometry(0.42, 0.17, 8, 14);
    tyreGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 3; i++) {
      const tyre = new THREE.Mesh(tyreGeo, darkRubberMat);
      tyre.position.set(-22.1, y + 0.17 + i * 0.3, 17.3);
      this.group.add(tyre);
    }

    // ==================== 4. ICONIC ORANGE ENTRANCE GATEWAY & GUARD CABIN ====================
    const gateGroup = new THREE.Group();
    gateGroup.name = 'SharmaOrangeGateway';
    gateGroup.position.set(-7.0, y, -7.5);

    // Tall bold orange steel-clad gateway piers (clearance > 5.7m height, 8.8m wide!)
    const pierGeo = new THREE.BoxGeometry(1.15, 6.2, 1.15);
    for (const gx of [-4.8, 4.8]) {
      const pier = new THREE.Mesh(pierGeo, gatewayOrangeMat);
      pier.position.set(gx, 3.1, 0);
      pier.castShadow = castShadows;
      pier.receiveShadow = true;
      gateGroup.add(pier);
      // Concrete plinth base
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.45, 1.38), concreteCapMat);
      plinth.position.set(gx, 0.22, 0);
      gateGroup.add(plinth);
    }

    // Orange top steel beam + deep navy fascia signboard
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

    // Twin angled gooseneck LED floodlight lamps atop the orange gateway
    for (const fx of [-2.8, 2.8]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.1), darkSteelMat);
      arm.position.set(fx, 7.45, 0.35);
      arm.rotation.x = 0.38;
      gateGroup.add(arm);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.38), navyFasciaMat);
      housing.position.set(fx, 7.75, 0.55);
      housing.rotation.x = 0.25;
      gateGroup.add(housing);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.28), warmLampMat);
      lens.position.set(fx, 7.68, 0.56);
      lens.rotation.x = 0.25;
      gateGroup.add(lens);
    }

    // Security Guard Cabin nestled beside the left orange gate pier
    const cabinX = -7.0;
    const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.75, 2.6), plasterCreamMat);
    cabinBody.position.set(cabinX, 1.38, 0.2);
    cabinBody.castShadow = castShadows;
    gateGroup.add(cabinBody);
    const cabinDado = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.72, 2.68), orangeDadoMat);
    cabinDado.position.set(cabinX, 0.36, 0.2);
    gateGroup.add(cabinDado);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.22, 3.15), concreteCapMat);
    cabinRoof.position.set(cabinX, 2.86, 0.2);
    gateGroup.add(cabinRoof);
    const cabinWinFront = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.95, 0.1), windowMat);
    cabinWinFront.position.set(cabinX, 1.65, 1.52);
    gateGroup.add(cabinWinFront);
    const cabinWinSide = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 1.55), windowMat);
    cabinWinSide.position.set(cabinX + 1.32, 1.65, 0.2);
    gateGroup.add(cabinWinSide);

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
      post.position.set(sx, y + 1.95, -14.2);
      this.group.add(post);
    }
    const dirBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.65, 0.12),
      new THREE.MeshStandardMaterial({ map: dirSignTex, roughness: 0.4 }),
    );
    dirBoard.position.set(-5.8, y + 3.25, -14.2);
    this.group.add(dirBoard);

    // ==================== 5. PANELLED COMPOUND WALL, CURBS & LANDSCAPING ====================
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.7, 0.34), concreteMat);
    southWall.position.set(-19.2, y + 0.85, 35.2);
    this.group.add(southWall);
    const southCap = new THREE.Mesh(new THREE.BoxGeometry(28.7, 0.14, 0.48), concreteCapMat);
    southCap.position.set(-19.2, y + 1.75, 35.2);
    this.group.add(southCap);
    this.staticColliders.push({
      tag: 'yard-south-wall',
      position: [-19.2, y + 0.85, 35.2],
      halfExtents: [14.3, 0.9, 0.35],
    });

    // East boundary wall along NH-58 frontage with pillars, coping cap, yellow-black curbs & hedges
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.6, 29.0), concreteMat);
    eastWall.position.set(-6.0, y + 0.8, 20.5);
    this.group.add(eastWall);
    const eastCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 29.2), concreteCapMat);
    eastCap.position.set(-6.0, y + 1.66, 20.5);
    this.group.add(eastCap);

    // Wall structural pillars every 5.6m along the highway frontage
    const wallPillarGeo = new THREE.BoxGeometry(0.56, 1.85, 0.56);
    for (let pz = 6.5; pz <= 35.0; pz += 5.7) {
      const pil = new THREE.Mesh(wallPillarGeo, concreteCapMat);
      pil.position.set(-6.0, y + 0.92, pz);
      this.group.add(pil);
    }
    this.staticColliders.push({
      tag: 'yard-east-wall',
      position: [-6.0, y + 0.8, 20.5],
      halfExtents: [0.35, 0.9, 14.5],
    });

    // Yellow-and-black painted roadside concrete curbs along highway frontage
    const highwayCurb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 30.0), curbMat);
    highwayCurb.position.set(-5.05, y + 0.12, 20.5);
    this.group.add(highwayCurb);

    // Instanced manicured green hedge shrubs & potted plants along wall and entrance (1 draw call!)
    const shrubGeo = new THREE.IcosahedronGeometry(0.52, 1);
    const shrubCoords: Array<[number, number, number]> = [];
    for (let sz = 7.5; sz <= 34.0; sz += 2.6) {
      shrubCoords.push([-5.45, y + 0.45, sz]);
    }
    // Entrance planter bushes flanking the orange gateway
    shrubCoords.push([-2.0, y + 0.72, -6.2], [-11.8, y + 0.72, -6.2], [-24.5, y + 0.65, 22.8]);

    const shrubInst = new THREE.InstancedMesh(shrubGeo, hedgeFoliageMat, shrubCoords.length);
    shrubInst.name = 'SharmaYardHedgeShrubs';
    const dummy = new THREE.Object3D();
    shrubCoords.forEach(([sx, sy, sz], idx) => {
      dummy.position.set(sx, sy, sz);
      const scale = idx >= shrubCoords.length - 3 ? 1.35 : 0.85 + (idx % 3) * 0.12;
      dummy.scale.set(scale, scale * 0.85, scale);
      dummy.rotation.set(0, idx * 1.1, 0);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(idx, dummy.matrix);
    });
    shrubInst.instanceMatrix.needsUpdate = true;
    this.group.add(shrubInst);

    // Concrete planter boxes flanking the orange gateway
    const planterGeo = new THREE.BoxGeometry(1.3, 0.55, 1.3);
    for (const px of [-2.0, -11.8]) {
      const box = new THREE.Mesh(planterGeo, concreteCapMat);
      box.position.set(px, y + 0.28, -6.2);
      this.group.add(box);
    }
    // Terracotta pot beside office entrance
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.22, 0.48, 10),
      terracottaPotMat,
    );
    pot.position.set(-24.5, y + 0.24, 22.8);
    this.group.add(pot);

    // ==================== 6. NEARBY ROADSIDE DHABA ACROSS HIGHWAY ====================
    const dhabaGroup = new THREE.Group();
    dhabaGroup.name = 'RoadsidePunjabiDhaba';
    dhabaGroup.position.set(13.5, y, -8.5);
    const dhabaBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 6.2), plasterCreamMat);
    dhabaBody.position.y = 1.6;
    dhabaBody.castShadow = castShadows;
    dhabaGroup.add(dhabaBody);
    const dhabaDado = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.8, 6.3), orangeDadoMat);
    dhabaDado.position.y = 0.4;
    dhabaGroup.add(dhabaDado);
    const dhabaAwning = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 6.5), corrugatedWallMat);
    dhabaAwning.position.set(-4.2, 2.75, 0);
    dhabaAwning.rotation.z = 0.16;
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
    const emissive = 0.32 + Math.max(0, Math.min(1, nightFactor01)) * 2.1;
    for (let i = 0; i < this.nightEmissiveMats.length; i++) {
      this.nightEmissiveMats[i]!.emissiveIntensity = emissive;
    }

    if (cameraPos.distanceToSquared(this.lastCamPos) < 400) return;
    this.lastCamPos.copy(cameraPos);
    const distSq = cameraPos.distanceToSquared(this.yardCenter);
    this.group.visible = distSq <= 540 * 540;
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
