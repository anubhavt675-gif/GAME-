import * as Comlink from 'comlink';
import type { TerrainChunkRequest, TerrainChunkResult } from '@/types/world';
import { HeightmapGenerator } from '@world/terrain/HeightmapGenerator';
import { DEFAULT_TERRAIN_CONFIG } from '@world/terrain/TerrainConfig';
import type {
  TerrainChunkGeometryData,
  TerrainChunkJobRequest,
  TerrainWorldConfig,
} from '@world/terrain/TerrainTypes';
import type { TerrainWorkerApi } from './TerrainWorker';

interface WorkerSlot {
  worker: Worker;
  proxy: Comlink.Remote<TerrainWorkerApi>;
  busy: boolean;
}

interface QueuedChunkJob {
  key: string;
  request: TerrainChunkJobRequest;
  priority: number;
  resolve: (data: TerrainChunkGeometryData) => void;
  reject: (reason: unknown) => void;
}

export class TerrainWorkerClient {
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: QueuedChunkJob[] = [];
  private readonly inflightKeys = new Set<string>();

  private ready = false;
  private disposed = false;
  private maxConcurrentJobs = 2;
  private fallbackGenerator = new HeightmapGenerator(DEFAULT_TERRAIN_CONFIG);

  public async init(
    config: TerrainWorldConfig = DEFAULT_TERRAIN_CONFIG,
    maxConcurrentJobs = 2,
  ): Promise<boolean> {
    this.disposed = false;
    this.fallbackGenerator = new HeightmapGenerator(config);
    this.maxConcurrentJobs = Math.max(1, Math.min(3, maxConcurrentJobs));

    if (typeof Worker === 'undefined') {
      this.ready = false;
      return false;
    }

    if (this.slots.length > 0) {
      await this.reconfigure(config);
      return this.ready;
    }

    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    const poolSize = Math.max(1, Math.min(3, Math.floor(cores / 2)));

    try {
      for (let i = 0; i < poolSize; i++) {
        const worker = new Worker(new URL('./TerrainWorker.ts', import.meta.url), {
          type: 'module',
        });
        const proxy = Comlink.wrap<TerrainWorkerApi>(worker);
        this.slots.push({ worker, proxy, busy: false });
      }

      await Promise.all(
        this.slots.map(async (slot) => {
          const ack = await slot.proxy.ping();
          if (!ack.ok) {
            throw new Error('Terrain worker failed ping.');
          }
          await slot.proxy.configure(config);
        }),
      );

      this.ready = true;
      return true;
    } catch (error) {
      console.warn(
        '[TerrainWorkerClient] Web Worker pool init failed, using main-thread fallback:',
        error,
      );
      this.disposeWorkersOnly();
      this.ready = false;
      return false;
    }
  }

  public setMaxConcurrentJobs(count: number): void {
    this.maxConcurrentJobs = Math.max(1, Math.min(3, count));
    this.pumpQueue();
  }

  public async reconfigure(config: TerrainWorldConfig): Promise<void> {
    this.fallbackGenerator = new HeightmapGenerator(config);
    if (!this.ready) return;
    await Promise.all(this.slots.map((slot) => slot.proxy.configure(config)));
  }

  public isReady(): boolean {
    return this.ready;
  }

  public getPendingJobCount(): number {
    return this.queue.length + this.inflightKeys.size;
  }

  public hasJob(key: string): boolean {
    if (this.inflightKeys.has(key)) return true;
    return this.queue.some((j) => j.key === key);
  }

  public cancelQueuedExcept(validKeys: Set<string>): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i];
      if (job && !validKeys.has(job.key)) {
        this.queue.splice(i, 1);
        job.reject(new Error('Chunk job cancelled (out of range).'));
      }
    }
  }

  public requestTerrainChunk(
    key: string,
    request: TerrainChunkJobRequest,
    priority: number,
  ): Promise<TerrainChunkGeometryData> {
    if (this.disposed) {
      return Promise.reject(new Error('TerrainWorkerClient is disposed.'));
    }

    if (!this.ready || this.slots.length === 0) {
      return Promise.resolve(
        this.fallbackGenerator.buildChunkMeshData(
          request.chunkX,
          request.chunkZ,
          request.lodLevel,
          request.segments,
          request.skirtDepth,
          request.collisionSegments,
        ),
      );
    }

    return new Promise<TerrainChunkGeometryData>((resolve, reject) => {
      this.queue.push({ key, request, priority, resolve, reject });
      this.queue.sort((a, b) => a.priority - b.priority);
      this.pumpQueue();
    });
  }

  public async generateHeightChunk(request: TerrainChunkRequest): Promise<TerrainChunkResult> {
    const first = this.slots[0];
    if (!first || !this.ready) {
      throw new Error('TerrainWorkerClient is not initialized.');
    }
    return first.proxy.generateHeightChunk(request);
  }

  private pumpQueue(): void {
    if (this.disposed || !this.ready) return;

    const busyCount = this.slots.filter((s) => s.busy).length;
    if (busyCount >= this.maxConcurrentJobs) return;

    while (this.queue.length > 0) {
      const currentBusy = this.slots.filter((s) => s.busy).length;
      if (currentBusy >= this.maxConcurrentJobs) break;

      const freeSlot = this.slots.find((s) => !s.busy);
      if (!freeSlot) break;

      const job = this.queue.shift();
      if (!job) break;

      freeSlot.busy = true;
      this.inflightKeys.add(job.key);

      freeSlot.proxy
        .generateTerrainChunk(job.request)
        .then((data) => {
          freeSlot.busy = false;
          this.inflightKeys.delete(job.key);
          job.resolve(data);
          this.pumpQueue();
        })
        .catch((err) => {
          freeSlot.busy = false;
          this.inflightKeys.delete(job.key);
          job.reject(err);
          this.pumpQueue();
        });
    }
  }

  private disposeWorkersOnly(): void {
    this.ready = false;
    for (const slot of this.slots) {
      slot.proxy[Comlink.releaseProxy]();
      slot.worker.terminate();
    }
    this.slots.length = 0;
  }

  public dispose(): void {
    this.disposed = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job?.reject(new Error('TerrainWorkerClient disposed.'));
    }
    this.inflightKeys.clear();
    this.disposeWorkersOnly();
  }
}
