import { clamp, lerp } from '@utils/math';
import type {
  RoadCheckpoint,
  RoadChunkDescriptor,
  RoadHairpinInfo,
  RoadNearestQueryResult,
  RoadNetworkConfig,
  RoadRouteValidation,
  RoadSample,
  RoadWaypoint,
} from './RoadTypes';

interface GridSegmentRef {
  segIndex: number;
}

const GRID_CELL_SIZE = 32;

function gridKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function evalCentripetalCatmullRom(
  p0: RoadWaypoint,
  p1: RoadWaypoint,
  p2: RoadWaypoint,
  p3: RoadWaypoint,
  t: number,
  fallbackWidth: number,
): { x: number; y: number; z: number; width: number } {
  const segLen = (a: RoadWaypoint, b: RoadWaypoint): number => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    return Math.max(0.05, Math.sqrt(Math.sqrt(dx * dx + dy * dy + dz * dz)));
  };

  const t0 = 0;
  const t1 = t0 + segLen(p0, p1);
  const t2 = t1 + segLen(p1, p2);
  const t3 = t2 + segLen(p2, p3);
  const u = lerp(t1, t2, clamp(t, 0, 1));

  const lerpPt = (
    ax: number,
    ay: number,
    az: number,
    aw: number,
    bx: number,
    by: number,
    bz: number,
    bw: number,
    ta: number,
    tb: number,
  ): [number, number, number, number] => {
    const denom = Math.max(1e-5, tb - ta);
    const s = (u - ta) / denom;
    return [ax + (bx - ax) * s, ay + (by - ay) * s, az + (bz - az) * s, aw + (bw - aw) * s];
  };

  const w0 = p0.width ?? fallbackWidth;
  const w1 = p1.width ?? fallbackWidth;
  const w2 = p2.width ?? fallbackWidth;
  const w3 = p3.width ?? fallbackWidth;

  const A1 = lerpPt(p0.x, p0.y, p0.z, w0, p1.x, p1.y, p1.z, w1, t0, t1);
  const A2 = lerpPt(p1.x, p1.y, p1.z, w1, p2.x, p2.y, p2.z, w2, t1, t2);
  const A3 = lerpPt(p2.x, p2.y, p2.z, w2, p3.x, p3.y, p3.z, w3, t2, t3);

  const B1 = lerpPt(A1[0], A1[1], A1[2], A1[3], A2[0], A2[1], A2[2], A2[3], t0, t2);
  const B2 = lerpPt(A2[0], A2[1], A2[2], A2[3], A3[0], A3[1], A3[2], A3[3], t1, t3);

  const C = lerpPt(B1[0], B1[1], B1[2], B1[3], B2[0], B2[1], B2[2], B2[3], t1, t2);
  return { x: C[0], y: C[1], z: C[2], width: C[3] };
}

export class RoadPath {
  public readonly config: RoadNetworkConfig;
  public readonly samples: RoadSample[];
  public readonly totalLength: number;
  public readonly hairpins: RoadHairpinInfo[];
  public readonly checkpoints: RoadCheckpoint[];
  public readonly chunks: RoadChunkDescriptor[];

  private readonly sampleStep: number;
  private readonly gridPadRadius: number;
  private readonly spatialGrid = new Map<string, GridSegmentRef[]>();

  constructor(config: RoadNetworkConfig) {
    this.config = config;
    this.gridPadRadius =
      config.roadWidth * 0.5 + config.shoulderWidth + config.embankmentBlendWidth * 1.45 + 6;
    const built = this.buildUniformSamples(config.waypoints, config.sampleSpacingM);
    this.samples = built.samples;
    this.totalLength = built.totalLength;
    this.sampleStep =
      this.samples.length > 1
        ? this.totalLength / (this.samples.length - 1)
        : config.sampleSpacingM;

    this.hairpins = this.detectHairpins();
    this.chunks = this.buildChunks(config.chunkArcLength);
    this.checkpoints = this.buildCheckpoints(config.checkpoints);
    this.buildSpatialGrid();
  }

  private buildUniformSamples(
    waypoints: RoadWaypoint[],
    targetSpacing: number,
  ): { samples: RoadSample[]; totalLength: number } {
    if (waypoints.length < 2) {
      return { samples: [], totalLength: 0 };
    }

    // Extrapolate phantom endpoints so road enters/exits straight cleanly
    const first = waypoints[0]!;
    const second = waypoints[1]!;
    const last = waypoints[waypoints.length - 1]!;
    const prevLast = waypoints[waypoints.length - 2]!;

    const startGhost: RoadWaypoint = {
      x: first.x * 2 - second.x,
      y: first.y * 2 - second.y,
      z: first.z * 2 - second.z,
      width: first.width,
    };
    const endGhost: RoadWaypoint = {
      x: last.x * 2 - prevLast.x,
      y: last.y * 2 - prevLast.y,
      z: last.z * 2 - prevLast.z,
      width: last.width,
    };

    const densePts: Array<{ x: number; y: number; z: number; width: number; dist: number }> = [];
    const subdivisionsPerSpan = 28;
    let accumDist = 0;

    for (let i = 0; i < waypoints.length - 1; i++) {
      const p0 = i === 0 ? startGhost : waypoints[i - 1]!;
      const p1 = waypoints[i]!;
      const p2 = waypoints[i + 1]!;
      const p3 = i + 2 >= waypoints.length ? endGhost : waypoints[i + 2]!;

      const endStep = i === waypoints.length - 2 ? subdivisionsPerSpan : subdivisionsPerSpan - 1;
      for (let s = 0; s <= endStep; s++) {
        const t = s / subdivisionsPerSpan;
        const pt = evalCentripetalCatmullRom(p0, p1, p2, p3, t, this.config.roadWidth);
        if (densePts.length > 0) {
          const prev = densePts[densePts.length - 1]!;
          const dx = pt.x - prev.x;
          const dy = pt.y - prev.y;
          const dz = pt.z - prev.z;
          accumDist += Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        densePts.push({ ...pt, dist: accumDist });
      }
    }

    const totalLength = accumDist;
    const count = Math.max(2, Math.round(totalLength / targetSpacing) + 1);
    const uniformPts: Array<{ x: number; y: number; z: number; width: number; distance: number }> =
      [];

    let denseCursor = 0;
    for (let k = 0; k < count; k++) {
      const targetD = (k / (count - 1)) * totalLength;
      while (denseCursor < densePts.length - 2 && densePts[denseCursor + 1]!.dist < targetD) {
        denseCursor++;
      }
      const a = densePts[denseCursor]!;
      const b = densePts[Math.min(densePts.length - 1, denseCursor + 1)]!;
      const span = Math.max(1e-6, b.dist - a.dist);
      const frac = clamp((targetD - a.dist) / span, 0, 1);

      uniformPts.push({
        distance: targetD,
        x: lerp(a.x, b.x, frac),
        y: lerp(a.y, b.y, frac),
        z: lerp(a.z, b.z, frac),
        width: lerp(a.width, b.width, frac),
      });
    }

    // Compute smooth tangents, right vectors, surface normals, slopes, and curvatures
    const samples: RoadSample[] = new Array(uniformPts.length);
    for (let i = 0; i < uniformPts.length; i++) {
      const prev = uniformPts[Math.max(0, i - 1)]!;
      const curr = uniformPts[i]!;
      const next = uniformPts[Math.min(uniformPts.length - 1, i + 1)]!;

      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const dz = next.z - prev.z;
      const tLen = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const tx = dx / tLen;
      const ty = dy / tLen;
      const tz = dz / tLen;

      // Right vector = normalize(tangent × worldUp(0,1,0)) = (-tz, 0, tx) normalized
      const rLen = Math.max(1e-6, Math.hypot(-tz, tx));
      const rx = -tz / rLen;
      const ry = 0;
      const rz = tx / rLen;

      // Road surface normal = right × tangent (pointing upward +Y)
      let nx = ry * tz - rz * ty;
      let ny = rz * tx - rx * tz;
      let nz = rx * ty - ry * tx;
      const nLen = Math.max(1e-6, Math.sqrt(nx * nx + ny * ny + nz * nz));
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const horizSpeed = Math.max(1e-5, Math.hypot(tx, tz));
      const slopeRad = Math.atan2(ty, horizSpeed);
      const slopeGrade = ty / horizSpeed;

      samples[i] = {
        distance: curr.distance,
        x: curr.x,
        y: curr.y,
        z: curr.z,
        surfaceY: curr.y + this.config.surfaceOffsetY,
        tx,
        ty,
        tz,
        rx,
        ry,
        rz,
        nx,
        ny,
        nz,
        width: curr.width,
        slopeRad,
        slopeGrade,
        curvature: 0,
        isCurve: false,
        isHairpin: false,
        segmentIndex: i,
      };
    }

    // Signed horizontal curvature κ = (T_prev × T_next).y / Δs
    for (let i = 0; i < samples.length; i++) {
      const prev = samples[Math.max(0, i - 2)]!;
      const next = samples[Math.min(samples.length - 1, i + 2)]!;
      const ds = Math.max(1e-4, next.distance - prev.distance);
      const crossY = prev.tz * next.tx - prev.tx * next.tz;
      const sinAngle = clamp(crossY, -1, 1);
      const curvature = Math.asin(sinAngle) / ds;
      const s = samples[i]!;
      s.curvature = curvature;
      s.isCurve = Math.abs(curvature) > 0.0085;
    }

    return { samples, totalLength };
  }

  private detectHairpins(): RoadHairpinInfo[] {
    const hairpins: RoadHairpinInfo[] = [];
    if (this.samples.length < 24) return hairpins;

    // Scan cumulative horizontal turn magnitude across a ~148 m sliding window
    const halfWindowSamples = Math.max(8, Math.round(74 / this.sampleStep));
    const thresholdDeg = 128;

    const candidates: Array<{ centerIdx: number; turnDeg: number }> = [];
    for (let i = halfWindowSamples; i < this.samples.length - halfWindowSamples; i++) {
      let accumSignedRad = 0;
      for (let j = i - halfWindowSamples + 1; j <= i + halfWindowSamples; j++) {
        const a = this.samples[j - 1]!;
        const b = this.samples[j]!;
        const hLenA = Math.max(1e-6, Math.hypot(a.tx, a.tz));
        const hLenB = Math.max(1e-6, Math.hypot(b.tx, b.tz));
        const dot = clamp((a.tx * b.tx + a.tz * b.tz) / (hLenA * hLenB), -1, 1);
        const cross = (a.tx * b.tz - a.tz * b.tx) / (hLenA * hLenB);
        const dTheta = Math.atan2(cross, dot);
        accumSignedRad += dTheta;
      }

      const absDeg = (Math.abs(accumSignedRad) * 180) / Math.PI;
      if (absDeg >= thresholdDeg) {
        const prev = candidates[candidates.length - 1];
        if (!prev || i - prev.centerIdx > halfWindowSamples * 2.1) {
          candidates.push({ centerIdx: i, turnDeg: (accumSignedRad * 180) / Math.PI });
        } else if (absDeg > Math.abs(prev.turnDeg)) {
          prev.centerIdx = i;
          prev.turnDeg = (accumSignedRad * 180) / Math.PI;
        }
      }
    }

    // Refine centerIdx to peak local curvature near each candidate
    const markHalfSamples = Math.max(5, Math.round(42 / this.sampleStep));
    candidates.forEach((cand, idx) => {
      let bestIdx = cand.centerIdx;
      let bestCurv = 0;
      const lo = Math.max(0, cand.centerIdx - Math.floor(halfWindowSamples * 0.6));
      const hi = Math.min(
        this.samples.length - 1,
        cand.centerIdx + Math.floor(halfWindowSamples * 0.6),
      );
      for (let j = lo; j <= hi; j++) {
        const c = Math.abs(this.samples[j]!.curvature);
        if (c > bestCurv) {
          bestCurv = c;
          bestIdx = j;
        }
      }

      const startIdx = Math.max(0, bestIdx - markHalfSamples);
      const endIdx = Math.min(this.samples.length - 1, bestIdx + markHalfSamples);
      for (let j = startIdx; j <= endIdx; j++) {
        this.samples[j]!.isHairpin = true;
        this.samples[j]!.isCurve = true;
      }

      const apex = this.samples[bestIdx]!;
      hairpins.push({
        index: idx + 1,
        startDistance: this.samples[startIdx]!.distance,
        apexDistance: apex.distance,
        endDistance: this.samples[endIdx]!.distance,
        x: apex.x,
        y: apex.surfaceY,
        z: apex.z,
        turnAngleDeg: Math.round(Math.abs(cand.turnDeg)),
        direction: cand.turnDeg >= 0 ? 'right' : 'left',
      });
    });

    return hairpins;
  }

  private buildChunks(targetChunkLength: number): RoadChunkDescriptor[] {
    if (this.samples.length < 2) return [];

    const chunkCount = Math.max(1, Math.round(this.totalLength / targetChunkLength));
    const samplesPerChunk = Math.max(8, Math.floor((this.samples.length - 1) / chunkCount));
    const descriptors: RoadChunkDescriptor[] = [];

    let cursor = 0;
    let index = 0;
    while (cursor < this.samples.length - 1) {
      const isLast =
        index === chunkCount - 1 || cursor + samplesPerChunk >= this.samples.length - 1;
      const sampleEnd = isLast ? this.samples.length - 1 : cursor + samplesPerChunk;

      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let minZ = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      let maxZ = Number.NEGATIVE_INFINITY;

      for (let i = cursor; i <= sampleEnd; i++) {
        const s = this.samples[i]!;
        if (s.x < minX) minX = s.x;
        if (s.surfaceY < minY) minY = s.surfaceY;
        if (s.z < minZ) minZ = s.z;
        if (s.x > maxX) maxX = s.x;
        if (s.surfaceY > maxY) maxY = s.surfaceY;
        if (s.z > maxZ) maxZ = s.z;
      }

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const radius =
        0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) +
        this.config.roadWidth +
        this.config.shoulderWidth;

      descriptors.push({
        index,
        startDistance: this.samples[cursor]!.distance,
        endDistance: this.samples[sampleEnd]!.distance,
        center: [cx, cy, cz],
        radius,
        sampleStart: cursor,
        sampleEnd,
      });

      cursor = sampleEnd;
      index++;
    }

    return descriptors;
  }

  private buildCheckpoints(configs: RoadNetworkConfig['checkpoints']): RoadCheckpoint[] {
    return configs.map((cp) => {
      const distance = clamp(cp.normalizedProgress, 0, 1) * this.totalLength;
      const sample = this.sampleAtDistance(distance);
      return {
        id: cp.id,
        name: cp.name,
        distance: sample.distance,
        position: [sample.x, sample.surfaceY, sample.z],
        elevationM: Math.round(sample.surfaceY),
        kind: cp.kind,
      };
    });
  }

  private buildSpatialGrid(): void {
    const pad = this.gridPadRadius;

    for (let i = 0; i < this.samples.length - 1; i++) {
      const a = this.samples[i]!;
      const b = this.samples[i + 1]!;
      const minCellX = Math.floor((Math.min(a.x, b.x) - pad) / GRID_CELL_SIZE);
      const maxCellX = Math.floor((Math.max(a.x, b.x) + pad) / GRID_CELL_SIZE);
      const minCellZ = Math.floor((Math.min(a.z, b.z) - pad) / GRID_CELL_SIZE);
      const maxCellZ = Math.floor((Math.max(a.z, b.z) + pad) / GRID_CELL_SIZE);

      for (let cz = minCellZ; cz <= maxCellZ; cz++) {
        for (let cx = minCellX; cx <= maxCellX; cx++) {
          const key = gridKey(cx, cz);
          let bucket = this.spatialGrid.get(key);
          if (!bucket) {
            bucket = [];
            this.spatialGrid.set(key, bucket);
          }
          bucket.push({ segIndex: i });
        }
      }
    }
  }

  public sampleAtDistance(distance: number): RoadSample {
    if (this.samples.length === 0) {
      throw new Error('RoadPath has no samples.');
    }
    const clampedD = clamp(distance, 0, this.totalLength);
    const exactIdx = clampedD / Math.max(1e-5, this.sampleStep);
    const i0 = clamp(Math.floor(exactIdx), 0, this.samples.length - 1);
    const i1 = Math.min(this.samples.length - 1, i0 + 1);
    if (i0 === i1) {
      return this.samples[i0]!;
    }

    const a = this.samples[i0]!;
    const b = this.samples[i1]!;
    const span = Math.max(1e-6, b.distance - a.distance);
    const t = clamp((clampedD - a.distance) / span, 0, 1);

    const tx = lerp(a.tx, b.tx, t);
    const ty = lerp(a.ty, b.ty, t);
    const tz = lerp(a.tz, b.tz, t);
    const tLen = Math.max(1e-6, Math.hypot(tx, ty, tz));
    const ntx = tx / tLen;
    const nty = ty / tLen;
    const ntz = tz / tLen;

    const rLen = Math.max(1e-6, Math.hypot(-ntz, ntx));
    const rx = -ntz / rLen;
    const rz = ntx / rLen;

    const nx = lerp(a.nx, b.nx, t);
    const ny = lerp(a.ny, b.ny, t);
    const nz = lerp(a.nz, b.nz, t);
    const nLen = Math.max(1e-6, Math.hypot(nx, ny, nz));

    const y = lerp(a.y, b.y, t);
    return {
      distance: clampedD,
      x: lerp(a.x, b.x, t),
      y,
      z: lerp(a.z, b.z, t),
      surfaceY: y + this.config.surfaceOffsetY,
      tx: ntx,
      ty: nty,
      tz: ntz,
      rx,
      ry: 0,
      rz,
      nx: nx / nLen,
      ny: ny / nLen,
      nz: nz / nLen,
      width: lerp(a.width, b.width, t),
      slopeRad: lerp(a.slopeRad, b.slopeRad, t),
      slopeGrade: lerp(a.slopeGrade, b.slopeGrade, t),
      curvature: lerp(a.curvature, b.curvature, t),
      isCurve: t < 0.5 ? a.isCurve : b.isCurve,
      isHairpin: t < 0.5 ? a.isHairpin : b.isHairpin,
      segmentIndex: i0,
    };
  }

  public findNearest(
    x: number,
    z: number,
    maxSearchDist = Number.POSITIVE_INFINITY,
  ): RoadNearestQueryResult | null {
    const useGrid = Number.isFinite(maxSearchDist) && maxSearchDist <= this.gridPadRadius;
    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestSegIdx = -1;
    let bestT = 0;

    if (useGrid) {
      const cx = Math.floor(x / GRID_CELL_SIZE);
      const cz = Math.floor(z / GRID_CELL_SIZE);
      const bucket = this.spatialGrid.get(gridKey(cx, cz));
      if (!bucket || bucket.length === 0) {
        return null;
      }

      const maxDistSq = maxSearchDist * maxSearchDist;
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k]!.segIndex;
        const a = this.samples[i]!;
        const b = this.samples[i + 1]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-6 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1) : 0;
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dSq < bestDistSq && dSq <= maxDistSq) {
          bestDistSq = dSq;
          bestSegIdx = i;
          bestT = t;
        }
      }
    } else {
      for (let i = 0; i < this.samples.length - 1; i++) {
        const a = this.samples[i]!;
        const b = this.samples[i + 1]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-6 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1) : 0;
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSegIdx = i;
          bestT = t;
        }
      }
    }

    if (bestSegIdx < 0) return null;

    const a = this.samples[bestSegIdx]!;
    const b = this.samples[bestSegIdx + 1]!;
    const distAt = lerp(a.distance, b.distance, bestT);
    const sample = this.sampleAtDistance(distAt);

    // Signed lateral offset relative to right vector
    const offX = x - sample.x;
    const offZ = z - sample.z;
    const lateralOffset = offX * sample.rx + offZ * sample.rz;

    return {
      distance: distAt,
      lateralOffset,
      absLateralDist: Math.sqrt(bestDistSq),
      x: sample.x,
      y: sample.y,
      surfaceY: sample.surfaceY,
      z: sample.z,
      segmentIndex: bestSegIdx,
      sample,
    };
  }

  public validateRoute(): RoadRouteValidation {
    const errors: string[] = [];
    let maxGrade = 0;

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i]!;
      const g = Math.abs(s.slopeGrade) * 100;
      if (g > maxGrade) maxGrade = g;
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z)) {
        errors.push(`Non-finite road sample at index ${i}`);
      }
    }

    // Check minimum horizontal clearance between non-adjacent parts of the road (|Δd| >= 180 m)
    let minNonAdjacentSpacingM = Number.POSITIVE_INFINITY;
    const minArcGap = 180;
    for (let i = 0; i < this.samples.length; i++) {
      const a = this.samples[i]!;
      for (let j = i + 1; j < this.samples.length; j++) {
        const b = this.samples[j]!;
        if (b.distance - a.distance < minArcGap) continue;
        const horizDist = Math.hypot(b.x - a.x, b.z - a.z);
        if (horizDist < minNonAdjacentSpacingM) {
          minNonAdjacentSpacingM = horizDist;
        }
      }
    }

    if (this.totalLength < 5500) {
      errors.push(`Route too short (${this.totalLength.toFixed(0)} m < 5500 m)`);
    }
    if (maxGrade > 14.5) {
      errors.push(`Max road grade ${maxGrade.toFixed(1)}% exceeds 14.5% limit`);
    }
    if (minNonAdjacentSpacingM < 28) {
      errors.push(
        `Road passes too close to itself (${minNonAdjacentSpacingM.toFixed(1)} m < 28 m)`,
      );
    }

    return {
      valid: errors.length === 0,
      totalLengthM: this.totalLength,
      maxGradePercent: Number(maxGrade.toFixed(2)),
      hairpinCount: this.hairpins.length,
      minNonAdjacentSpacingM: Number(minNonAdjacentSpacingM.toFixed(2)),
      errors,
    };
  }
}
