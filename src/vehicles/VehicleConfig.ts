export interface VehicleSpec {
  id: string;
  name: string;
  width: number;
  height: number;
  colliderHeight?: number;
  visualOffsetY?: number;
  length: number;
  massKg: number;
  maxForwardSpeedMs: number;
  maxReverseSpeedMs: number;
  acceleration: number;
  reverseAcceleration: number;
  brakeDecel: number;
  steeringRateRad: number;
  wheelRadius: number;
  spawnPosition: [number, number, number];
  spawnYawRad?: number;
}

export const TEMP_TEST_TRUCK_CONFIG: VehicleSpec = {
  id: 'temp-box-truck',
  name: 'Phase 01 Test Chassis',
  width: 2.3,
  height: 1.5,
  length: 5.2,
  massKg: 2200,
  maxForwardSpeedMs: 20, // 72 km/h
  maxReverseSpeedMs: 8, // ~28.8 km/h
  acceleration: 10.5,
  reverseAcceleration: 7.0,
  brakeDecel: 18.0,
  steeringRateRad: 1.35,
  wheelRadius: 0.45,
  spawnPosition: [0, 1.0, 6],
};
