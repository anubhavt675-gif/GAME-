import * as THREE from 'three';
import type { QualityProfile } from '@/types/graphics';
import type { ResourceManager } from '@core/ResourceManager';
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
 * Features high-density PBR interlocking pavers with normal maps, baked ground-contact AO,
 * corrugated steel gabled industrial warehouse with closed gable ends, structural steel columns,
 * warm-lit open loading bay with racks & pallets, Sharma Garage with hooded rolling shutter,
 * Sharma Transport Co. office with 3D recessed windows, chhajja sun-shades, AC condenser & ribbed
 * Sintex tank, weathered industrial orange gateway with baseplates & guard cabin, precast concrete
 * boundary wall, and real CC0 3D botanical shrubs.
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

  public init(
    scene: THREE.Scene,
    profile: QualityProfile,
    resourceManager?: ResourceManager,
  ): void {
    this.disposed = false;
    const castShadows = profile.shadowsEnabled && profile.preset !== 'LOW';
    const aniso = Math.max(1, profile.maxAnisotropy);
    const y = this.groundY;

    const trackTex = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
      if (t) this.textures.push(t);
      return t;
    };

    // ==================== PROCEDURAL + LOCAL CC0 PBR TEXTURES ====================
    // 1. High-Density Interlocking Grey Concrete Paver Courtyard (albedo + beveled normal map)
    const paverAlbedo = trackTex(
      makeCanvasTexture(
        512,
        512,
        (ctx, w, h) => {
          ctx.fillStyle = '#5c6168';
          ctx.fillRect(0, 0, w, h);
          const bw = 32;
          const bh = 16;
          for (let row = 0; row < h / bh; row++) {
            const offset = (row % 2) * (bw * 0.5);
            for (let col = -1; col < w / bw + 1; col++) {
              const x = col * bw + offset;
              const py = row * bh;
              const hash = (row * 37 + col * 73 + row * col * 11) & 31;
              const shade = 112 + (hash - 15);
              const warm = (hash & 3) * 2;
              ctx.fillStyle = `rgb(${shade + warm}, ${shade + 2}, ${shade + 4})`;
              ctx.fillRect(x + 1.5, py + 1.5, bw - 3, bh - 3);
              // Subtle top-left highlight & bottom-right bevel shadow
              ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
              ctx.fillRect(x + 1.5, py + 1.5, bw - 3, 2);
              ctx.fillStyle = 'rgba(25, 28, 34, 0.24)';
              ctx.fillRect(x + 1.5, py + bh - 3.5, bw - 3, 2);
              ctx.strokeStyle = 'rgba(32, 36, 42, 0.65)';
              ctx.lineWidth = 1.4;
              ctx.strokeRect(x + 1, py + 1, bw - 2, bh - 2);
            }
          }
          // Subtle dust & tyre-rubber weathering
          for (let i = 0; i < 65; i++) {
            ctx.fillStyle =
              i % 3 === 0 ? 'rgba(138, 124, 100, 0.075)' : 'rgba(42, 46, 52, 0.055)';
            ctx.beginPath();
            ctx.arc((i * 89) % w, (i * 137) % h, 14 + (i % 22), 0, Math.PI * 2);
            ctx.fill();
          }
        },
        { repeatX: 28, repeatY: 44, anisotropy: aniso },
      ),
    );

    const paverNormal = trackTex(
      makeCanvasTexture(
        512,
        512,
        (ctx, w, h) => {
          // Neutral tangent-space normal (128, 128, 255)
          ctx.fillStyle = 'rgb(128, 128, 255)';
          ctx.fillRect(0, 0, w, h);
          const bw = 32;
          const bh = 16;
          for (let row = 0; row < h / bh; row++) {
            const offset = (row % 2) * (bw * 0.5);
            for (let col = -1; col < w / bw + 1; col++) {
              const x = col * bw + offset;
              const py = row * bh;
              // Top bevel tilts +Y, bottom tilts -Y, left tilts -X, right tilts +X
              ctx.fillStyle = 'rgb(128, 178, 240)';
              ctx.fillRect(x + 2, py + 1.5, bw - 4, 2);
              ctx.fillStyle = 'rgb(128, 78, 240)';
              ctx.fillRect(x + 2, py + bh - 3.5, bw - 4, 2);
              ctx.fillStyle = 'rgb(84, 128, 240)';
              ctx.fillRect(x + 1.5, py + 2, 2, bh - 4);
              ctx.fillStyle = 'rgb(172, 128, 240)';
              ctx.fillRect(x + bw - 3.5, py + 2, 2, bh - 4);
            }
          }
        },
        { repeatX: 28, repeatY: 44, isColor: false, anisotropy: aniso },
      ),
    );

    // 2. Ground-Contact Baked AO Skirt Texture (soft dark gradient around building footprints)
    const groundAOTex = trackTex(
      makeCanvasTexture(
        128,
        128,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.5);
          grad.addColorStop(0, 'rgba(10, 12, 16, 0.52)');
          grad.addColorStop(0.7, 'rgba(10, 12, 16, 0.28)');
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

    // 3. Corrugated Industrial Steel Siding (Local Poly Haven CC0 WebP)
    const corrAlbedo = this.loadOptionalWebp(
      '/assets/textures/buildings/corrugated_tin_albedo.webp',
      8,
      3,
      true,
      aniso,
    );
    const corrNormal = this.loadOptionalWebp(
      '/assets/textures/buildings/corrugated_tin_normal.webp',
      8,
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

    // 4. Ribbed Metal Rolling Shutter Texture (albedo + normal)
    const shutterTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#737c86';
          ctx.fillRect(0, 0, w, h);
          for (let row = 0; row < h; row += 10) {
            const g = ctx.createLinearGradient(0, row, 0, row + 10);
            g.addColorStop(0, '#9ba5b0');
            g.addColorStop(0.5, '#6e7782');
            g.addColorStop(1, '#3f4752');
            ctx.fillStyle = g;
            ctx.fillRect(0, row, w, 10);
          }
          // Subtle dust at bottom of shutter
          const dust = ctx.createLinearGradient(0, h * 0.72, 0, h);
          dust.addColorStop(0, 'rgba(92, 82, 68, 0)');
          dust.addColorStop(1, 'rgba(92, 82, 68, 0.32)');
          ctx.fillStyle = dust;
          ctx.fillRect(0, h * 0.72, w, h * 0.28);
          // Guide rails & central pull handle
          ctx.fillStyle = '#26303d';
          ctx.fillRect(0, 0, 12, h);
          ctx.fillRect(w - 12, 0, 12, h);
          ctx.fillStyle = '#18202c';
          ctx.fillRect(w * 0.43, h - 38, w * 0.14, 10);
        },
        { anisotropy: aniso },
      ),
    );
    const shutterNormal = trackTex(
      makeCanvasTexture(
        128,
        256,
        (ctx, w, h) => {
          for (let row = 0; row < h; row += 10) {
            ctx.fillStyle = 'rgb(128, 178, 245)';
            ctx.fillRect(0, row, w, 4);
            ctx.fillStyle = 'rgb(128, 128, 255)';
            ctx.fillRect(0, row + 4, w, 3);
            ctx.fillStyle = 'rgb(128, 76, 245)';
            ctx.fillRect(0, row + 7, w, 3);
          }
        },
        { isColor: false, anisotropy: aniso },
      ),
    );

    // 5. Recessed Multi-Pane Mullioned Window Glass Texture
    const windowTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, w * 0.6, h);
          g.addColorStop(0, '#3a5572');
          g.addColorStop(0.45, '#1d2d40');
          g.addColorStop(1, '#0d1520');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          // Diagonal sky reflection band
          ctx.fillStyle = 'rgba(195, 226, 252, 0.18)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(w * 0.58, 0);
          ctx.lineTo(0, h * 0.62);
          ctx.closePath();
          ctx.fill();
          // Interior venetian blinds hint
          ctx.fillStyle = 'rgba(12, 18, 28, 0.22)';
          for (let by = 18; by < h; by += 14) {
            ctx.fillRect(0, by, w, 3);
          }
          // Inner dark steel frame & 3x2 mullions
          ctx.strokeStyle = '#1b2430';
          ctx.lineWidth = 12;
          ctx.strokeRect(6, 6, w - 12, h - 12);
          ctx.lineWidth = 7;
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

    // 6. Weathered Yellow & Black Hazard Curb Texture
    const curbTex = trackTex(
      makeCanvasTexture(
        256,
        64,
        (ctx, w, h) => {
          for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = (x / 64) % 2 === 0 ? '#dca412' : '#1b1e24';
            ctx.fillRect(x, 0, 64, h);
          }
          // Subtle tyre scuffs & dust
          for (let i = 0; i < 45; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(90, 82, 68, 0.16)' : 'rgba(20, 22, 26, 0.14)';
            ctx.fillRect((i * 47) % w, (i * 19) % h, 10 + (i % 14), 4);
          }
        },
        { repeatX: 12, repeatY: 1, anisotropy: aniso },
      ),
    );

    // 7. Weathered Cream Stucco Plaster (albedo + fine bump/normal)
    const stuccoTex = trackTex(
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#e8dec8';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 1600; i++) {
            const sx = (i * 53 + (i >> 3) * 19) % w;
            const sy = (i * 97 + (i >> 2) * 13) % h;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(162, 146, 120, 0.16)' : 'rgba(255, 250, 238, 0.14)';
            ctx.fillRect(sx, sy, 2 + (i % 3), 2 + (i % 2));
          }
          // Subtle rain-streak weathering near top/bottom
          const streak = ctx.createLinearGradient(0, 0, 0, h);
          streak.addColorStop(0, 'rgba(95, 86, 72, 0.14)');
          streak.addColorStop(0.2, 'rgba(95, 86, 72, 0)');
          streak.addColorStop(0.85, 'rgba(95, 86, 72, 0)');
          streak.addColorStop(1, 'rgba(84, 74, 60, 0.18)');
          ctx.fillStyle = streak;
          ctx.fillRect(0, 0, w, h);
        },
        { repeatX: 3, repeatY: 2, anisotropy: aniso },
      ),
    );

    // 8. Precast Concrete Wall Panel Texture (albedo + normal)
    const precastWallTex = trackTex(
      makeCanvasTexture(
        512,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = '#a4abb2';
          ctx.fillRect(0, 0, w, h);
          // Subtle aggregate grain
          for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(70, 76, 84, 0.12)' : 'rgba(220, 224, 228, 0.1)';
            ctx.fillRect((i * 71) % w, (i * 43) % h, 3, 2);
          }
          // Recessed precast panel border
          ctx.strokeStyle = 'rgba(54, 60, 68, 0.55)';
          ctx.lineWidth = 6;
          ctx.strokeRect(18, 22, w - 36, h - 44);
          // Bottom soil-splash gradient
          const splash = ctx.createLinearGradient(0, h * 0.65, 0, h);
          splash.addColorStop(0, 'rgba(78, 70, 56, 0)');
          splash.addColorStop(1, 'rgba(78, 70, 56, 0.34)');
          ctx.fillStyle = splash;
          ctx.fillRect(0, h * 0.65, w, h * 0.35);
        },
        { repeatX: 6, repeatY: 1, anisotropy: aniso },
      ),
    );

    // 9. Brushed Weathered Industrial Orange Steel (Gateway)
    const orangeSteelTex = trackTex(
      makeCanvasTexture(
        256,
        512,
        (ctx, w, h) => {
          ctx.fillStyle = '#d95314';
          ctx.fillRect(0, 0, w, h);
          // Horizontal cladding panel seams
          for (let sy = 64; sy < h; sy += 64) {
            ctx.fillStyle = 'rgba(65, 22, 6, 0.35)';
            ctx.fillRect(0, sy, w, 3);
            ctx.fillStyle = 'rgba(255, 195, 145, 0.18)';
            ctx.fillRect(0, sy + 3, w, 2);
          }
          // Subtle brushed grain & edge wear
          for (let i = 0; i < 600; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 210, 170, 0.06)' : 'rgba(70, 20, 4, 0.07)';
            ctx.fillRect((i * 37) % w, (i * 83) % h, 18, 2);
          }
        },
        { repeatX: 1, repeatY: 2, anisotropy: aniso },
      ),
    );

    // ==================== SHARED PBR MATERIALS ====================
    const yardPadMat = new THREE.MeshStandardMaterial({
      map: paverAlbedo,
      normalMap: paverNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      color: 0xd8dde3,
      roughness: 0.85,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: precastWallTex,
      color: 0xb5bcc4,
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
      map: stuccoTex,
      color: 0xd2551c,
      roughness: 0.78,
      metalness: 0.04,
    });
    const gatewayOrangeMat = new THREE.MeshStandardMaterial({
      map: orangeSteelTex,
      color: 0xf06522,
      roughness: 0.42,
      metalness: 0.28,
    });
    const navyFasciaMat = new THREE.MeshStandardMaterial({
      color: 0x162235,
      roughness: 0.48,
      metalness: 0.28,
    });
    const corrugatedWallMat = new THREE.MeshStandardMaterial({
      map: corrAlbedo,
      normalMap: corrNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      color: 0x9aa4b0,
      roughness: 0.56,
      metalness: 0.46,
    });
    const gableWallMat = new THREE.MeshStandardMaterial({
      map: corrAlbedo,
      normalMap: corrNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0x929ca8,
      roughness: 0.58,
      metalness: 0.44,
      side: THREE.DoubleSide,
    });
    const roofDarkSteelMat = new THREE.MeshStandardMaterial({
      map: corrAlbedo,
      normalMap: corrNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: 0x454f5d,
      roughness: 0.5,
      metalness: 0.56,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x242b34,
      roughness: 0.5,
      metalness: 0.66,
    });
    const interiorDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1a2028,
      roughness: 0.92,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const shutterMat = new THREE.MeshStandardMaterial({
      map: shutterTex,
      normalMap: shutterNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xcbd5e1,
      roughness: 0.44,
      metalness: 0.58,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      map: windowTex,
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.42,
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
      roughness: 0.9,
      metalness: 0.05,
    });
    const blueDrumMat = new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      roughness: 0.46,
      metalness: 0.42,
    });
    const yellowDrumMat = new THREE.MeshStandardMaterial({
      color: 0xd99b08,
      roughness: 0.44,
      metalness: 0.38,
    });
    const terracottaPotMat = new THREE.MeshStandardMaterial({
      color: 0xb4532a,
      roughness: 0.84,
      metalness: 0.02,
    });
    const warmLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    this.nightEmissiveMats.push(warmLampMat);

    // Helper: 3D recessed window assembly (frame + recessed glass + overhanging chhajja + sill)
    const addArchitecturalWindow = (
      parent: THREE.Object3D,
      pos: [number, number, number],
      width: number,
      height: number,
      facingAxis: '+X' | '+Z',
    ): void => {
      const wg = new THREE.Group();
      wg.position.set(pos[0], pos[1], pos[2]);
      if (facingAxis === '+Z') {
        wg.rotation.y = -Math.PI * 0.5;
      }
      // Outer charcoal steel frame casing
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, height + 0.14, width + 0.14),
        darkSteelMat,
      );
      wg.add(frame);
      // Slightly recessed reflective glass pane
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, width), windowMat);
      glass.position.x = 0.01;
      wg.add(glass);
      // Concrete stone sill below window
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.11, width + 0.28),
        concreteCapMat,
      );
      sill.position.set(0.11, -height * 0.5 - 0.1, 0);
      sill.castShadow = castShadows;
      wg.add(sill);
      // Overhanging Indian concrete chhajja sun-shade above window
      const chhajja = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.11, width + 0.34),
        concreteCapMat,
      );
      chhajja.position.set(0.17, height * 0.5 + 0.12, 0);
      chhajja.castShadow = castShadows;
      wg.add(chhajja);
      parent.add(wg);
    };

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

    // Painted Truck Parking Bay lines + beveled concrete wheel stop
    const bayLineGeo = new THREE.BoxGeometry(0.18, 0.02, 11.2);
    for (const dx of [-2.45, 2.45]) {
      const line = new THREE.Mesh(bayLineGeo, yellowSafetyMat);
      line.position.set(this.truckSpawnXZ[0] + dx, y + 0.012, this.truckSpawnXZ[1]);
      line.receiveShadow = true;
      this.group.add(line);
    }
    const backStop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.32), concreteCapMat);
    backStop.position.set(this.truckSpawnXZ[0], y + 0.11, this.truckSpawnXZ[1] + 5.9);
    backStop.castShadow = castShadows;
    backStop.receiveShadow = true;
    this.group.add(backStop);

    // Yellow & black safety apron strip along warehouse & garage loading frontage
    const apronStripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 22.0), curbMat);
    apronStripe.position.set(-20.6, y + 0.012, 10.5);
    apronStripe.receiveShadow = true;
    this.group.add(apronStripe);

    // White directional exit arrow painted on interlocking pavers near orange gateway
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 2.4), arrowMat);
    arrowShaft.position.set(-8.5, y + 0.012, -2.2);
    arrowShaft.receiveShadow = true;
    this.group.add(arrowShaft);
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 3), arrowMat);
    arrowHead.rotation.x = -Math.PI * 0.5;
    arrowHead.position.set(-8.5, y + 0.014, -3.7);
    arrowHead.receiveShadow = true;
    this.group.add(arrowHead);

    // ==================== 2. SHARMA TRANSPORT CO. OFFICE (LEFT) ====================
    const officeGroup = new THREE.Group();
    officeGroup.name = 'SharmaTransportOffice';
    officeGroup.position.set(-28.5, y, 27.5);
    addGroundAO(officeGroup, 0, 0, 10.6, 12.2);

    const officeBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 8.6), plasterCreamMat);
    officeBody.position.y = 1.8;
    officeBody.castShadow = castShadows;
    officeBody.receiveShadow = true;
    officeGroup.add(officeBody);

    // Concrete base plinth + burnt-orange lower dado band wrapping building base
    const officePlinth = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.22, 8.92), concreteCapMat);
    officePlinth.position.y = 0.11;
    officePlinth.receiveShadow = true;
    officeGroup.add(officePlinth);

    const officeDado = new THREE.Mesh(new THREE.BoxGeometry(7.32, 0.9, 8.72), orangeDadoMat);
    officeDado.position.y = 0.56;
    officeDado.receiveShadow = true;
    officeGroup.add(officeDado);

    // Flat overhanging concrete roof slab + recessed parapet coping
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

    // Two 3D recessed multi-pane windows with chhajja sun-shades & stone sills facing courtyard (+X)
    for (const wz of [-1.85, 1.85]) {
      addArchitecturalWindow(officeGroup, [3.62, 2.04, wz], 1.85, 1.24, '+X');
    }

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

    // Wall-mounted AC Outdoor Condenser Unit (box + fan shroud + mounting brackets + copper conduit)
    const acWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xebeff4,
      roughness: 0.48,
      metalness: 0.16,
    });
    const acBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 0.88), acWhiteMat);
    acBox.position.set(3.8, 2.38, 3.65);
    acBox.castShadow = castShadows;
    officeGroup.add(acBox);
    const acFan = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), darkRubberMat);
    acFan.rotation.z = Math.PI * 0.5;
    acFan.position.set(3.98, 2.38, 3.55);
    officeGroup.add(acFan);
    for (const bz of [3.32, 3.98]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.06), darkSteelMat);
      bracket.position.set(3.78, 2.04, bz);
      officeGroup.add(bracket);
    }
    const acPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), darkRubberMat);
    acPipe.position.set(3.68, 2.72, 4.02);
    officeGroup.add(acPipe);

    // Rooftop Ribbed Black Sintex Water Tank on concrete plinth + outlet PVC pipe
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
    const tankPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8),
      concreteCapMat,
    );
    tankPipe.position.set(-0.38, 4.65, 1.2);
    officeGroup.add(tankPipe);

    // Sharma Transport Co. Charcoal & Amber Steel-Framed Fascia Signboard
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
    hallGroup.position.set(-28.0, y, 8.5);
    addGroundAO(hallGroup, 0, 0, 14.2, 25.5);

    const hallW = 10.4; // depth along X
    const hallL = 22.0; // length along Z (Garage z=+6..+11, Open Loading Bay z=-8..+5)
    const wallH = 5.4;
    const roofPeakOffset = 1.24;

    // Back wall (-X), north end wall (-Z), south end wall (+Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH, hallL), corrugatedWallMat);
    backWall.position.set(-hallW * 0.5, wallH * 0.5, 0);
    backWall.castShadow = castShadows;
    backWall.receiveShadow = true;
    hallGroup.add(backWall);

    // Closed triangular gable geometry for -Z and +Z ends (eliminates open gap under pitched roof)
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

    // 3D louvered gable vent on the front/south peak
    const ventBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.92), darkSteelMat);
    ventBox.position.set(hallW * 0.5 + 0.14, wallH - 0.52, -2.8);
    hallGroup.add(ventBox);

    // Front (+X) corrugated spandrel & translucent clerestory skylight band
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

    // Garage side front wall (z = +3.0..+11.0)
    const garageFrontWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, wallH - 1.35, 8.0),
      corrugatedWallMat,
    );
    garageFrontWall.position.set(hallW * 0.5, (wallH - 1.35) * 0.5, 7.0);
    garageFrontWall.castShadow = castShadows;
    garageFrontWall.receiveShadow = true;
    hallGroup.add(garageFrontWall);

    // Extruded dark-steel structural I-beam columns framing the front facade & loading bay
    const colGeo = new THREE.BoxGeometry(0.38, wallH, 0.34);
    for (const cz of [-10.9, -8.8, 2.8, 4.9, 9.6, 10.9]) {
      const col = new THREE.Mesh(colGeo, darkSteelMat);
      col.position.set(hallW * 0.5 + 0.06, wallH * 0.5, cz);
      col.castShadow = castShadows;
      hallGroup.add(col);
    }

    // Pitched standing-seam corrugated gable roof + ridge cap + eaves gutters & downspouts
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

    // Front eaves gutter & rainwater downspouts
    const frontGutter = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, hallL + 1.2), darkSteelMat);
    frontGutter.position.set(hallW * 0.5 + 0.52, wallH - 0.02, 0);
    hallGroup.add(frontGutter);
    const downspoutGeo = new THREE.CylinderGeometry(0.065, 0.065, wallH, 8);
    for (const dz of [-10.8, 10.8]) {
      const pipe = new THREE.Mesh(downspoutGeo, darkSteelMat);
      pipe.position.set(hallW * 0.5 + 0.36, wallH * 0.5, dz);
      hallGroup.add(pipe);
    }

    // Dark interior floor & ceiling inside open loading bay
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

    // Warm overhead industrial pendant lights + non-shadowing interior PointLight (adds realistic bay glow)
    for (const lz of [-6.0, -2.5, 0.8]) {
      const fixture = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.56, 0.22, 12),
        darkSteelMat,
      );
      fixture.position.set(0.8, wallH - 0.45, lz);
      hallGroup.add(fixture);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), warmLampMat);
      bulb.position.set(0.8, wallH - 0.56, lz);
      hallGroup.add(bulb);
    }
    this.interiorLight = new THREE.PointLight(0xffd9a0, 14, 24, 2);
    this.interiorLight.position.set(0.6, wallH - 1.1, -3.0);
    this.interiorLight.castShadow = false;
    hallGroup.add(this.interiorLight);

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
        for (const cz of [rz - 0.85, rz + 0.85]) {
          const pal = new THREE.Mesh(palletGeo, woodPalletMat);
          pal.position.set(-2.7, sy + 0.12, cz);
          hallGroup.add(pal);
          const box = new THREE.Mesh(cartonGeo, cardboardMat);
          box.position.set(-2.7, sy + 0.6, cz);
          hallGroup.add(box);
        }
      }
      const floorPal = new THREE.Mesh(palletGeo, woodPalletMat);
      floorPal.position.set(-0.4, 0.12, rz);
      hallGroup.add(floorPal);
      const floorBox = new THREE.Mesh(cartonGeo, cardboardMat);
      floorBox.position.set(-0.4, 0.62, rz);
      floorBox.castShadow = castShadows;
      hallGroup.add(floorBox);
    }

    // Yellow steel safety bollards guarding the open loading bay jambs
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 10);
    for (const bz of [-8.8, 2.7]) {
      const bollard = new THREE.Mesh(bollardGeo, yellowSafetyMat);
      bollard.position.set(hallW * 0.5 + 0.45, 0.53, bz);
      bollard.castShadow = castShadows;
      hallGroup.add(bollard);
    }

    // SHARMA GARAGE Bay (Recessed Rolling Shutter + Hood Box + Navy Signboard + Fire Extinguisher)
    const shutterHood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 4.66), darkSteelMat);
    shutterHood.position.set(hallW * 0.5 + 0.22, 3.84, 7.2);
    shutterHood.castShadow = castShadows;
    hallGroup.add(shutterHood);

    const shutterMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.65, 4.4), shutterMat);
    shutterMesh.position.set(hallW * 0.5 + 0.16, 1.85, 7.2);
    shutterMesh.receiveShadow = true;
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
        ctx.fillText('SHARMA GARAGE', w / 2, 62);
      }),
    );
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.82, 5.0),
      new THREE.MeshStandardMaterial({ map: garageSignTex, roughness: 0.42 }),
    );
    garageSign.position.set(hallW * 0.5 + 0.24, 4.42, 7.2);
    hallGroup.add(garageSign);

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
    const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.92, 14);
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
      drum.receiveShadow = true;
      this.group.add(drum);
    }

    const tyreGeo = new THREE.TorusGeometry(0.42, 0.17, 10, 16);
    tyreGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 3; i++) {
      const tyre = new THREE.Mesh(tyreGeo, darkRubberMat);
      tyre.position.set(-22.1, y + 0.17 + i * 0.3, 17.3);
      tyre.castShadow = castShadows;
      this.group.add(tyre);
    }

    // ==================== 4. ICONIC ORANGE ENTRANCE GATEWAY & GUARD CABIN ====================
    const gateGroup = new THREE.Group();
    gateGroup.name = 'SharmaOrangeGateway';
    gateGroup.position.set(-7.0, y, -7.5);

    const pierGeo = new THREE.BoxGeometry(1.15, 6.2, 1.15);
    for (const gx of [-4.8, 4.8]) {
      addGroundAO(gateGroup, gx, 0, 2.8, 2.8);
      const pier = new THREE.Mesh(pierGeo, gatewayOrangeMat);
      pier.position.set(gx, 3.1, 0);
      pier.castShadow = castShadows;
      pier.receiveShadow = true;
      gateGroup.add(pier);
      // Dark steel anchor baseplate + concrete plinth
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
    addArchitecturalWindow(gateGroup, [cabinX, 1.65, 1.52], 1.65, 0.92, '+Z');
    addArchitecturalWindow(gateGroup, [cabinX + 1.32, 1.65, 0.2], 1.48, 0.92, '+X');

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
      post.castShadow = castShadows;
      this.group.add(post);
    }
    const dirBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.65, 0.12),
      new THREE.MeshStandardMaterial({ map: dirSignTex, roughness: 0.4 }),
    );
    dirBoard.position.set(-5.8, y + 3.25, -14.2);
    dirBoard.castShadow = castShadows;
    this.group.add(dirBoard);

    // ==================== 5. PRECAST COMPOUND WALL, CURBS & BOTANICAL LANDSCAPING ====================
    addGroundAO(this.group, -19.2, 35.2, 30.0, 2.2, y + 0.014);
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.7, 0.34), concreteMat);
    southWall.position.set(-19.2, y + 0.85, 35.2);
    southWall.castShadow = castShadows;
    southWall.receiveShadow = true;
    this.group.add(southWall);
    const southCap = new THREE.Mesh(new THREE.BoxGeometry(28.7, 0.14, 0.48), concreteCapMat);
    southCap.position.set(-19.2, y + 1.75, 35.2);
    this.group.add(southCap);
    this.staticColliders.push({
      tag: 'yard-south-wall',
      position: [-19.2, y + 0.85, 35.2],
      halfExtents: [14.3, 0.9, 0.35],
    });

    addGroundAO(this.group, -6.0, 20.5, 2.2, 30.5, y + 0.014);
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.6, 29.0), concreteMat);
    eastWall.position.set(-6.0, y + 0.8, 20.5);
    eastWall.castShadow = castShadows;
    eastWall.receiveShadow = true;
    this.group.add(eastWall);
    const eastCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 29.2), concreteCapMat);
    eastCap.position.set(-6.0, y + 1.66, 20.5);
    this.group.add(eastCap);

    const wallPillarGeo = new THREE.BoxGeometry(0.56, 1.85, 0.56);
    const pillarCapGeo = new THREE.BoxGeometry(0.68, 0.12, 0.68);
    for (let pz = 6.5; pz <= 35.0; pz += 5.7) {
      const pil = new THREE.Mesh(wallPillarGeo, concreteCapMat);
      pil.position.set(-6.0, y + 0.92, pz);
      pil.castShadow = castShadows;
      pil.receiveShadow = true;
      this.group.add(pil);
      const pcap = new THREE.Mesh(pillarCapGeo, concreteCapMat);
      pcap.position.set(-6.0, y + 1.9, pz);
      this.group.add(pcap);
    }
    this.staticColliders.push({
      tag: 'yard-east-wall',
      position: [-6.0, y + 0.8, 20.5],
      halfExtents: [0.35, 0.9, 14.5],
    });

    const highwayCurb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 30.0), curbMat);
    highwayCurb.position.set(-5.05, y + 0.12, 20.5);
    highwayCurb.receiveShadow = true;
    this.group.add(highwayCurb);

    // Concrete planter boxes flanking the orange gateway + terracotta pot beside office
    const planterGeo = new THREE.BoxGeometry(1.3, 0.55, 1.3);
    for (const px of [-2.0, -11.8]) {
      const box = new THREE.Mesh(planterGeo, concreteCapMat);
      box.position.set(px, y + 0.28, -6.2);
      box.castShadow = castShadows;
      box.receiveShadow = true;
      this.group.add(box);
    }
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.22, 0.48, 12),
      terracottaPotMat,
    );
    pot.position.set(-24.5, y + 0.24, 22.8);
    pot.castShadow = castShadows;
    this.group.add(pot);

    // Real CC0 3D Botanical Shrubs (replaces cartoonish primitive green balls!)
    const hedgeGroup = new THREE.Group();
    hedgeGroup.name = 'SharmaYardHedgeShrubs';
    this.group.add(hedgeGroup);

    const shrubPlacements: Array<{ x: number; y: number; z: number; targetHeight: number; rotY: number }> = [];
    let shrubIdx = 0;
    for (let sz = 7.6; sz <= 33.8; sz += 2.75) {
      shrubPlacements.push({
        x: -5.42,
        y,
        z: sz,
        targetHeight: 0.78 + (shrubIdx % 3) * 0.12,
        rotY: shrubIdx * 1.37,
      });
      shrubIdx++;
    }
    // Planter bushes flanking the orange gateway & potted bush by office
    shrubPlacements.push(
      { x: -2.0, y: y + 0.46, z: -6.2, targetHeight: 1.05, rotY: 0.5 },
      { x: -11.8, y: y + 0.46, z: -6.2, targetHeight: 1.05, rotY: 2.1 },
      { x: -24.5, y: y + 0.42, z: 22.8, targetHeight: 0.72, rotY: 1.1 },
    );

    if (resourceManager && typeof document !== 'undefined') {
      void resourceManager
        .loadGLTF('/models/environment/alpine_bush_01.glb')
        .then((gltf) => {
          if (this.disposed) return;
          const template = gltf.scene;
          const box = new THREE.Box3().setFromObject(template);
          const size = new THREE.Vector3();
          box.getSize(size);
          const nativeHeight = Math.max(0.25, size.y);
          const nativeMinY = box.min.y;

          for (const p of shrubPlacements) {
            const clone = template.clone(true);
            const s = p.targetHeight / nativeHeight;
            clone.scale.setScalar(s);
            clone.position.set(p.x, p.y - nativeMinY * s, p.z);
            clone.rotation.y = p.rotY;
            clone.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const m = child as THREE.Mesh;
                m.castShadow = castShadows;
                m.receiveShadow = true;
              }
            });
            hedgeGroup.add(clone);
          }
        })
        .catch(() => {
          // Graceful no-op if GLB fails to fetch
        });
    }

    // ==================== 6. NEARBY ROADSIDE DHABA ACROSS HIGHWAY ====================
    const dhabaGroup = new THREE.Group();
    dhabaGroup.name = 'RoadsidePunjabiDhaba';
    dhabaGroup.position.set(13.5, y, -8.5);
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
      this.interiorLight.intensity = 14 + nightClamped * 16;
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
