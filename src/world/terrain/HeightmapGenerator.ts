import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { clamp, lerp } from '@utils/math';
import {
  getDefaultRoadIntegration,
  type RoadTerrainIntegration,
} from '@world/roads/RoadTerrainIntegration';
import type { RoadPath } from '@world/roads/RoadPath';
import type {
  RoadCorridorPoint,
  SurfaceType,
  TerrainAnchorZone,
  TerrainChunkGeometryData,
  TerrainWorldConfig,
} from './TerrainTypes';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

interface CorridorSegment {
  ax: number;
  az: number;
  ae: number;
  bx: number;
  bz: number;
  be: number;
  dx: number;
  dz: number;
  lenSq: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export class HeightmapGenerator {
  public readonly config: TerrainWorldConfig;

  private readonly warpXNoise: NoiseFunction2D;
  private readonly warpZNoise: NoiseFunction2D;
  private readonly continentNoise: NoiseFunction2D;
  private readonly hillNoise: NoiseFunction2D;
  private readonly ridgeNoise: NoiseFunction2D;
  private readonly valleyNoise: NoiseFunction2D;
  private readonly gullyNoise: NoiseFunction2D;
  private readonly detailNoise: NoiseFunction2D;
  private readonly surfaceNoise: NoiseFunction2D;
  private readonly corridorSegments: CorridorSegment[];
  private readonly roadIntegration: RoadTerrainIntegration | null;

  constructor(
    config: TerrainWorldConfig,
    roadIntegration: RoadTerrainIntegration | null = getDefaultRoadIntegration(),
  ) {
    this.config = config;
    this.roadIntegration = roadIntegration;

    this.warpXNoise = createNoise2D(mulberry32(config.seed + 11));
    this.warpZNoise = createNoise2D(mulberry32(config.seed + 23));
    this.continentNoise = createNoise2D(mulberry32(config.seed + 37));
    this.hillNoise = createNoise2D(mulberry32(config.seed + 43));
    this.ridgeNoise = createNoise2D(mulberry32(config.seed + 53));
    this.valleyNoise = createNoise2D(mulberry32(config.seed + 71));
    this.gullyNoise = createNoise2D(mulberry32(config.seed + 97));
    this.detailNoise = createNoise2D(mulberry32(config.seed + 113));
    this.surfaceNoise = createNoise2D(mulberry32(config.seed + 131));

    this.corridorSegments = this.buildCorridorSegments(config.corridorPoints);
  }

  public getRoadPath(): RoadPath | null {
    return this.roadIntegration?.roadPath ?? null;
  }

  private buildCorridorSegments(points: RoadCorridorPoint[]): CorridorSegment[] {
    if (points.length < 2) return [];

    const samples: RoadCorridorPoint[] = [];
    const subdivisionsPerSpan = 16;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)]!;
      const p1 = points[i]!;
      const p2 = points[i + 1]!;
      const p3 = points[Math.min(points.length - 1, i + 2)]!;

      const count = i === points.length - 2 ? subdivisionsPerSpan + 1 : subdivisionsPerSpan;
      for (let s = 0; s < count; s++) {
        const t = s / subdivisionsPerSpan;
        const t2 = t * t;
        const t3 = t2 * t;

        const x =
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const z =
          0.5 *
          (2 * p1.z +
            (-p0.z + p2.z) * t +
            (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
            (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
        const elevation =
          0.5 *
          (2 * p1.elevation +
            (-p0.elevation + p2.elevation) * t +
            (2 * p0.elevation - 5 * p1.elevation + 4 * p2.elevation - p3.elevation) * t2 +
            (-p0.elevation + 3 * p1.elevation - 3 * p2.elevation + p3.elevation) * t3);

        samples.push({ x, z, elevation });
      }
    }

    const pad = this.config.corridorHalfWidth + 12;
    const segments: CorridorSegment[] = [];
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i]!;
      const b = samples[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      segments.push({
        ax: a.x,
        az: a.z,
        ae: a.elevation,
        bx: b.x,
        bz: b.z,
        be: b.elevation,
        dx,
        dz,
        lenSq: dx * dx + dz * dz,
        minX: Math.min(a.x, b.x) - pad,
        maxX: Math.max(a.x, b.x) + pad,
        minZ: Math.min(a.z, b.z) - pad,
        maxZ: Math.max(a.z, b.z) + pad,
      });
    }
    return segments;
  }

  private fbm(
    noise: NoiseFunction2D,
    x: number,
    z: number,
    baseFreq: number,
    octaves: number,
  ): number {
    let amp = 0.5;
    let freq = baseFreq;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.02;
    }
    return norm > 0 ? sum / norm : 0;
  }

  private ridgedMultifractal(x: number, z: number, baseFreq: number, octaves: number): number {
    let freq = baseFreq;
    let amp = 0.52;
    let weight = 1.0;
    let sum = 0;
    let norm = 0;

    for (let i = 0; i < octaves; i++) {
      const n = this.ridgeNoise(x * freq, z * freq);
      // Exponent 1.65 produces crisp natural ridgelines without needle-like vertical spikes
      let signal = Math.pow(1.0 - Math.abs(n), 1.65);
      signal = signal * weight;
      weight = clamp(signal * 1.65, 0.16, 1.0);
      sum += signal * amp;
      norm += amp;
      amp *= 0.48;
      freq *= 2.06;
    }

    return norm > 0 ? sum / norm : 0;
  }

  private queryCorridorInfo(x: number, z: number): { dist: number; elevation: number } {
    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestElevation = 0;
    const maxCheckDist =
      this.config.corridorHalfWidth + Math.max(8, this.config.corridorBlendWidth);
    const maxCheckDistSq = maxCheckDist * maxCheckDist;

    for (let i = 0; i < this.corridorSegments.length; i++) {
      const seg = this.corridorSegments[i]!;
      if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) {
        continue;
      }
      const vx = x - seg.ax;
      const vz = z - seg.az;
      const t = seg.lenSq > 1e-6 ? clamp((vx * seg.dx + vz * seg.dz) / seg.lenSq, 0, 1) : 0;
      const px = seg.ax + seg.dx * t;
      const pz = seg.az + seg.dz * t;
      const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);

      if (distSq < bestDistSq && distSq <= maxCheckDistSq) {
        bestDistSq = distSq;
        bestElevation = lerp(seg.ae, seg.be, t);
      }
    }

    return {
      dist:
        bestDistSq < Number.POSITIVE_INFINITY ? Math.sqrt(bestDistSq) : Number.POSITIVE_INFINITY,
      elevation: bestElevation,
    };
  }

  private applyAnchorZone(
    currentHeight: number,
    x: number,
    z: number,
    zone: TerrainAnchorZone,
  ): number {
    const dx = x - zone.x;
    const dz = z - zone.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist >= zone.blendRadius) return currentHeight;
    if (dist <= zone.flatRadius) return zone.targetElevation;

    const blend = smootherstep(zone.flatRadius, zone.blendRadius, dist);
    return lerp(zone.targetElevation, currentHeight, blend);
  }

  /**
   * Computes a broad, natural, sweeping Himalayan valley basin passing through Base Camp (0, 0)
   * and opening northward (-Z) so the player spawns facing open rolling meadows & distant snow peaks
   * rather than trapped inside steep canyon walls.
   */
  private computeMainValleyMask(x: number, z: number): number {
    // Organic curving valley centerline along Z
    const curveX =
      Math.sin(z * 0.00145) * 185 -
      smoothstep(-250, -1400, z) * 140 +
      this.valleyNoise(z * 0.0006, 17.0) * 95;

    const lateralDist = Math.abs(x - curveX);
    // Valley widens gently northward (-Z) to reveal layered distant mountain peaks
    const halfWidth = 230 + smoothstep(100, -1200, z) * 160;
    const flankRiseWidth = 540;

    // 0 inside valley floor, smoothly rising to 1 in the surrounding foothills & ranges
    const valleyCross = smootherstep(halfWidth * 0.55, halfWidth + flankRiseWidth, lateralDist);
    // Gently close south behind spawn (+Z > 320m) and far north beyond z < -1500m
    const northRise = smootherstep(-1150, -1900, z);
    const southRise = smootherstep(240, 820, z);

    return clamp(Math.max(valleyCross, Math.max(northRise, southRise * 0.85)), 0, 1);
  }

  public sampleHeight(x: number, z: number): number {
    const { noise, minElevation, maxElevation, worldSize, baseCamp } = this.config;

    // 1. Domain warping for irregular, non-repetitive mountain ridges
    const wx = x + this.fbm(this.warpXNoise, x, z, noise.warpFrequency, 2) * noise.warpStrength;
    const wz = z + this.fbm(this.warpZNoise, x, z, noise.warpFrequency, 2) * noise.warpStrength;

    // 2. Continental foothills & rolling rounded hill formations
    const continentRaw = this.fbm(this.continentNoise, wx, wz, noise.continentFrequency, 3);
    const continent01 = clamp(continentRaw * 0.5 + 0.5, 0, 1);
    const rollingHills =
      (this.fbm(this.hillNoise, wx, wz, noise.continentFrequency * 2.1, 3) * 0.5 + 0.5) * 92;
    const baseMassif = Math.pow(continent01, 1.15) * noise.continentAmplitude + rollingHills;

    // Interconnected drainage valleys between mountain massifs
    const valleyRaw = Math.abs(this.fbm(this.valleyNoise, wx, wz, noise.valleyFrequency, 3));
    const valleyCarve = smoothstep(0.05, 0.52, valleyRaw);

    // 3. Weighted ridged multifractal mountain ranges (sweeping foothills -> tall alpine peaks)
    const ridge = this.ridgedMultifractal(wx, wz, noise.ridgeFrequency, noise.ridgeOctaves);
    const mountainFactor = smoothstep(0.15, 0.78, continent01 * 0.65 + valleyCarve * 0.42);
    const peaks = ridge * noise.ridgeAmplitude * (0.25 + 0.75 * mountainFactor);

    // 4. Erosion-inspired gullies + subtle surface micro-variation
    const gullySignal = Math.abs(
      this.gullyNoise(wx * noise.gullyFrequency, wz * noise.gullyFrequency),
    );
    const gullyCarve =
      (1.0 - smoothstep(0.0, 0.48, gullySignal)) * noise.gullyAmplitude * mountainFactor;

    const detail =
      this.fbm(this.detailNoise, x, z, noise.detailFrequency, 3) * noise.detailAmplitude;

    let mountainHeight =
      52 + baseMassif + peaks - (1.0 - valleyCarve) * noise.valleyDepth - gullyCarve + detail;

    // 5. Outer Himalayan massif framing near the 4km boundary
    const halfWorld = worldSize * 0.5;
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    if (edgeDist > halfWorld - 520) {
      const rimT = smootherstep(halfWorld - 520, halfWorld, edgeDist);
      const rimRidge = (this.ridgeNoise(x * 0.00075, z * 0.00075) * 0.5 + 0.5) * 210;
      mountainHeight = lerp(mountainHeight, Math.max(mountainHeight, 340 + rimRidge), rimT * 0.72);
    }

    // 6. Sweep broad open alpine valley through Base Camp -> gradual foothills -> peaks
    const valleyMask = this.computeMainValleyMask(x, z);
    const gentleFloorUndulation =
      baseCamp.targetElevation - 4 + this.fbm(this.hillNoise, x, z, 0.0011, 2) * 14 + detail * 0.35;
    let h = lerp(gentleFloorUndulation, mountainHeight, valleyMask);

    // 7. Smooth plateau blending for Base Camp (start) and High Alpine Shoulder (summit)
    h = this.applyAnchorZone(h, x, z, this.config.baseCamp);
    h = this.applyAnchorZone(h, x, z, this.config.summit);

    // 8. Phase 03 unified cut/fill/shoulder/embankment grading for the mountain road corridor
    if (this.roadIntegration) {
      h = this.roadIntegration.applyRoadToHeight(x, z, h).height;
    }

    return clamp(h, minElevation, maxElevation);
  }

  public sampleNormal(x: number, z: number, eps = 1.5): [number, number, number] {
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hD = this.sampleHeight(x, z - eps);
    const hU = this.sampleHeight(x, z + eps);

    const dx = (hR - hL) / (2 * eps);
    const dz = (hU - hD) / (2 * eps);

    const nx = -dx;
    const ny = 1.0;
    const nz = -dz;
    const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    return [nx * invLen, ny * invLen, nz * invLen];
  }

  public sampleSlopeDeg(x: number, z: number): number {
    const [, ny] = this.sampleNormal(x, z);
    return (Math.acos(clamp(ny, 0, 1)) * 180) / Math.PI;
  }

  public classifySurface(x: number, z: number, height?: number, slopeDeg?: number): SurfaceType {
    if (this.roadIntegration) {
      const nearestRoad = this.roadIntegration.roadPath.findNearest(
        x,
        z,
        this.roadIntegration.flatHalfWidth + 6.0,
      );
      if (nearestRoad) {
        if (nearestRoad.absLateralDist <= this.roadIntegration.flatHalfWidth) {
          return 'corridor';
        }
        if (nearestRoad.absLateralDist <= this.roadIntegration.flatHalfWidth + 5.5) {
          return 'dirt';
        }
      }
    }

    const corridor = this.queryCorridorInfo(x, z);
    if (corridor.dist <= this.config.corridorHalfWidth) {
      return 'corridor';
    }

    const h = height ?? this.sampleHeight(x, z);
    const slope = slopeDeg ?? this.sampleSlopeDeg(x, z);
    const variation = this.surfaceNoise(x * 0.008, z * 0.008) * 18;

    if (h + variation > 455 && slope < 36) {
      return 'snow';
    }
    if (slope > 28) {
      return 'rock';
    }
    if (slope > 18 || h + variation > 310) {
      return 'dirt';
    }
    if (h + variation > 185 || slope > 11) {
      return 'dry_grass';
    }
    if (variation < -7) {
      return 'soil';
    }
    return 'grass';
  }

  public buildChunkMeshData(
    chunkX: number,
    chunkZ: number,
    lodLevel: number,
    segments: number,
    skirtDepth: number,
    collisionSegments: number,
  ): TerrainChunkGeometryData {
    const chunkSize = this.config.chunkSize;
    const originX = chunkX * chunkSize;
    const originZ = chunkZ * chunkSize;

    const dim = segments + 1;
    const gridVertexCount = dim * dim;
    const skirtEdgeVertices = dim * 4;
    const totalVertices = gridVertexCount + skirtEdgeVertices;

    const positions = new Float32Array(totalVertices * 3);
    const normals = new Float32Array(totalVertices * 3);
    const uvs = new Float32Array(totalVertices * 2);

    const gridIndicesCount = segments * segments * 6;
    const skirtIndicesCount = segments * 4 * 6;
    const indices = new Uint32Array(gridIndicesCount + skirtIndicesCount);

    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    const uvRepeatPerChunk = 16;

    for (let iz = 0; iz < dim; iz++) {
      const tz = iz / segments;
      const localZ = (tz - 0.5) * chunkSize;
      const worldZ = originZ + localZ;

      for (let ix = 0; ix < dim; ix++) {
        const tx = ix / segments;
        const localX = (tx - 0.5) * chunkSize;
        const worldX = originX + localX;

        const y = this.sampleHeight(worldX, worldZ);
        const [nx, ny, nz] = this.sampleNormal(worldX, worldZ);

        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        const vIdx = iz * dim + ix;
        const p3 = vIdx * 3;
        positions[p3] = localX;
        positions[p3 + 1] = y;
        positions[p3 + 2] = localZ;

        normals[p3] = nx;
        normals[p3 + 1] = ny;
        normals[p3 + 2] = nz;

        const u2 = vIdx * 2;
        uvs[u2] = tx * uvRepeatPerChunk;
        uvs[u2 + 1] = tz * uvRepeatPerChunk;
      }
    }

    let ptr = 0;
    for (let iz = 0; iz < segments; iz++) {
      for (let ix = 0; ix < segments; ix++) {
        const a = iz * dim + ix;
        const b = a + 1;
        const c = (iz + 1) * dim + ix;
        const d = c + 1;

        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;

        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    let skirtVertexCursor = gridVertexCount;

    const appendSkirtEdge = (getTopIndex: (k: number) => number, flipWinding: boolean): void => {
      const skirtStart = skirtVertexCursor;
      for (let k = 0; k < dim; k++) {
        const topIdx = getTopIndex(k);
        const tp = topIdx * 3;
        const tu = topIdx * 2;

        const sp = skirtVertexCursor * 3;
        const su = skirtVertexCursor * 2;
        positions[sp] = positions[tp]!;
        positions[sp + 1] = positions[tp + 1]! - skirtDepth;
        positions[sp + 2] = positions[tp + 2]!;

        normals[sp] = normals[tp]!;
        normals[sp + 1] = normals[tp + 1]!;
        normals[sp + 2] = normals[tp + 2]!;

        uvs[su] = uvs[tu]!;
        uvs[su + 1] = uvs[tu + 1]!;
        skirtVertexCursor++;
      }

      for (let k = 0; k < segments; k++) {
        const t0 = getTopIndex(k);
        const t1 = getTopIndex(k + 1);
        const b0 = skirtStart + k;
        const b1 = skirtStart + k + 1;

        if (!flipWinding) {
          indices[ptr++] = t0;
          indices[ptr++] = b0;
          indices[ptr++] = t1;
          indices[ptr++] = t1;
          indices[ptr++] = b0;
          indices[ptr++] = b1;
        } else {
          indices[ptr++] = t0;
          indices[ptr++] = t1;
          indices[ptr++] = b0;
          indices[ptr++] = t1;
          indices[ptr++] = b1;
          indices[ptr++] = b0;
        }
      }
    };

    appendSkirtEdge((k) => k, true);
    appendSkirtEdge((k) => segments * dim + k, false);
    appendSkirtEdge((k) => k * dim, false);
    appendSkirtEdge((k) => k * dim + segments, true);

    const collDim = collisionSegments + 1;
    const collisionHeights = new Float32Array(collDim * collDim);
    for (let ix = 0; ix < collDim; ix++) {
      const localX = (ix / collisionSegments - 0.5) * chunkSize;
      const worldX = originX + localX;
      for (let iz = 0; iz < collDim; iz++) {
        const localZ = (iz / collisionSegments - 0.5) * chunkSize;
        const worldZ = originZ + localZ;
        collisionHeights[ix * collDim + iz] = this.sampleHeight(worldX, worldZ);
      }
    }

    return {
      chunkX,
      chunkZ,
      lodLevel,
      segments,
      positions,
      normals,
      uvs,
      indices,
      collisionSegments,
      collisionHeights,
      minY: minY - skirtDepth,
      maxY,
    };
  }
}
