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
  transparent = false,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (!transparent) {
    ctx.clearRect(0, 0, width, height);
  }
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawIndianFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#ff9933';
  ctx.fillRect(x, y, w, h / 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y + h / 3, w, h / 3);
  ctx.fillStyle = '#138808';
  ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
  ctx.strokeStyle = '#000080';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + w * 0.5, y + h * 0.5, h * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawFolkPeacock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  flipX: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flipX, 1);

  // Emerald fan plumage
  ctx.fillStyle = '#0f766e';
  ctx.beginPath();
  ctx.ellipse(-18, 22, 26, 44, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Golden-blue peacock feather eye spots
  for (const [fx, fy] of [
    [-26, 4],
    [-22, 24],
    [-16, 42],
    [-8, 16],
  ]) {
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(fx!, fy!, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(fx!, fy!, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Royal blue neck & body
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(2, 10, 14, 24, 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Head + crest
  ctx.beginPath();
  ctx.arc(8, -22, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(15, -24);
  ctx.lineTo(25, -21);
  ctx.lineTo(15, -18);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawLotus(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  const petals = [-0.65, -0.35, 0, 0.35, 0.65];
  for (const ang of petals) {
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = Math.abs(ang) < 0.1 ? '#f472b6' : '#ec4899';
    ctx.beginPath();
    ctx.ellipse(0, -18, 11, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, -4, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Reference-matched authentic Indian highway cargo truck exterior detailing:
 * - Commercial yellow Indian number plates (HR 55 AT 7487) with blue IND strip
 * - Rich traditional rear tailgate artwork ("ALL INDIA PERMIT", tricolor flags, "HORN OK PLEASE",
 *   twin painted peacocks, "USE DIPPER AT NIGHT • KEEP DISTANCE", pink lotus & floral border)
 * - Olive-drab canvas tarpaulin rope-tie accent & red-white reflective chevron bumper bar
 * - Tri-color tail lamp clusters, heavy rubber mudflaps with red hanging tassels (paranda)
 * - Decorative "NATIONAL PERMIT" cab roof crown headboard + twin saffron flags
 * - Soft grounded radial contact shadow underneath the chassis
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

  // 1. Commercial Yellow Indian Number Plate (HR 55 AT 7487)
  const plateTex = trackTex(
    makeCanvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#eab308';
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
      ctx.font = 'bold 60px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HR 55 AT 7487', w * 0.56, 86);
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_IndianNumberPlate',
      color: 0xffffff,
      map: plateTex,
      roughness: 0.46,
      metalness: 0.14,
    }),
  );

  const plateGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.145, 0.016));
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.name = 'FrontNumberPlate';
  frontPlate.position.set(0, 0.96, -4.08);
  frontPlate.rotation.y = Math.PI;
  group.add(frontPlate);

  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.name = 'RearNumberPlate';
  rearPlate.position.set(0, 0.94, 4.28);
  group.add(rearPlate);

  // 2. Reference-Matched Traditional Rear Tailgate Artwork (1024x512)
  const tailgateTex = trackTex(
    makeCanvasTexture(1024, 512, (ctx, w, h) => {
      // Warm saffron-gold folk wooden plank background
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#c2410c');
      grad.addColorStop(0.22, '#f59e0b');
      grad.addColorStop(0.75, '#d97706');
      grad.addColorStop(1, '#92400e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle horizontal timber plank seams
      ctx.strokeStyle = 'rgba(84, 38, 12, 0.35)';
      ctx.lineWidth = 3;
      for (const py of [118, 298, 412]) {
        ctx.beginPath();
        ctx.moveTo(20, py);
        ctx.lineTo(w - 20, py);
        ctx.stroke();
      }

      // Outer ornate crimson & gold borders
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6;
      ctx.strokeRect(22, 22, w - 44, h - 44);

      // Top Crimson Ribbon: ★ ALL INDIA PERMIT ★ + Twin Indian Tricolor Flags
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(30, 30, w - 60, 84);
      drawIndianFlag(ctx, 48, 46, 86, 52);
      drawIndianFlag(ctx, w - 134, 46, 86, 52);

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★  ALL INDIA PERMIT  ★', w * 0.5, 88);

      // Twin Painted Folk Peacocks flanking the center message
      drawFolkPeacock(ctx, 92, 212, 1);
      drawFolkPeacock(ctx, w - 92, 212, -1);

      // Centerpiece: Crimson HORN [OK] PLEASE
      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 4;
      ctx.font = 'bold 90px sans-serif';
      ctx.strokeText('HORN', 286, 240);
      ctx.fillText('HORN', 286, 240);
      ctx.strokeText('PLEASE', 748, 240);
      ctx.fillText('PLEASE', 748, 240);

      // Vivid green oval OK medallion with golden trim
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, 210, 68, 76, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 78px sans-serif';
      ctx.fillText('OK', w * 0.5, 238);

      // Black & gold safety strip: USE DIPPER AT NIGHT • KEEP DISTANCE
      ctx.fillStyle = '#111827';
      ctx.fillRect(68, 314, w - 136, 62);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.strokeRect(68, 314, w - 136, 62);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('USE DIPPER AT NIGHT  •  KEEP DISTANCE', w * 0.5, 358);

      // Bottom decorative floral border & central pink lotus blossom
      ctx.fillStyle = '#14532d';
      ctx.fillRect(30, 396, w - 60, 86);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 402, w - 72, 74);

      for (let mx = 80; mx < w - 60; mx += 72) {
        if (Math.abs(mx - w * 0.5) < 75) continue;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(mx, 440, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(mx, 440, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLotus(ctx, w * 0.5, 464);

      // Subtle authentic highway dust weathering along bottom
      const dust = ctx.createLinearGradient(0, h - 80, 0, h);
      dust.addColorStop(0, 'rgba(138, 118, 92, 0)');
      dust.addColorStop(1, 'rgba(116, 98, 76, 0.36)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, h - 80, w, 80);
    }),
  );

  const tailgateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_IndianTailgateArt',
      color: 0xffffff,
      map: tailgateTex,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  const tailgateBoard = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.28, 1.14)), tailgateMat);
  tailgateBoard.name = 'RearHornOkPleasePanel';
  tailgateBoard.position.set(0, 1.98, 4.585);
  group.add(tailgateBoard);

  // 3. Olive-Drab Tarpaulin Rear Rope-Lacing Accent Strip (matches crisscrossed hemp ropes)
  const ropeTex = trackTex(
    makeCanvasTexture(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4a5530';
      ctx.fillRect(0, 0, w, h);
      // Fabric creases
      ctx.strokeStyle = 'rgba(28, 34, 18, 0.45)';
      ctx.lineWidth = 6;
      for (let x = 24; x < w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 12, h);
        ctx.stroke();
      }
      // Crisscrossed tan hemp cargo ropes
      ctx.strokeStyle = '#c8b38a';
      ctx.lineWidth = 5;
      for (let x = -128; x < w + 128; x += 96) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 160, h);
        ctx.moveTo(x + 160, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }),
  );
  const ropeTarpaulinMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_TarpaulinRopes',
      map: ropeTex,
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const rearTarpSkirt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.3, 0.72, 0.04)),
    ropeTarpaulinMat,
  );
  rearTarpSkirt.position.set(0, 2.9, 4.54);
  group.add(rearTarpSkirt);

  // 4. Reflective Red-White Safety Chevron Bar + Tri-Color Tail Lamp Clusters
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
      roughness: 0.32,
      metalness: 0.16,
    }),
  );
  const rearChevron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.38, 0.11, 0.024)), chevronMat);
  rearChevron.position.set(0, 1.24, 4.58);
  group.add(rearChevron);

  // Tri-color tail lamp clusters (amber / red / white) on left & right bumper ends
  const lampHousingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.65, metalness: 0.4 }),
  );
  const amberLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );
  const redLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    }),
  );
  const housingGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.06));
  const lensGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.12, 0.02));
  for (const sx of [-0.94, 0.94]) {
    const housing = new THREE.Mesh(housingGeo, lampHousingMat);
    housing.position.set(sx, 0.98, 4.54);
    group.add(housing);
    const outerLens = new THREE.Mesh(lensGeo, amberLensMat);
    outerLens.position.set(sx + Math.sign(sx) * 0.09, 0.98, 4.575);
    group.add(outerLens);
    const innerLens = new THREE.Mesh(lensGeo, redLensMat);
    innerLens.position.set(sx - Math.sign(sx) * 0.09, 0.98, 4.575);
    group.add(innerLens);
  }

  // 5. Heavy-Duty Rubber Mudflaps + Traditional Hanging Red & Gold Tassels (Paranda)
  const mudflapMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_RubberMudflap',
      color: 0x1b1d20,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const tasselMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.78,
      metalness: 0.05,
    }),
  );
  const tasselGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.5,
      metalness: 0.3,
    }),
  );
  const mudflapGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.42, 0.025));
  const tasselGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.22, 8));
  const beadGeo = trackGeo(new THREE.SphereGeometry(0.035, 8, 8));
  for (const sx of [-0.94, 0.94]) {
    const flap = new THREE.Mesh(mudflapGeo, mudflapMat);
    flap.position.set(sx, 0.42, 3.65);
    group.add(flap);

    const bead = new THREE.Mesh(beadGeo, tasselGoldMat);
    bead.position.set(sx + Math.sign(sx) * 0.16, 0.54, 4.52);
    group.add(bead);
    const tassel = new THREE.Mesh(tasselGeo, tasselMat);
    tassel.position.set(sx + Math.sign(sx) * 0.16, 0.4, 4.52);
    group.add(tassel);
  }

  // 6. Grounded Radial Vehicle Contact Shadow (soft AO directly beneath truck on pavers/asphalt)
  const contactShadowTex = trackTex(
    makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, w * 0.48);
        grad.addColorStop(0, 'rgba(8, 10, 14, 0.62)');
        grad.addColorStop(0.65, 'rgba(8, 10, 14, 0.36)');
        grad.addColorStop(1, 'rgba(8, 10, 14, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      },
      true,
    ),
  );
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      name: 'Mat_VehicleContactShadow',
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const contactShadowMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.25, 9.6)),
    contactShadowMat,
  );
  contactShadowMesh.name = 'VehicleContactShadow';
  contactShadowMesh.rotation.x = -Math.PI * 0.5;
  contactShadowMesh.position.set(0, 0.04, 0.2);
  group.add(contactShadowMesh);

  // 7. Decorative Cab Roof Crown ("NATIONAL PERMIT") & Twin Saffron Flags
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
