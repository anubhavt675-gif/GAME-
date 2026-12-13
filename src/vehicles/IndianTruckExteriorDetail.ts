import * as THREE from 'three';

export interface IndianTruckExteriorBundle {
  group: THREE.Group;
  roofCrown: THREE.Group;
  dispose: () => void;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Adds authentic Indian commercial highway truck exterior detailing inspired by
 * Tata / Ashok Leyland / BharatBenz trucks:
 * - Commercial yellow Indian number plates (front & rear) with IND strip
 * - Traditional "HORN OK PLEASE" & "USE DIPPER AT NIGHT" rear tailgate artwork with weathering
 * - Decorative "ALL INDIA PERMIT" cab roof crown headboard + twin saffron corner flags
 * - Reflective rear red-white safety chevron bar & heavy rubber mudflaps
 */
export function buildIndianTruckExteriorDetails(): IndianTruckExteriorBundle {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
    if (t) textures.push(t);
    return t;
  };

  const group = new THREE.Group();
  group.name = 'IndianTruckExteriorArtwork';

  // 1. Commercial Yellow Indian Number Plate (HP 01 T 1618)
  const plateTex = trackTex(
    makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f2b705';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      // IND blue strip
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(10, 10, 56, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('IND', 38, 92);

      // Registration lettering
      ctx.fillStyle = '#111317';
      ctx.font = 'bold 64px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HP 01 T 1618', w * 0.56, 86);
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_IndianNumberPlate',
      color: 0xffffff,
      map: plateTex,
      roughness: 0.48,
      metalness: 0.12,
    }),
  );

  const plateGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.14, 0.015));
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.name = 'FrontNumberPlate';
  frontPlate.position.set(0, 0.96, -4.08);
  frontPlate.rotation.y = Math.PI;
  group.add(frontPlate);

  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.name = 'RearNumberPlate';
  rearPlate.position.set(0, 0.94, 4.24);
  group.add(rearPlate);

  // 2. Traditional Indian Rear Tailgate Artwork ("HORN OK PLEASE" / "USE DIPPER AT NIGHT")
  const tailgateTex = trackTex(
    makeCanvasTexture(1024, 512, (ctx, w, h) => {
      // Rich saffron-red-ochre folk background
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#991b1b');
      grad.addColorStop(0.5, '#b45309');
      grad.addColorStop(1, '#7c2d12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Decorative double border with marigold diamonds
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, w - 32, h - 32);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 4;
      ctx.strokeRect(30, 30, w - 60, h - 60);

      // Top ribbon: ALL INDIA PERMIT
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★  ALL INDIA PERMIT  ★', w * 0.5, 92);

      // Centerpiece: HORN [OK] PLEASE
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 92px sans-serif';
      ctx.fillText('HORN', 235, 245);
      ctx.fillText('PLEASE', 790, 245);

      // Central lotus-framed OK medallion
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(w * 0.5, 215, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 84px sans-serif';
      ctx.fillText('OK', w * 0.5, 244);

      // Bottom safety banner: USE DIPPER AT NIGHT
      ctx.fillStyle = '#111827';
      ctx.fillRect(68, 326, w - 136, 72);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.strokeRect(68, 326, w - 136, 72);

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 44px sans-serif';
      ctx.fillText('USE DIPPER AT NIGHT  ·  KEEP DISTANCE', w * 0.5, 376);

      // Subtle highway dust weathering along bottom edge
      const dust = ctx.createLinearGradient(0, h - 90, 0, h);
      dust.addColorStop(0, 'rgba(138, 118, 92, 0)');
      dust.addColorStop(1, 'rgba(122, 104, 80, 0.42)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, h - 90, w, 90);
    }),
  );

  const tailgateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_IndianTailgateArt',
      color: 0xffffff,
      map: tailgateTex,
      roughness: 0.68,
      metalness: 0.08,
    }),
  );

  const tailgateBoard = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.26, 1.12)), tailgateMat);
  tailgateBoard.name = 'RearHornOkPleasePanel';
  tailgateBoard.position.set(0, 1.98, 4.585);
  group.add(tailgateBoard);

  // Reflective red-white safety chevron strip under tailgate
  const chevronTex = trackTex(
    makeCanvasTexture(512, 64, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#dc2626';
      for (let x = -64; x < w + 64; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 32, h);
        ctx.lineTo(x + 56, 0);
        ctx.lineTo(x + 24, 0);
        ctx.closePath();
        ctx.fill();
      }
    }),
  );
  const chevronMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_ReflectiveChevron',
      color: 0xffffff,
      map: chevronTex,
      emissive: 0x331111,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.15,
    }),
  );
  const rearChevron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.36, 0.1, 0.02)), chevronMat);
  rearChevron.position.set(0, 1.24, 4.58);
  group.add(rearChevron);

  // Rear heavy-duty rubber mudflaps
  const mudflapMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_RubberMudflap',
      color: 0x1b1d20,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const mudflapGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.42, 0.025));
  for (const sx of [-0.94, 0.94]) {
    const flap = new THREE.Mesh(mudflapGeo, mudflapMat);
    flap.position.set(sx, 0.42, 3.65);
    group.add(flap);
  }

  // 3. Decorative Cab Roof Crown ("NATIONAL PERMIT") & Twin Saffron Flags
  const roofCrown = new THREE.Group();
  roofCrown.name = 'IndianCabRoofCrown';
  group.add(roofCrown);

  const crownTex = trackTex(
    makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NATIONAL  ·  PERMIT', w * 0.5, 78);
    }),
  );

  const crownMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_CabRoofCrown',
      color: 0xffffff,
      map: crownTex,
      roughness: 0.5,
      metalness: 0.2,
    }),
  );

  const crownBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.92, 0.34, 0.06)), crownMat);
  crownBoard.position.set(0, 3.24, -2.86);
  crownBoard.rotation.y = Math.PI;
  roofCrown.add(crownBoard);

  // Twin saffron/yellow corner flags atop cab roof (matching Tata highway truck reference!)
  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.85 }),
  );
  const flagMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8));
  const triShape = new THREE.Shape();
  triShape.moveTo(0, 0);
  triShape.lineTo(0.28, 0.09);
  triShape.lineTo(0, 0.18);
  triShape.closePath();
  const triGeo = trackGeo(new THREE.ShapeGeometry(triShape));

  for (const sx of [-1.06, 1.06]) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(sx, 3.3, -2.92);
    roofCrown.add(pole);

    const flag = new THREE.Mesh(triGeo, flagMat);
    flag.position.set(sx, 3.32, -2.92);
    flag.rotation.y = Math.PI * 0.5;
    roofCrown.add(flag);
  }

  return {
    group,
    roofCrown,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
