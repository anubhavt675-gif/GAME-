export const CollisionGroup = {
  GROUND: 1 << 0,
  VEHICLE: 1 << 1,
  STATIC_PROP: 1 << 2,
  DYNAMIC_PROP: 1 << 3,
  TRIGGER: 1 << 4,
  TRAFFIC: 1 << 5,
  ALL: 0xffff,
} as const;

export type CollisionGroupFlag = (typeof CollisionGroup)[keyof typeof CollisionGroup];

export type PhysicsStatus = 'uninitialized' | 'initializing' | 'ready' | 'paused' | 'error';

export interface CollisionEventPayload {
  handleA: number;
  handleB: number;
  tagA: string;
  tagB: string;
  started: boolean;
}
