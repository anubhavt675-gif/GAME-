export interface ObjectPoolOptions<T> {
  factory: () => T;
  reset?: (item: T) => void;
  initialSize?: number;
  maxSize?: number;
}

export interface ObjectPoolStats {
  activeCount: number;
  availableCount: number;
  totalCreated: number;
}

export class ObjectPool<T> {
  private readonly available: T[] = [];
  private readonly factory: () => T;
  private readonly reset?: (item: T) => void;
  private readonly maxSize: number;

  private activeCount = 0;
  private totalCreated = 0;

  constructor(options: ObjectPoolOptions<T>) {
    this.factory = options.factory;
    this.reset = options.reset;
    this.maxSize = options.maxSize ?? 256;

    if (options.initialSize && options.initialSize > 0) {
      this.prewarm(options.initialSize);
    }
  }

  public prewarm(count: number): void {
    const target = Math.min(count, this.maxSize);
    while (this.available.length < target) {
      this.available.push(this.createInstance());
    }
  }

  public acquire(): T {
    const item = this.available.length > 0 ? (this.available.pop() as T) : this.createInstance();
    this.activeCount++;
    return item;
  }

  public release(item: T): void {
    if (this.activeCount > 0) {
      this.activeCount--;
    }
    this.reset?.(item);
    if (this.available.length < this.maxSize) {
      this.available.push(item);
    }
  }

  public clear(): void {
    this.available.length = 0;
    this.activeCount = 0;
  }

  public getStats(): ObjectPoolStats {
    return {
      activeCount: this.activeCount,
      availableCount: this.available.length,
      totalCreated: this.totalCreated,
    };
  }

  private createInstance(): T {
    this.totalCreated++;
    return this.factory();
  }
}
