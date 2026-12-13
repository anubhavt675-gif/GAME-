import * as THREE from 'three';
import { DEFAULT_ROAD_CONFIG } from '@world/roads/RoadConfig';
import type { RoadSampler } from '@world/roads/RoadSampler';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';

export interface IndianRoadsideBundle {
  structures: Array<{ id: string; root: THREE.Group; center: THREE.Vector3; maxVisDistM: number }>;
  exclusionZones: Array<{ x: number; z: number; radiusM: number }>;
  dispose: () => void;
}

function createCanvasTex(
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
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds authentic Indian highway & roadside 3D props grounded cleanly on the Himalayan route:
 * - NHAI FASTag Toll Plaza spanning the highway (clearance > 5.5m)
 * - Roadside Indian Petrol Pump (Fuel Station canopy + dispenser islands)
 * - Village Bus Stop Shelter & Tea Stall (Chai Tapri)
 * - Iconic Yellow/White NH Milestone Markers & Yellow/Black Speed Breakers
 */
export function buildIndianRoadsideProps(
  terrainSampler: TerrainSampler,
  roadSampler: RoadSampler,
  shadowsEnabled: boolean,
): IndianRoadsideBundle {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const structures: IndianRoadsideBundle['structures'] = [];
  const exclusionZones: IndianRoadsideBundle['exclusionZones'] = [];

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

  // Shared lightweight materials
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb4b8be, roughness: 0.88, metalness: 0.02 }),
  );
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.56, metalness: 0.52 }),
  );
  const roofSheetMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.35 }),
  );
  const yellowPaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.62, metalness: 0.05 }),
  );
  const blackPaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.78, metalness: 0.05 }),
  );
  const redPaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.52, metalness: 0.1 }),
  );
  const bluePaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.52, metalness: 0.1 }),
  );
  const greenArrowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    }),
  );

  // Striped B&W pillar texture (authentic Indian NHAI toll plaza pillars!)
  const bwStripeTex = trackTex(
    createCanvasTex(64, 256, (ctx, w, h) => {
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? '#f1f5f9' : '#111827';
        ctx.fillRect(0, y, w, 32);
      }
    }),
  );
  const bwPillarMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: bwStripeTex, roughness: 0.72 }),
  );

  // Yellow & Black chevron texture for crash islands & speed breakers
  const ywChevronTex = trackTex(
    createCanvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#14171c';
      for (let x = -64; x < w + 64; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 24, h);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + 16, 0);
        ctx.closePath();
        ctx.fill();
      }
    }),
  );
  const ywChevronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: ywChevronTex, roughness: 0.76 }),
  );

  // ============================================================================
  // 1. NHAI INDIAN HIGHWAY TOLL PLAZA (spans highway cleanly with >5.6m clearance)
  // ============================================================================
  const tollDistM = Math.min(220, roadSampler.getRouteLength() * 0.25);
  const tollSample = roadSampler.getSampleAt(tollDistM);
  const tollRotY = Math.atan2(tollSample.tx, tollSample.tz);
  const tollGroup = new THREE.Group();
  tollGroup.name = 'IndianHighwayTollPlaza';
  tollGroup.position.set(tollSample.x, tollSample.y, tollSample.z);
  tollGroup.rotation.y = tollRotY;

  const roadHalfW = DEFAULT_ROAD_CONFIG.roadWidth * 0.5;
  const spanW = DEFAULT_ROAD_CONFIG.roadWidth + DEFAULT_ROAD_CONFIG.shoulderWidth * 2 + 5.6;

  // Overhead steel canopy roof (5.8m high — ample clearance for heavy trucks)
  const canopyRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(spanW, 0.32, 6.2)),
    roofSheetMat,
  );
  canopyRoof.position.set(0, 6.35, 0);
  canopyRoof.castShadow = shadowsEnabled;
  tollGroup.add(canopyRoof);

  // Green & Yellow NHAI FASTag Gantry Fascia Board (front & back)
  const tollSignTex = trackTex(
    createCanvasTex(1024, 256, (ctx, w, h) => {
      // Yellow upper lane header
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, w, 72);
      // NHAI Highway Green lower lane strip
      ctx.fillStyle = '#047857';
      ctx.fillRect(0, 72, w, h - 72);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      // Divider line between left & right lanes
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NHAI TOLL PLAZA  ·  LANE 1  [FASTag]', w * 0.25, 48);
      ctx.fillText('NHAI TOLL PLAZA  ·  LANE 2  [FASTag]', w * 0.75, 48);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText('TRUCK / BUS / HEAVY', w * 0.25, 162);
      ctx.fillText('CAR / JEEP / LMV', w * 0.75, 162);

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 26px monospace';
      ctx.fillText('KEEP LEFT  ·  SPEED LIMIT 20 KM/H', w * 0.25, 220);
      ctx.fillText('ELECTRONIC TOLL COLLECTION', w * 0.75, 220);
    }),
  );
  const tollSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tollSignTex,
      roughness: 0.45,
      metalness: 0.08,
    }),
  );
  const gantryGeo = trackGeo(new THREE.BoxGeometry(spanW, 1.38, 0.16));
  for (const gz of [-3.05, 3.05]) {
    const board = new THREE.Mesh(gantryGeo, tollSignMat);
    board.position.set(0, 5.52, gz);
    tollGroup.add(board);
  }

  // Green glowing lane-open indicator lamps under gantry
  const lampGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.22, 0.18));
  for (const lx of [-roadHalfW * 0.5, roadHalfW * 0.5]) {
    const lamp = new THREE.Mesh(lampGeo, greenArrowMat);
    lamp.position.set(lx, 4.78, -3.02);
    tollGroup.add(lamp);
  }

  // Striped B&W support pillars & side toll booths cleanly OUTSIDE the road lanes
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 6.4, 12));
  const boothGeo = trackGeo(new THREE.BoxGeometry(1.75, 2.55, 3.2));
  const islandGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.72, 4.6));

  for (const side of [-1, 1]) {
    const px = side * (roadHalfW + DEFAULT_ROAD_CONFIG.shoulderWidth + 1.45);
    for (const pz of [-2.0, 2.0]) {
      const p = new THREE.Mesh(pillarGeo, bwPillarMat);
      p.position.set(px, 3.1, pz);
      p.castShadow = shadowsEnabled;
      tollGroup.add(p);
    }
    const island = new THREE.Mesh(islandGeo, ywChevronMat);
    island.position.set(px, 0.32, 0);
    tollGroup.add(island);

    const booth = new THREE.Mesh(boothGeo, concreteMat);
    booth.position.set(px, 1.85, 0);
    tollGroup.add(booth);
  }

  structures.push({
    id: 'indian-nhai-toll-plaza',
    root: tollGroup,
    center: new THREE.Vector3(tollSample.x, tollSample.y, tollSample.z),
    maxVisDistM: 680,
  });
  exclusionZones.push({ x: tollSample.x, z: tollSample.z, radiusM: 18 });

  // ============================================================================
  // 2. YELLOW & BLACK PAINTED HIGHWAY SPEED BREAKERS (near toll & village approaches)
  // ============================================================================
  const breakerGeo = trackGeo(new THREE.BoxGeometry(DEFAULT_ROAD_CONFIG.roadWidth + 0.2, 0.06, 0.9));
  for (const bd of [tollDistM - 42, tollDistM + 45, 520, 980]) {
    if (bd <= 25 || bd >= roadSampler.getRouteLength() - 40) continue;
    const s = roadSampler.getSampleAt(bd);
    if (s.isHairpin) continue;
    const bg = new THREE.Group();
    bg.name = `SpeedBreaker_${Math.round(bd)}`;
    bg.position.set(s.x, s.y + 0.02, s.z);
    bg.rotation.y = Math.atan2(s.tx, s.tz);

    const strip = new THREE.Mesh(breakerGeo, ywChevronMat);
    bg.add(strip);

    structures.push({
      id: bg.name,
      root: bg,
      center: new THREE.Vector3(s.x, s.y, s.z),
      maxVisDistM: 280,
    });
  }

  // ============================================================================
  // 3. INDIAN HIGHWAY PETROL PUMP (FUEL STATION)
  // ============================================================================
  const minClearance = DEFAULT_ROAD_CONFIG.roadWidth * 0.5 + DEFAULT_ROAD_CONFIG.shoulderWidth + 3.2;
  const pumpDistM = Math.min(390, roadSampler.getRouteLength() * 0.4);
  const pSample = roadSampler.getSampleAt(pumpDistM);
  const pumpX = pSample.x + pSample.rx * (minClearance + 5.8);
  const pumpZ = pSample.z + pSample.rz * (minClearance + 5.8);
  const pumpY = terrainSampler.getHeightAt(pumpX, pumpZ);

  const pumpGroup = new THREE.Group();
  pumpGroup.name = 'IndianPetrolPump';
  pumpGroup.position.set(pumpX, pumpY - 0.15, pumpZ);
  pumpGroup.rotation.y = Math.atan2(-pSample.rx, -pSample.rz);

  // Concrete forecourt pad
  const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 0.4, 8.5)), concreteMat);
  pad.position.y = 0.1;
  pumpGroup.add(pad);

  // Iconic Indian Petrol Pump Canopy (Blue + Yellow + Red fascia)
  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 0.82, 7.2)), bluePaintMat);
  canopy.position.set(0, 4.9, 0);
  canopy.castShadow = shadowsEnabled;
  pumpGroup.add(canopy);

  const fasciaStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.9, 0.28, 7.3)),
    yellowPaintMat,
  );
  fasciaStripe.position.set(0, 5.15, 0);
  pumpGroup.add(fasciaStripe);

  const pumpPillarGeo = trackGeo(new THREE.BoxGeometry(0.45, 4.8, 0.45));
  for (const px of [-3.6, 3.6]) {
    for (const pz of [-2.1, 2.1]) {
      const col = new THREE.Mesh(pumpPillarGeo, concreteMat);
      col.position.set(px, 2.5, pz);
      pumpGroup.add(col);
    }
  }

  // Fuel Dispenser Pumps
  const dispGeo = trackGeo(new THREE.BoxGeometry(0.85, 1.75, 0.55));
  for (const dx of [-2.2, 2.2]) {
    const disp = new THREE.Mesh(dispGeo, redPaintMat);
    disp.position.set(dx, 1.15, 0);
    pumpGroup.add(disp);
  }

  // Office room at rear of petrol pump
  const office = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 3.1, 3.2)), concreteMat);
  office.position.set(0, 1.7, -4.6);
  pumpGroup.add(office);

  structures.push({
    id: 'indian-petrol-pump',
    root: pumpGroup,
    center: new THREE.Vector3(pumpX, pumpY, pumpZ),
    maxVisDistM: 580,
  });
  exclusionZones.push({ x: pumpX, z: pumpZ, radiusM: 12 });

  // ============================================================================
  // 4. INDIAN VILLAGE BUS STOP SHELTER & CHAI TEA STALLS
  // ============================================================================
  const buildBusStop = (distM: number, side: -1 | 1, id: string): void => {
    if (distM >= roadSampler.getRouteLength() - 50) return;
    const s = roadSampler.getSampleAt(distM);
    const bx = s.x + s.rx * (minClearance + 1.8) * side;
    const bz = s.z + s.rz * (minClearance + 1.8) * side;
    const by = terrainSampler.getHeightAt(bx, bz);

    const g = new THREE.Group();
    g.name = id;
    g.position.set(bx, by - 0.1, bz);
    g.rotation.y = Math.atan2(-s.rx * side, -s.rz * side);

    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 2.4, 0.22)), concreteMat);
    backWall.position.set(0, 1.25, -1.0);
    g.add(backWall);

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.16, 2.4)), bluePaintMat);
    roof.position.set(0, 2.55, 0);
    roof.rotation.x = 0.08;
    g.add(roof);

    const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.12, 0.55)), yellowPaintMat);
    bench.position.set(0, 0.58, -0.55);
    g.add(bench);

    for (const px of [-2.0, 2.0]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.5, 0.14)), darkSteelMat);
      post.position.set(px, 1.25, 0.85);
      g.add(post);
    }

    structures.push({
      id,
      root: g,
      center: new THREE.Vector3(bx, by, bz),
      maxVisDistM: 420,
    });
    exclusionZones.push({ x: bx, z: bz, radiusM: 5.5 });
  };

  buildBusStop(135, -1, 'indian-bus-stop-1');
  buildBusStop(640, 1, 'indian-bus-stop-2');
  buildBusStop(1280, -1, 'indian-bus-stop-3');

  // ============================================================================
  // 5. ICONIC INDIAN YELLOW-TOP / WHITE-BASE HIGHWAY MILESTONE MARKERS (every 300m)
  // ============================================================================
  const mileBaseGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.62, 0.22));
  const mileTopGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.22, 10, 1, false, 0, Math.PI));
  mileTopGeo.rotateX(Math.PI * 0.5);
  const totalRouteM = roadSampler.getRouteLength();

  for (let d = 100; d < totalRouteM - 100; d += 300) {
    const s = roadSampler.getSampleAt(d);
    if (s.isHairpin) continue;
    const mx = s.x + s.rx * (roadHalfW + DEFAULT_ROAD_CONFIG.shoulderWidth + 1.15);
    const mz = s.z + s.rz * (roadHalfW + DEFAULT_ROAD_CONFIG.shoulderWidth + 1.15);
    const my = terrainSampler.getHeightAt(mx, mz);

    const mg = new THREE.Group();
    mg.name = `NHMilestone_${d}m`;
    mg.position.set(mx, my - 0.05, mz);
    mg.rotation.y = Math.atan2(s.tx, s.tz);

    const base = new THREE.Mesh(mileBaseGeo, concreteMat);
    base.position.y = 0.31;
    mg.add(base);

    const top = new THREE.Mesh(mileTopGeo, yellowPaintMat);
    top.position.y = 0.62;
    mg.add(top);

    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.43, 0.08, 0.23)), blackPaintMat);
    stripe.position.y = 0.1;
    mg.add(stripe);

    structures.push({
      id: mg.name,
      root: mg,
      center: new THREE.Vector3(mx, my, mz),
      maxVisDistM: 260,
    });
  }

  // ============================================================================
  // 6. INSTANCED RED-WHITE REFLECTIVE DELINEATOR POSTS & ROADSIDE STONES (2 draw calls total)
  // ============================================================================
  const delinGroup = new THREE.Group();
  delinGroup.name = 'IndianReflectiveDelineators';
  const postMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.06 }),
  );
  const redBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    }),
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7a766d, roughness: 0.92, metalness: 0.02 }),
  );

  const postPositions: Array<[number, number, number]> = [];
  const stonePositions: Array<[number, number, number, number]> = [];
  const postLat = roadHalfW + DEFAULT_ROAD_CONFIG.shoulderWidth + 0.65;

  for (let d = 40; d < Math.min(totalRouteM - 60, 2600); d += 55) {
    const s = roadSampler.getSampleAt(d);
    if (s.isHairpin) continue;
    const px = s.x + s.rx * postLat;
    const pz = s.z + s.rz * postLat;
    const py = terrainSampler.getHeightAt(px, pz);
    postPositions.push([px, py, pz]);

    // Scattered natural roadside stones on opposite shoulder
    const stX = s.x - s.rx * (postLat + 0.55 + ((d * 13) % 10) * 0.14);
    const stZ = s.z - s.rz * (postLat + 0.55 + ((d * 13) % 10) * 0.14);
    const stY = terrainSampler.getHeightAt(stX, stZ);
    stonePositions.push([stX, stY + 0.08, stZ, 0.24 + ((d * 7) % 5) * 0.07]);
  }

  const dummy = new THREE.Object3D();
  if (postPositions.length > 0) {
    const delinPostGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.07, 0.95, 8));
    const delinBandGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.18, 8));
    const postInst = new THREE.InstancedMesh(delinPostGeo, postMat, postPositions.length);
    const bandInst = new THREE.InstancedMesh(delinBandGeo, redBandMat, postPositions.length);
    postPositions.forEach(([px, py, pz], idx) => {
      dummy.position.set(px, py + 0.42, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(px, py + 0.72, pz);
      dummy.updateMatrix();
      bandInst.setMatrixAt(idx, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    delinGroup.add(postInst, bandInst);
  }

  if (stonePositions.length > 0) {
    const stoneGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
    const stoneInst = new THREE.InstancedMesh(stoneGeo, stoneMat, stonePositions.length);
    stonePositions.forEach(([sx, sy, sz, sc], idx) => {
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(idx * 0.7, idx * 1.3, idx * 0.4);
      dummy.scale.set(sc * 1.25, sc * 0.65, sc);
      dummy.updateMatrix();
      stoneInst.setMatrixAt(idx, dummy.matrix);
    });
    stoneInst.instanceMatrix.needsUpdate = true;
    delinGroup.add(stoneInst);
  }

  structures.push({
    id: 'indian-roadside-delineators',
    root: delinGroup,
    center: new THREE.Vector3(0, 80, -300),
    maxVisDistM: 2800,
  });

  return {
    structures,
    exclusionZones,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
