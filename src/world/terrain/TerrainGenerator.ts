import { TerrainWorkerClient } from '@workers/TerrainWorkerClient';
import type {
  TerrainChunkGeometryData,
  TerrainChunkJobRequest,
  TerrainWorldConfig,
} from './TerrainTypes';

export class TerrainGenerator {
  private readonly workerClient = new TerrainWorkerClient();
  private config: TerrainWorldConfig;

  constructor(config: TerrainWorldConfig) {
    this.config = config;
  }

  public async init(maxConcurrentJobs: number): Promise<boolean> {
    return this.workerClient.init(this.config, maxConcurrentJobs);
  }

  public isWorkerReady(): boolean {
    return this.workerClient.isReady();
  }

  public setMaxConcurrentJobs(count: number): void {
    this.workerClient.setMaxConcurrentJobs(count);
  }

  public async reconfigure(config: TerrainWorldConfig): Promise<void> {
    this.config = config;
    await this.workerClient.reconfigure(config);
  }

  public getPendingJobCount(): number {
    return this.workerClient.getPendingJobCount();
  }

  public hasJob(key: string): boolean {
    return this.workerClient.hasJob(key);
  }

  public cancelQueuedExcept(validKeys: Set<string>): void {
    this.workerClient.cancelQueuedExcept(validKeys);
  }

  public generateChunk(
    key: string,
    request: TerrainChunkJobRequest,
    priority: number,
  ): Promise<TerrainChunkGeometryData> {
    return this.workerClient.requestTerrainChunk(key, request, priority);
  }

  public dispose(): void {
    this.workerClient.dispose();
  }
}
