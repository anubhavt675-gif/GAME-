import * as THREE from 'three';
import type { TerrainSampler } from '@world/terrain/TerrainSampler';
import type { RoadMaterial } from './RoadMaterial';
import type { RoadPath } from './RoadPath';
import type { RoadQualitySettings, RoadSample } from './RoadTypes';

export interface BarrierColliderSpec {
  id: string;
  center: [number, number, number];
  halfExtents: [number, number, number];
  rotationEuler: [number, number, number];
}

export class RoadBarrierManager {
  public readonly group = new THREE.Group();
  public readonly colliderSpecs: BarrierColliderSpec[] = [];

  private readonly roadPath: RoadPath;
  private readonly terrainSampler: TerrainSampler;
  private readonly materials: RoadMaterial;

  private concreteMesh: THREE.InstancedMesh | null = null;
  private railBeamMesh: THREE.InstancedMesh | null = null;
  private railPostMesh: THREE.InstancedMesh | null = null;
  private delineatorMesh: THREE.InstancedMesh | null = null;
  private signPostMesh: THREE.InstancedMesh | null = null;
  private signFaceMesh: THREE.InstancedMesh | null = null;

  private concretePool: THREE.Matrix4[] = [];
  private railBeamPool: THREE.Matrix4[] = [];
  private railPostPool: THREE.Matrix4[] = [];
  private delineatorPool: THREE.Matrix4[] = [];
  private signPostPool: THREE.Matrix4[] = [];
  private signFacePool: THREE.Matrix4[] = [];

  private currentQuality: RoadQualitySettings;
  private lastCullPos = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private lastCullDistM = 1150;

  constructor(
    roadPath: RoadPath,
    terrainSampler: TerrainSampler,
    materials: RoadMaterial,
    quality: RoadQualitySettings,
  ) {
    this.roadPath = roadPath;
    this.terrainSampler = terrainSampler;
    this.materials = materials;
    this.currentQuality = quality;
    this.group.name = 'HimalayanRoadSafetyBarriers';

    this.buildBarriersAndColliders(quality);
    this.buildCurveSigns(quality);
  }

  private buildBarriersAndColliders(quality: RoadQualitySettings): void {
    const concreteMatrices: THREE.Matrix4[] = [];
    const railBeamMatrices: THREE.Matrix4[] = [];
    const railPostMatrices: THREE.Matrix4[] = [];
    const delineatorMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    const { shoulderWidth } = this.roadPath.config;

    let lastConcreteDist = -100;
    let lastGuardrailDist = -100;
    let lastDelineatorDist = -100;

    // Collect batched barrier collider runs along steep hairpin/drop-off outer shoulders
    let runActive = false;
    let runSide: -1 | 1 = 1;
    let runStartSample: RoadSample | null = null;
    let runPrevSample: RoadSample | null = null;
    let runCounter = 0;

    const flushColliderRun = (endSample: RoadSample | null) => {
      if (!runActive || !runStartSample || !endSample) {
        runActive = false;
        runStartSample = null;
        runPrevSample = null;
        return;
      }
      const runLength = endSample.distance - runStartSample.distance;
      if (runLength < 6) {
        runActive = false;
        runStartSample = null;
        runPrevSample = null;
        return;
      }

      const midDist = (runStartSample.distance + endSample.distance) * 0.5;
      const mid = this.roadPath.sampleAtDistance(midDist);
      const lat = (mid.width * 0.5 + shoulderWidth * 0.72) * runSide;

      const x0 =
        runStartSample.x +
        runStartSample.rx * (runStartSample.width * 0.5 + shoulderWidth * 0.72) * runSide;
      const z0 =
        runStartSample.z +
        runStartSample.rz * (runStartSample.width * 0.5 + shoulderWidth * 0.72) * runSide;
      const x1 =
        endSample.x + endSample.rx * (endSample.width * 0.5 + shoulderWidth * 0.72) * runSide;
      const z1 =
        endSample.z + endSample.rz * (endSample.width * 0.5 + shoulderWidth * 0.72) * runSide;

      const segDx = x1 - x0;
      const segDz = z1 - z0;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen >= 5) {
        const yaw = Math.atan2(segDx, segDz);
        this.colliderSpecs.push({
          id: `barrier-run-${runCounter++}`,
          center: [mid.x + mid.rx * lat, mid.y + 0.52, mid.z + mid.rz * lat],
          halfExtents: [0.32, 0.52, segLen * 0.5 + 0.4],
          rotationEuler: [0, yaw, 0],
        });
      }

      runActive = false;
      runStartSample = null;
      runPrevSample = null;
    };

    const step = Math.max(3.2, quality.barrierStepM);

    for (let i = 3; i < this.roadPath.samples.length - 3; i++) {
      const s = this.roadPath.samples[i]!;
      const barrierOffset = s.width * 0.5 + shoulderWidth * 0.72;
      const outerTerrainProbeOffset = s.width * 0.5 + shoulderWidth + 8.5;

      // Evaluate valley drop-off on both sides
      const leftDrop =
        s.y -
        this.terrainSampler.getHeightAt(
          s.x - s.rx * outerTerrainProbeOffset,
          s.z - s.rz * outerTerrainProbeOffset,
        );
      const rightDrop =
        s.y -
        this.terrainSampler.getHeightAt(
          s.x + s.rx * outerTerrainProbeOffset,
          s.z + s.rz * outerTerrainProbeOffset,
        );

      const outerCurveSide: -1 | 1 = s.curvature >= 0 ? 1 : -1;
      const maxDrop = Math.max(leftDrop, rightDrop);
      const dropSide: -1 | 1 = rightDrop >= leftDrop ? 1 : -1;

      const needsConcrete = s.isHairpin || maxDrop > 3.2;
      const needsGuardrail = !needsConcrete && (s.isCurve || maxDrop > 1.4);

      if (needsConcrete) {
        const side: -1 | 1 = s.isHairpin && maxDrop < 2.2 ? outerCurveSide : dropSide;

        if (
          !runActive ||
          runSide !== side ||
          (runPrevSample && s.distance - runStartSample!.distance > 22)
        ) {
          flushColliderRun(runPrevSample);
          runActive = true;
          runSide = side;
          runStartSample = s;
        }
        runPrevSample = s;

        if (s.distance - lastConcreteDist >= step) {
          lastConcreteDist = s.distance;
          const bx = s.x + s.rx * barrierOffset * side;
          const bz = s.z + s.rz * barrierOffset * side;
          const yaw = Math.atan2(s.tx, s.tz);
          dummy.position.set(bx, s.y + 0.42, bz);
          dummy.rotation.set(-s.slopeRad * 0.8, yaw, 0, 'YXZ');
          dummy.updateMatrix();
          concreteMatrices.push(dummy.matrix.clone());
        }
      } else if (needsGuardrail) {
        const side: -1 | 1 = s.isCurve && maxDrop < 1.2 ? outerCurveSide : dropSide;

        if (
          !runActive ||
          runSide !== side ||
          (runPrevSample && s.distance - runStartSample!.distance > 24)
        ) {
          flushColliderRun(runPrevSample);
          runActive = true;
          runSide = side;
          runStartSample = s;
        }
        runPrevSample = s;

        if (s.distance - lastGuardrailDist >= Math.max(4.0, step)) {
          lastGuardrailDist = s.distance;
          const bx = s.x + s.rx * barrierOffset * side;
          const bz = s.z + s.rz * barrierOffset * side;
          const yaw = Math.atan2(s.tx, s.tz);

          dummy.position.set(bx, s.y + 0.62, bz);
          dummy.rotation.set(-s.slopeRad * 0.8, yaw, 0, 'YXZ');
          dummy.updateMatrix();
          railBeamMatrices.push(dummy.matrix.clone());

          dummy.position.set(bx, s.y + 0.36, bz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          railPostMatrices.push(dummy.matrix.clone());
        }
      } else {
        flushColliderRun(runPrevSample);

        // Open straight/valley delineator posts on alternating right & left edges
        if (s.distance - lastDelineatorDist >= 26) {
          lastDelineatorDist = s.distance;
          const yaw = Math.atan2(s.tx, s.tz);
          for (const side of [-1, 1] as const) {
            dummy.position.set(
              s.x + s.rx * barrierOffset * side,
              s.y + 0.46,
              s.z + s.rz * barrierOffset * side,
            );
            dummy.rotation.set(0, yaw, 0);
            dummy.updateMatrix();
            delineatorMatrices.push(dummy.matrix.clone());
          }
        }
      }
    }
    flushColliderRun(runPrevSample);

    this.concretePool = concreteMatrices;
    this.railBeamPool = railBeamMatrices;
    this.railPostPool = railPostMatrices;
    this.delineatorPool = delineatorMatrices;

    if (concreteMatrices.length > 0) {
      const geo = new THREE.BoxGeometry(0.56, 0.86, 2.35);
      const inst = new THREE.InstancedMesh(
        geo,
        this.materials.concreteBarrierMaterial,
        concreteMatrices.length,
      );
      inst.name = 'ConcreteSafetyBarriers';
      concreteMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = quality.castShadow;
      inst.receiveShadow = true;
      inst.visible = quality.enableBarriers;
      this.concreteMesh = inst;
      this.group.add(inst);
    }

    if (railBeamMatrices.length > 0) {
      const beamGeo = new THREE.BoxGeometry(0.14, 0.28, 3.85);
      const postGeo = new THREE.BoxGeometry(0.12, 0.78, 0.12);

      const beamInst = new THREE.InstancedMesh(
        beamGeo,
        this.materials.guardrailMaterial,
        railBeamMatrices.length,
      );
      beamInst.name = 'MetalGuardrailBeams';
      railBeamMatrices.forEach((m, idx) => beamInst.setMatrixAt(idx, m));
      beamInst.instanceMatrix.needsUpdate = true;
      beamInst.castShadow = quality.castShadow;
      beamInst.receiveShadow = true;
      beamInst.visible = quality.enableBarriers;
      this.railBeamMesh = beamInst;

      const postInst = new THREE.InstancedMesh(
        postGeo,
        this.materials.signPoleMaterial,
        railPostMatrices.length,
      );
      postInst.name = 'MetalGuardrailPosts';
      railPostMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
      postInst.instanceMatrix.needsUpdate = true;
      postInst.visible = quality.enableBarriers;
      this.railPostMesh = postInst;

      this.group.add(beamInst, postInst);
    }

    if (delineatorMatrices.length > 0) {
      const delGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.92, 8);
      const inst = new THREE.InstancedMesh(
        delGeo,
        this.materials.postMaterial,
        delineatorMatrices.length,
      );
      inst.name = 'RoadsideDelineatorPosts';
      delineatorMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.visible = quality.enableBarriers;
      this.delineatorMesh = inst;
      this.group.add(inst);
    }
  }

  private buildCurveSigns(quality: RoadQualitySettings): void {
    const poleMatrices: THREE.Matrix4[] = [];
    const faceMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const { shoulderWidth } = this.roadPath.config;

    for (const hp of this.roadPath.hairpins) {
      // Uphill warning sign placed ~28 m ahead of hairpin entry + chevron at hairpin apex outer edge
      const approachDist = Math.max(40, hp.startDistance - 26);
      const sApproach = this.roadPath.sampleAtDistance(approachDist);
      const approachSide = 1; // Driver's approaching shoulder side
      const latA = sApproach.width * 0.5 + shoulderWidth * 0.85;
      const yawA = Math.atan2(sApproach.tx, sApproach.tz);

      dummy.position.set(
        sApproach.x + sApproach.rx * latA * approachSide,
        sApproach.y + 1.2,
        sApproach.z + sApproach.rz * latA * approachSide,
      );
      dummy.rotation.set(0, yawA, 0);
      dummy.updateMatrix();
      poleMatrices.push(dummy.matrix.clone());

      dummy.position.set(
        sApproach.x + sApproach.rx * latA * approachSide,
        sApproach.y + 2.35,
        sApproach.z + sApproach.rz * latA * approachSide,
      );
      dummy.updateMatrix();
      faceMatrices.push(dummy.matrix.clone());

      // Outer hairpin apex chevron marker
      const sApex = this.roadPath.sampleAtDistance(hp.apexDistance);
      const outerSide: -1 | 1 = sApex.curvature >= 0 ? 1 : -1;
      const latApex = sApex.width * 0.5 + shoulderWidth * 0.85;
      const yawApex = Math.atan2(sApex.tx, sApex.tz);

      dummy.position.set(
        sApex.x + sApex.rx * latApex * outerSide,
        sApex.y + 1.2,
        sApex.z + sApex.rz * latApex * outerSide,
      );
      dummy.rotation.set(0, yawApex, 0);
      dummy.updateMatrix();
      poleMatrices.push(dummy.matrix.clone());

      dummy.position.set(
        sApex.x + sApex.rx * latApex * outerSide,
        sApex.y + 2.35,
        sApex.z + sApex.rz * latApex * outerSide,
      );
      dummy.updateMatrix();
      faceMatrices.push(dummy.matrix.clone());
    }

    this.signPostPool = poleMatrices;
    this.signFacePool = faceMatrices;

    if (poleMatrices.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.4, 8);
      const faceGeo = new THREE.BoxGeometry(0.88, 0.88, 0.07);

      const poleInst = new THREE.InstancedMesh(
        poleGeo,
        this.materials.signPoleMaterial,
        poleMatrices.length,
      );
      poleInst.name = 'CurveWarningSignPoles';
      poleMatrices.forEach((m, idx) => poleInst.setMatrixAt(idx, m));
      poleInst.instanceMatrix.needsUpdate = true;
      poleInst.visible = quality.enableSigns;
      this.signPostMesh = poleInst;

      const faceInst = new THREE.InstancedMesh(
        faceGeo,
        this.materials.signFaceMaterial,
        faceMatrices.length,
      );
      faceInst.name = 'CurveWarningSignFaces';
      faceMatrices.forEach((m, idx) => faceInst.setMatrixAt(idx, m));
      faceInst.instanceMatrix.needsUpdate = true;
      faceInst.visible = quality.enableSigns;
      this.signFaceMesh = faceInst;

      this.group.add(poleInst, faceInst);
    }
  }

  public updateVisibility(focusPos: THREE.Vector3, maxVisDistM: number): void {
    if (
      focusPos.distanceToSquared(this.lastCullPos) < 36 * 36 &&
      Math.abs(maxVisDistM - this.lastCullDistM) < 10
    ) {
      return;
    }
    this.lastCullPos.copy(focusPos);
    this.lastCullDistM = maxVisDistM;

    const maxDistSq = maxVisDistM * maxVisDistM;
    const filterInst = (
      mesh: THREE.InstancedMesh | null,
      pool: THREE.Matrix4[],
      enabled: boolean,
    ) => {
      if (!mesh) return;
      if (!enabled) {
        mesh.visible = false;
        mesh.count = 0;
        return;
      }
      let count = 0;
      for (let i = 0; i < pool.length; i++) {
        const m = pool[i]!;
        const dx = m.elements[12]! - focusPos.x;
        const dz = m.elements[14]! - focusPos.z;
        if (dx * dx + dz * dz <= maxDistSq) {
          mesh.setMatrixAt(count++, m);
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (count > 0) {
        mesh.computeBoundingBox();
        mesh.computeBoundingSphere();
      }
    };

    filterInst(this.concreteMesh, this.concretePool, this.currentQuality.enableBarriers);
    filterInst(this.railBeamMesh, this.railBeamPool, this.currentQuality.enableBarriers);
    filterInst(this.railPostMesh, this.railPostPool, this.currentQuality.enableBarriers);
    filterInst(this.delineatorMesh, this.delineatorPool, this.currentQuality.enableBarriers);
    filterInst(this.signPostMesh, this.signPostPool, this.currentQuality.enableSigns);
    filterInst(this.signFaceMesh, this.signFacePool, this.currentQuality.enableSigns);
  }

  public applyQuality(quality: RoadQualitySettings): void {
    this.currentQuality = quality;
    if (this.concreteMesh) {
      this.concreteMesh.visible = quality.enableBarriers && this.concreteMesh.count > 0;
      this.concreteMesh.castShadow = quality.castShadow;
    }
    if (this.railBeamMesh) {
      this.railBeamMesh.visible = quality.enableBarriers && this.railBeamMesh.count > 0;
      this.railBeamMesh.castShadow = quality.castShadow;
    }
    if (this.railPostMesh) {
      this.railPostMesh.visible = quality.enableBarriers && this.railPostMesh.count > 0;
    }
    if (this.delineatorMesh) {
      this.delineatorMesh.visible = quality.enableBarriers && this.delineatorMesh.count > 0;
    }
    if (this.signPostMesh) {
      this.signPostMesh.visible = quality.enableSigns && this.signPostMesh.count > 0;
    }
    if (this.signFaceMesh) {
      this.signFaceMesh.visible = quality.enableSigns && this.signFaceMesh.count > 0;
    }
    if (this.lastCullPos.x < Number.POSITIVE_INFINITY) {
      const prev = this.lastCullPos.clone();
      this.lastCullPos.x = Number.POSITIVE_INFINITY;
      this.updateVisibility(prev, this.lastCullDistM);
    }
  }
}
