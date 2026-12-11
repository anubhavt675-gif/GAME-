import RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from '@core/EventBus';

export function packCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export class CollisionManager {
  private eventQueue: RAPIER.EventQueue | null = null;
  private readonly colliderTags = new Map<number, string>();
  private readonly eventBus: EventBus | null;
  private totalCollisions = 0;

  constructor(eventBus: EventBus | null = null) {
    this.eventBus = eventBus;
  }

  public init(): void {
    if (!this.eventQueue) {
      this.eventQueue = new RAPIER.EventQueue(true);
    }
  }

  public getEventQueue(): RAPIER.EventQueue | null {
    return this.eventQueue;
  }

  public registerCollider(handle: number, tag: string): void {
    this.colliderTags.set(handle, tag);
  }

  public unregisterCollider(handle: number): void {
    this.colliderTags.delete(handle);
  }

  public getTag(handle: number): string {
    return this.colliderTags.get(handle) ?? `collider-${handle}`;
  }

  public getTotalCollisions(): number {
    return this.totalCollisions;
  }

  public drainEvents(): void {
    if (!this.eventQueue) return;

    this.eventQueue.drainCollisionEvents((handleA, handleB, started) => {
      if (started) {
        this.totalCollisions++;
      }
      this.eventBus?.emit('physics:collision', {
        handleA,
        handleB,
        tagA: this.getTag(handleA),
        tagB: this.getTag(handleB),
        started,
      });
    });
  }

  public dispose(): void {
    if (this.eventQueue) {
      this.eventQueue.free();
      this.eventQueue = null;
    }
    this.colliderTags.clear();
    this.totalCollisions = 0;
  }
}
