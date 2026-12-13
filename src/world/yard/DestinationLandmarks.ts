import * as THREE from 'three';
import type { StaticBoxDescriptor } from '@rendering/SceneManager';
import type { RoadSampler } from '@world/roads/RoadSampler';
import { WORLD_LOCATIONS } from '@gameplay/story/StoryData';
import { disposeObject3D } from '@utils/disposal';

export interface DestinationZoneInfo {
  locationId: string;
  name: string;
  roadDistanceM: number;
  deliveryCenter: THREE.Vector3;
  yawRad: number;
}

function createStoreSignTexture(title: string, subtitle: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 58);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(subtitle, 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds destination storefronts (headlined by Rampur General Store at 5.0 km)
 * and a lightweight animated 3D objective beacon / delivery zone marker.
 */
export class DestinationLandmarks {
  public readonly group = new THREE.Group();
  private readonly zones = new Map<string, DestinationZoneInfo>();
  private readonly staticColliders: StaticBoxDescriptor[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly beaconGroup = new THREE.Group();
  private beaconRingMat: THREE.MeshBasicMaterial | null = null;
  private beaconPillarMat: THREE.MeshBasicMaterial | null = null;
  private beaconRingMesh: THREE.Mesh | null = null;
  private beaconPillarMesh: THREE.Mesh | null = null;
  private beaconPulseS = 0;

  constructor() {
    this.group.name = 'LastHighwayDestinations';
    this.beaconGroup.name = 'ActiveObjectiveBeacon';
    this.beaconGroup.visible = false;
  }

  public init(scene: THREE.Scene, roadSampler: RoadSampler): void {
    const storeWallMat = new THREE.MeshStandardMaterial({
      color: 0xe6d7bf,
      roughness: 0.88,
      metalness: 0.02,
    });
    const awningMat = new THREE.MeshStandardMaterial({
      color: 0x047857,
      roughness: 0.65,
      metalness: 0.1,
    });
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x5c626a,
      roughness: 0.94,
      metalness: 0.02,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0x926438,
      roughness: 0.86,
    });

    for (const loc of WORLD_LOCATIONS) {
      if (loc.id === 'sharma-yard') continue;

      const clampedDist = Math.min(loc.roadDistanceM, roadSampler.getRouteLength() - 40);
      const sample = roadSampler.getSampleAt(clampedDist);
      const yawRad = Math.atan2(sample.tx, sample.tz);

      // Delivery zone sits directly on the highway shoulder / pull-off bay for reliable truck parking
      const bayLatOffset = 0;
      const bayX = sample.x + sample.rx * bayLatOffset;
      const bayY = sample.surfaceY;
      const bayZ = sample.z + sample.rz * bayLatOffset;

      this.zones.set(loc.id, {
        locationId: loc.id,
        name: loc.name,
        roadDistanceM: clampedDist,
        deliveryCenter: new THREE.Vector3(bayX, bayY, bayZ),
        yawRad,
      });

      // Place authentic Indian storefront beside the road (+right side, clear of road width)
      const sideOffset = sample.width * 0.5 + 8.5;
      const bx = sample.x + sample.rx * sideOffset;
      const bz = sample.z + sample.rz * sideOffset;

      const locGroup = new THREE.Group();
      locGroup.name = `Destination-${loc.id}`;
      locGroup.position.set(bx, bayY - 0.1, bz);
      locGroup.rotation.y = Math.atan2(-sample.rx, -sample.rz);

      const isRampur = loc.id === 'rampur-store';
      const pad = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 11), padMat);
      pad.position.set(0, -0.2, 0);
      locGroup.add(pad);

      const building = new THREE.Mesh(
        new THREE.BoxGeometry(isRampur ? 7.8 : 6.4, isRampur ? 3.8 : 3.3, isRampur ? 6.2 : 5.4),
        storeWallMat,
      );
      building.position.set(0, isRampur ? 1.9 : 1.65, -0.8);
      locGroup.add(building);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(isRampur ? 8.2 : 6.6, 0.16, 2.4),
        awningMat,
      );
      awning.position.set(0, isRampur ? 3.0 : 2.65, 2.9);
      awning.rotation.x = 0.18;
      locGroup.add(awning);

      const signTex = createStoreSignTexture(
        loc.name.toUpperCase(),
        isRampur ? 'KIRANA · GROCERY · WHOLESALE' : loc.region.toUpperCase(),
      );
      if (signTex) this.textures.push(signTex);
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(isRampur ? 6.4 : 5.2, 1.05, 0.14),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 }),
      );
      signBoard.position.set(0, isRampur ? 3.85 : 3.35, 2.4);
      locGroup.add(signBoard);

      // Stacked supply crates outside storefront
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), crateMat);
      crate.position.set(-2.4, 0.45, 2.8);
      locGroup.add(crate);

      this.group.add(locGroup);

      this.staticColliders.push({
        tag: `dest-${loc.id}`,
        position: [bx, bayY + 1.8, bz],
        halfExtents: [3.4, 1.9, 2.8],
        rotationEuler: [0, locGroup.rotation.y, 0],
      });
    }

    // Build reusable 3D Objective Beacon (ground ring + translucent vertical guide beam)
    this.beaconRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(4.2, 5.2, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.beaconRingMesh = new THREE.Mesh(ringGeo, this.beaconRingMat);
    this.beaconRingMesh.position.y = 0.22;
    this.beaconGroup.add(this.beaconRingMesh);

    this.beaconPillarMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pillarGeo = new THREE.CylinderGeometry(1.2, 2.8, 22, 14, 1, true);
    this.beaconPillarMesh = new THREE.Mesh(pillarGeo, this.beaconPillarMat);
    this.beaconPillarMesh.position.y = 11.2;
    this.beaconGroup.add(this.beaconPillarMesh);

    this.group.add(this.beaconGroup);
    scene.add(this.group);
  }

  public getDestinationZone(locationId: string): DestinationZoneInfo | null {
    return this.zones.get(locationId) ?? null;
  }

  public getColliderSpecs(): readonly StaticBoxDescriptor[] {
    return this.staticColliders;
  }

  public setObjectiveBeacon(
    target: THREE.Vector3 | null,
    tone: 'amber' | 'green' | 'blue' = 'amber',
  ): void {
    if (!target) {
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconGroup.visible = true;
    this.beaconGroup.position.set(target.x, target.y, target.z);
    const hex = tone === 'green' ? 0x22c55e : tone === 'blue' ? 0x38bdf8 : 0xf59e0b;
    this.beaconRingMat?.color.setHex(hex);
    this.beaconPillarMat?.color.setHex(hex);
  }

  public update(dt: number): void {
    if (!this.beaconGroup.visible) return;
    this.beaconPulseS += dt;
    const pulse = 1 + Math.sin(this.beaconPulseS * 3.2) * 0.08;
    if (this.beaconRingMesh) {
      this.beaconRingMesh.scale.set(pulse, 1, pulse);
    }
    if (this.beaconPillarMat) {
      this.beaconPillarMat.opacity = 0.16 + Math.sin(this.beaconPulseS * 3.2) * 0.06;
    }
  }

  public dispose(): void {
    this.group.removeFromParent();
    disposeObject3D(this.group);
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    this.zones.clear();
    this.staticColliders.length = 0;
  }
}
