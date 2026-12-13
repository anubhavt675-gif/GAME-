import * as THREE from 'three';
import type { QualityPreset } from '@/types/graphics';

export interface CockpitPBRMaterials {
  dashUpper: THREE.MeshStandardMaterial;
  dashLower: THREE.MeshStandardMaterial;
  dashTrimDark: THREE.MeshStandardMaterial;
  accentRedStitch: THREE.MeshStandardMaterial;
  steeringLeather: THREE.MeshStandardMaterial;
  steeringGripPerf: THREE.MeshStandardMaterial;
  brushedAluminum: THREE.MeshStandardMaterial;
  satinChrome: THREE.MeshStandardMaterial;
  matteRubber: THREE.MeshStandardMaterial;
  seatFabric: THREE.MeshStandardMaterial;
  seatBolster: THREE.MeshStandardMaterial;
  headlinerFabric: THREE.MeshStandardMaterial;
  pillarPlastic: THREE.MeshStandardMaterial;
  doorPanel: THREE.MeshStandardMaterial;
  doorRedAccent: THREE.MeshStandardMaterial;
  floorCarpet: THREE.MeshStandardMaterial;
  floorMatRubber: THREE.MeshStandardMaterial;
  cabExteriorRed: THREE.MeshStandardMaterial;
  glossBlackBezel: THREE.MeshStandardMaterial;
  buttonMatte: THREE.MeshStandardMaterial;
  hazardRed: THREE.MeshStandardMaterial;
  brassMetal: THREE.MeshStandardMaterial;
  idolBronze: THREE.MeshStandardMaterial;
  flagFabric: THREE.MeshStandardMaterial;
  diceBlack: THREE.MeshStandardMaterial;
  domeLightLens: THREE.MeshStandardMaterial;
  gaugeGlass: THREE.MeshStandardMaterial;
  windshieldGlass: THREE.MeshStandardMaterial;
  mirrorHousing: THREE.MeshStandardMaterial;
  mirrorGlass: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function configureRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a fine automotive micro-grain normal & roughness texture pair for soft-touch dash plastics.
 */
function buildGrainMaps(
  size: number,
  scale: number,
  strength: number,
  baseRoughness: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  created: THREE.Texture[],
): { normalMap: THREE.CanvasTexture | null; roughnessMap: THREE.CanvasTexture | null } {
  const normPair = createCanvas(size);
  const roughPair = createCanvas(size);
  if (!normPair || !roughPair) return { normalMap: null, roughnessMap: null };

  const [nCanvas, nCtx] = normPair;
  const [rCanvas, rCtx] = roughPair;
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nData = nImg.data;
  const rData = rImg.data;

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / scale);
      const gy = Math.floor(y / scale);
      const h1 = hash2D(gx, gy);
      const h2 = hash2D(gx * 2 + 17, gy * 2 + 31);
      height[y * size + x] = h1 * 0.65 + h2 * 0.35;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp]! - height[y * size + xm]!) * strength;
      const dy = (height[yp * size + x]! - height[ym * size + x]!) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      nData[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;

      const rVal = Math.min(
        255,
        Math.max(0, Math.round((baseRoughness + (height[y * size + x]! - 0.5) * 0.16) * 255)),
      );
      rData[idx] = rVal;
      rData[idx + 1] = rVal;
      rData[idx + 2] = rVal;
      rData[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = configureRepeatTexture(nCanvas, repeatX, repeatY, false, anisotropy);
  const roughnessMap = configureRepeatTexture(rCanvas, repeatX, repeatY, false, anisotropy);
  created.push(normalMap, roughnessMap);
  return { normalMap, roughnessMap };
}

/**
 * Generates directional brushed aluminum normal + roughness textures for steering wheel spokes and bezels.
 */
function buildBrushedMetalMaps(
  size: number,
  anisotropy: number,
  created: THREE.Texture[],
): { normalMap: THREE.CanvasTexture | null; roughnessMap: THREE.CanvasTexture | null } {
  const nPair = createCanvas(size);
  const rPair = createCanvas(size);
  if (!nPair || !rPair) return { normalMap: null, roughnessMap: null };

  const [nCanvas, nCtx] = nPair;
  const [rCanvas, rCtx] = rPair;
  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(78,78,78)';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const streak = hash2D(0.37, y * 1.13);
    const nShade = Math.round(120 + streak * 16);
    const rShade = Math.round(62 + streak * 44);
    nCtx.fillStyle = `rgb(128,${nShade},255)`;
    nCtx.fillRect(0, y, size, 1);
    rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const normalMap = configureRepeatTexture(nCanvas, 2, 2, false, anisotropy);
  const roughnessMap = configureRepeatTexture(rCanvas, 2, 2, false, anisotropy);
  created.push(normalMap, roughnessMap);
  return { normalMap, roughnessMap };
}

/**
 * Generates woven automotive seat fabric albedo + normal textures.
 */
function buildFabricMaps(
  size: number,
  anisotropy: number,
  created: THREE.Texture[],
): { map: THREE.CanvasTexture | null; normalMap: THREE.CanvasTexture | null } {
  const cPair = createCanvas(size);
  const nPair = createCanvas(size);
  if (!cPair || !nPair) return { map: null, normalMap: null };

  const [cCanvas, cCtx] = cPair;
  const [nCanvas, nCtx] = nPair;
  cCtx.fillStyle = '#252930';
  cCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, size, size);

  const step = Math.max(4, Math.round(size / 64));
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x / step + y / step) | 0) % 2 === 0;
      cCtx.fillStyle = diag ? '#2d323b' : '#20242b';
      cCtx.fillRect(x, y, step - 1, step - 1);
      nCtx.fillStyle = diag ? 'rgb(142,136,248)' : 'rgb(114,120,248)';
      nCtx.fillRect(x, y, step - 1, step - 1);
    }
  }

  const map = configureRepeatTexture(cCanvas, 6, 6, true, anisotropy);
  const normalMap = configureRepeatTexture(nCanvas, 6, 6, false, anisotropy);
  created.push(map, normalMap);
  return { map, normalMap };
}

/**
 * Generates anti-slip rubber tread normal map for floor mats and pedals.
 */
function buildRubberTreadNormal(
  size: number,
  anisotropy: number,
  created: THREE.Texture[],
): THREE.CanvasTexture | null {
  const pair = createCanvas(size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, size, size);

  const rib = Math.max(8, Math.round(size / 24));
  for (let y = 0; y < size; y += rib) {
    ctx.fillStyle = 'rgb(128,176,240)';
    ctx.fillRect(0, y, size, Math.max(2, rib / 4));
    ctx.fillStyle = 'rgb(128,84,240)';
    ctx.fillRect(0, y + Math.floor(rib / 2), size, Math.max(2, rib / 4));
  }

  const tex = configureRepeatTexture(canvas, 4, 4, false, anisotropy);
  created.push(tex);
  return tex;
}

/**
 * Generates the Indian Tricolour flag texture with crisp Ashoka Chakra for the dashboard desk flag.
 */
function buildIndianFlagTexture(anisotropy: number, created: THREE.Texture[]): THREE.CanvasTexture | null {
  const pair = createCanvas(256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  canvas.width = 384;
  canvas.height = 256;

  // Saffron
  ctx.fillStyle = '#ea6c1e';
  ctx.fillRect(0, 0, 384, 85);
  // White
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 85, 384, 86);
  // India Green
  ctx.fillStyle = '#14833b';
  ctx.fillRect(0, 171, 384, 85);

  // Subtle fabric weave shading
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let y = 0; y < 256; y += 4) {
    ctx.fillRect(0, y, 384, 1);
  }

  // Ashoka Chakra
  const cx = 192;
  const cy = 128;
  const r = 34;
  ctx.strokeStyle = '#1b357a';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#1b357a';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 1.6;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 5, cy + Math.sin(a) * 5);
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  created.push(tex);
  return tex;
}

/**
 * Builds the complete shared PBR material palette for the RHD Indian truck cockpit.
 * Reuses materials across meshes to keep draw calls and shader permutations low.
 */
export function createCockpitMaterials(
  preset: QualityPreset,
  maxAnisotropy = 4,
): CockpitPBRMaterials {
  const createdTextures: THREE.Texture[] = [];
  const createdMaterials: THREE.Material[] = [];

  const texSize = preset === 'LOW' ? 256 : preset === 'MEDIUM' ? 512 : 1024;
  const useNormals = true;
  const aniso = Math.min(maxAnisotropy, preset === 'LOW' ? 2 : 8);

  const dashGrain = useNormals
    ? buildGrainMaps(texSize, 2, 1.35, 0.78, 6, 4, aniso, createdTextures)
    : { normalMap: null, roughnessMap: null };

  const leatherGrain = useNormals
    ? buildGrainMaps(texSize, 1.5, 1.7, 0.62, 5, 5, aniso, createdTextures)
    : { normalMap: null, roughnessMap: null };

  const metalMaps = useNormals
    ? buildBrushedMetalMaps(texSize, aniso, createdTextures)
    : { normalMap: null, roughnessMap: null };

  const fabricMaps = buildFabricMaps(texSize, aniso, createdTextures);
  const rubberNormal = useNormals ? buildRubberTreadNormal(texSize, aniso, createdTextures) : null;
  const flagTex = buildIndianFlagTexture(aniso, createdTextures);

  const track = <T extends THREE.Material>(m: T): T => {
    createdMaterials.push(m);
    return m;
  };

  // Rich automotive PBR palette with calibrated mid-charcoal albedos so details stay crisp & visible
  const dashUpper = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DashUpper',
      color: 0x2f343d,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.72,
      normalMap: dashGrain.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: dashGrain.roughnessMap,
    }),
  );

  const dashLower = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DashLower',
      color: 0x262a32,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.65,
      normalMap: dashGrain.normalMap,
      normalScale: new THREE.Vector2(0.36, 0.36),
    }),
  );

  const dashTrimDark = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DashTrimDark',
      color: 0x383e48,
      roughness: 0.52,
      metalness: 0.22,
      envMapIntensity: 0.85,
      normalMap: metalMaps.normalMap,
      normalScale: new THREE.Vector2(0.2, 0.2),
    }),
  );

  const accentRedStitch = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_RedAccent',
      color: 0xb81f28,
      roughness: 0.56,
      metalness: 0.06,
      envMapIntensity: 0.65,
    }),
  );

  const steeringLeather = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_SteeringLeather',
      color: 0x252930,
      roughness: 0.62,
      metalness: 0.05,
      envMapIntensity: 0.75,
      normalMap: leatherGrain.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: leatherGrain.roughnessMap,
    }),
  );

  const steeringGripPerf = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_SteeringGripPerf',
      color: 0x1e2228,
      roughness: 0.7,
      metalness: 0.04,
      envMapIntensity: 0.65,
      normalMap: leatherGrain.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
    }),
  );

  const brushedAluminum = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_BrushedAluminum',
      color: 0xc2c8d0,
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 1.1,
      normalMap: metalMaps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: metalMaps.roughnessMap,
    }),
  );

  const satinChrome = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_SatinChrome',
      color: 0xd4dae2,
      roughness: 0.24,
      metalness: 0.86,
      envMapIntensity: 1.2,
    }),
  );

  const matteRubber = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_MatteRubber',
      color: 0x1b1d21,
      roughness: 0.9,
      metalness: 0.02,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
    }),
  );

  const seatFabric = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_SeatFabric',
      color: 0x30353e,
      roughness: 0.92,
      metalness: 0.01,
      map: fabricMaps.map,
      normalMap: fabricMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
    }),
  );

  const seatBolster = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_SeatBolster',
      color: 0x23262c,
      roughness: 0.66,
      metalness: 0.04,
      normalMap: leatherGrain.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
    }),
  );

  const headlinerFabric = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_Headliner',
      color: 0x52565e,
      roughness: 0.94,
      metalness: 0.0,
      normalMap: fabricMaps.normalMap,
      normalScale: new THREE.Vector2(0.2, 0.2),
    }),
  );

  const pillarPlastic = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_PillarPlastic',
      color: 0x2b2f36,
      roughness: 0.78,
      metalness: 0.04,
      normalMap: dashGrain.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
    }),
  );

  const doorPanel = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DoorPanel',
      color: 0x22262c,
      roughness: 0.74,
      metalness: 0.05,
      normalMap: dashGrain.normalMap,
      normalScale: new THREE.Vector2(0.34, 0.34),
    }),
  );

  const doorRedAccent = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DoorRedAccent',
      color: 0xa51d24,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );

  const floorCarpet = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_FloorCarpet',
      color: 0x1c1f24,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );

  const floorMatRubber = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_FloorMatRubber',
      color: 0x181a1e,
      roughness: 0.88,
      metalness: 0.03,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
    }),
  );

  // Subtle exterior cab paint visible along A-pillar inner door jamb (matching Indian truck warmth)
  const cabExteriorRed = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_CabDoorJamb',
      color: 0x9e241b,
      roughness: 0.38,
      metalness: 0.34,
    }),
  );

  const glossBlackBezel = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_GlossBezel',
      color: 0x16191e,
      roughness: 0.24,
      metalness: 0.18,
    }),
  );

  const buttonMatte = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_ButtonMatte',
      color: 0x20242b,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  const hazardRed = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_HazardRed',
      color: 0xd92626,
      emissive: 0x550808,
      emissiveIntensity: 0.45,
      roughness: 0.38,
      metalness: 0.08,
    }),
  );

  const brassMetal = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_Brass',
      color: 0xe6b842,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.15,
    }),
  );

  const idolBronze = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_IdolBronze',
      color: 0xdea432,
      roughness: 0.3,
      metalness: 0.82,
      envMapIntensity: 1.15,
    }),
  );

  const flagFabric = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_IndianFlag',
      color: 0xffffff,
      map: flagTex,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const diceBlack = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_Dice',
      color: 0x1e2024,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );

  const domeLightLens = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_DomeLight',
      color: 0xfff1d6,
      emissive: 0xffc778,
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.0,
    }),
  );

  const gaugeGlass = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_GaugeGlass',
      color: 0xdce8f2,
      transparent: true,
      opacity: 0.1,
      roughness: 0.06,
      metalness: 0.08,
      depthWrite: false,
    }),
  );

  const windshieldGlass = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_WindshieldGlass',
      color: 0xd8eaf6,
      transparent: true,
      opacity: 0.13,
      roughness: 0.05,
      metalness: 0.08,
      depthWrite: false,
    }),
  );

  const mirrorHousing = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_MirrorHousing',
      color: 0x1e2126,
      roughness: 0.64,
      metalness: 0.1,
    }),
  );

  const mirrorGlass = track(
    new THREE.MeshStandardMaterial({
      name: 'Mat_Cockpit_MirrorGlass',
      color: 0xdde5ec,
      roughness: 0.08,
      metalness: 0.92,
    }),
  );

  return {
    dashUpper,
    dashLower,
    dashTrimDark,
    accentRedStitch,
    steeringLeather,
    steeringGripPerf,
    brushedAluminum,
    satinChrome,
    matteRubber,
    seatFabric,
    seatBolster,
    headlinerFabric,
    pillarPlastic,
    doorPanel,
    doorRedAccent,
    floorCarpet,
    floorMatRubber,
    cabExteriorRed,
    glossBlackBezel,
    buttonMatte,
    hazardRed,
    brassMetal,
    idolBronze,
    flagFabric,
    diceBlack,
    domeLightLens,
    gaugeGlass,
    windshieldGlass,
    mirrorHousing,
    mirrorGlass,
    dispose: () => {
      for (const m of createdMaterials) m.dispose();
      for (const t of createdTextures) t.dispose();
    },
  };
}
