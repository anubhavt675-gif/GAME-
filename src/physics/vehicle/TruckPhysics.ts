import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { InputState } from '@/types/input';
import { CollisionGroup } from '@/types/physics';
import { clamp } from '@utils/math';
import type { VehicleSpec } from '@vehicles/VehicleConfig';
import { packCollisionGroups } from '../CollisionManager';
import type { PhysicsWorld } from '../PhysicsWorld';
import type { IVehiclePhysics } from '../VehiclePhysics';
import { BrakingSystem } from './BrakingSystem';
import { CargoWeightSystem } from './CargoWeightSystem';
import { DamageSystem } from './DamageSystem';
import { EngineSimulation } from './EngineSimulation';
import { FuelSystem } from './FuelSystem';
import { SteeringSystem } from './SteeringSystem';
import { SuspensionSystem } from './SuspensionSystem';
import { TractionSystem } from './TractionSystem';
import { TransmissionSystem } from './TransmissionSystem';
import { VehicleTelemetry, type VehicleTelemetrySnapshot } from './VehicleTelemetry';
import {
  DEFAULT_DRIVING_OPTIONS,
  DEFAULT_TRUCK_PHYSICS_CONFIG,
  type CargoPresetId,
  type TruckDrivingOptions,
  type TruckPhysicsConfig,
  type TruckSurface,
} from './VehiclePhysicsConfig';
import { computeTyreForce, createTyreForceOutput } from './WheelPhysics';

export interface TruckPhysicsInit {
  config?: TruckPhysicsConfig;
  options?: Partial<TruckDrivingOptions>;
  /** Resolves the surface under heightfield terrain colliders. */
  surfaceResolver?: (x: number, z: number) => TruckSurface;
  autoStartEngine?: boolean;
}

const RAD_S_TO_RPM = 60 / (Math.PI * 2);
const SURFACE_TAG_PREFIX = 'surface:';
const GRAVITY = 9.81;

export interface TruckWheelVisualState {
  /** Vertical hub offset relative to the neutral pose (m, + = compressed / raised). */
  offsetY: number;
  grounded: boolean;
}

/**
 * Raycast-suspension heavy truck simulation on top of one Rapier dynamic body.
 * Wheels are rays (no per-wheel rigid bodies); tyre/suspension/drive forces are applied as impulses
 * at the contact points, so the visual truck mesh is never used for collision.
 */
export class TruckPhysics implements IVehiclePhysics {
  public readonly cfg: TruckPhysicsConfig;
  public readonly telemetry = new VehicleTelemetry();
  public readonly engine: EngineSimulation;
  public readonly transmission: TransmissionSystem;
  public readonly suspension: SuspensionSystem;
  public readonly steering: SteeringSystem;
  public readonly braking: BrakingSystem;
  public readonly traction: TractionSystem;
  public readonly cargo: CargoWeightSystem;
  public readonly fuel: FuelSystem;
  public readonly damage: DamageSystem;
  public readonly wheelVisuals: TruckWheelVisualState[] = [];

  private readonly physicsWorld: PhysicsWorld;
  private readonly world: RAPIER.World;
  private readonly spec: VehicleSpec;
  private readonly body: RAPIER.RigidBody;
  private readonly upperCollider: RAPIER.Collider;
  private options: TruckDrivingOptions;
  private readonly surfaceResolver: ((x: number, z: number) => TruckSurface) | null;

  private readonly rays: RAPIER.Ray[] = [];
  private readonly rayGroups = packCollisionGroups(CollisionGroup.VEHICLE, CollisionGroup.GROUND);
  private readonly wheelCount: number;
  private readonly attachLocal: THREE.Vector3[] = [];
  private readonly loadN: Float64Array;
  private readonly contactX: Float64Array;
  private readonly contactY: Float64Array;
  private readonly contactZ: Float64Array;
  private readonly normX: Float64Array;
  private readonly normY: Float64Array;
  private readonly normZ: Float64Array;
  private readonly velX: Float64Array;
  private readonly velY: Float64Array;
  private readonly velZ: Float64Array;
  private readonly wheelSurface: TruckSurface[] = [];
  private readonly wheelGrounded: boolean[] = [];
  private readonly surfaceCache = new Map<number, TruckSurface | null>();

  private readonly q = new THREE.Quaternion();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly attachWorld = new THREE.Vector3();
  private readonly wheelFwd = new THREE.Vector3();
  private readonly wheelLat = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly impulse = { x: 0, y: 0, z: 0 };
  private readonly point = { x: 0, y: 0, z: 0 };
  private readonly tyreOut = createTyreForceOutput();

  private signedSpeedMs = 0;
  private cachedVFwd = 0;
  private clutchRamp = 1;
  private prevVx = 0;
  private prevVy = 0;
  private prevVz = 0;
  private settleSteps = 0;
  private recoveryRequested = false;
  private lastBraking = false;
  private lastReversing = false;
  private lastSurface: TruckSurface = 'asphalt';
  private lastServiceBrake = 0;
  private lastSteerInput = 0;
  private gripMultiplier = 1;
  private upgradeEngineScale = 1;
  private upgradeBrakeScale = 1;
  private upgradeSuspScale = 1;

  private readonly wheelRpmForGear = (gear: number): number =>
    (Math.abs(this.cachedVFwd) / this.cfg.wheelRadiusM) *
    Math.abs(this.transmission.getRatioForGear(gear)) *
    RAD_S_TO_RPM;

  constructor(
    physicsWorld: PhysicsWorld,
    spec: VehicleSpec,
    visualGroup: THREE.Object3D,
    init: TruckPhysicsInit = {},
  ) {
    this.physicsWorld = physicsWorld;
    this.spec = spec;
    this.cfg = init.config ?? DEFAULT_TRUCK_PHYSICS_CONFIG;
    this.options = { ...DEFAULT_DRIVING_OPTIONS, ...(init.options ?? {}) };
    this.surfaceResolver = init.surfaceResolver ?? null;
    this.world = physicsWorld.getRawWorld();
    this.wheelCount = this.cfg.wheels.length;

    const created = physicsWorld.createDynamicBox({
      tag: 'vehicle',
      position: spec.spawnPosition,
      halfExtents: this.cfg.chassisHalfExtents,
      rotationEuler: [0, spec.spawnYawRad ?? 0, 0],
      massKg: 1,
      friction: 0.2,
      restitution: 0.02,
      linearDamping: this.cfg.linearDamping,
      angularDamping: this.cfg.angularDamping,
      membershipGroup: CollisionGroup.VEHICLE,
      filterMask: CollisionGroup.ALL,
      enableCollisionEvents: true,
      mesh: visualGroup,
    });
    this.body = created.body;
    this.body.setEnabledRotations(true, true, true, true);

    // Compound chassis: lightweight upper-cab/cargo box (zero density) on top of the lower frame box.
    const [ux, uy, uz] = this.cfg.upperHalfExtents;
    const upperDesc = RAPIER.ColliderDesc.cuboid(ux, uy, uz)
      .setTranslation(this.cfg.upperOffset[0], this.cfg.upperOffset[1], this.cfg.upperOffset[2])
      .setDensity(0)
      .setFriction(0.15)
      .setRestitution(0.02)
      .setCollisionGroups(packCollisionGroups(CollisionGroup.VEHICLE, CollisionGroup.ALL))
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.upperCollider = this.world.createCollider(upperDesc, this.body);
    this.physicsWorld.collisionManager.registerCollider(this.upperCollider.handle, 'vehicle');

    this.engine = new EngineSimulation(this.cfg.engine);
    this.transmission = new TransmissionSystem(this.cfg.transmission);
    this.transmission.setMode(this.options.transmission);
    this.suspension = new SuspensionSystem(this.cfg.suspension, this.cfg.emptyMassKg, this.wheelCount);
    this.steering = new SteeringSystem(this.cfg.steering);
    this.braking = new BrakingSystem(this.cfg.brakes);
    this.traction = new TractionSystem(this.cfg.maxAngularSpeed);
    this.traction.enabled = this.options.tractionAssist;
    this.cargo = new CargoWeightSystem(this.cfg);
    this.fuel = new FuelSystem(this.cfg.fuel);
    this.fuel.consumptionEnabled = this.options.fuelEnabled;
    this.damage = new DamageSystem(this.cfg.damage);
    this.damage.enabled = this.options.damageEnabled;

    this.loadN = new Float64Array(this.wheelCount);
    this.contactX = new Float64Array(this.wheelCount);
    this.contactY = new Float64Array(this.wheelCount);
    this.contactZ = new Float64Array(this.wheelCount);
    this.normX = new Float64Array(this.wheelCount);
    this.normY = new Float64Array(this.wheelCount);
    this.normZ = new Float64Array(this.wheelCount);
    this.velX = new Float64Array(this.wheelCount);
    this.velY = new Float64Array(this.wheelCount);
    this.velZ = new Float64Array(this.wheelCount);
    for (const wheel of this.cfg.wheels) {
      this.attachLocal.push(new THREE.Vector3(wheel.attach[0], wheel.attach[1], wheel.attach[2]));
      this.rays.push(new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
      this.wheelSurface.push('asphalt');
      this.wheelGrounded.push(false);
      this.wheelVisuals.push({ offsetY: 0, grounded: false });
    }

    this.applyMassProperties();
    if (init.autoStartEngine !== false && this.fuel.hasFuel()) {
      this.engine.start();
      this.engine.rpm = this.cfg.engine.idleRpm;
    }
    this.syncStaticTelemetry();
  }

  // ---------------------------------------------------------------- configuration

  public getOptions(): TruckDrivingOptions {
    return { ...this.options };
  }

  public setOptions(partial: Partial<TruckDrivingOptions>): void {
    this.options = { ...this.options, ...partial };
    this.transmission.setMode(this.options.transmission);
    this.traction.enabled = this.options.tractionAssist;
    this.fuel.consumptionEnabled = this.options.fuelEnabled;
    this.damage.enabled = this.options.damageEnabled;
  }

  public setGripMultiplier(multiplier: number): void {
    this.gripMultiplier = clamp(multiplier, 0.2, 1.2);
  }

  /**
   * Computes game-balanced traction reduction during rain & snowfall across road/offroad surfaces
   * without sudden physics impulses.
   */
  public setWeatherGripConditions(wetness01: number, snow01: number): void {
    const wet = clamp(wetness01, 0, 1);
    const snow = clamp(snow01, 0, 1);
    const wetPenalty = this.lastSurface === 'asphalt' ? wet * 0.20 : wet * 0.26;
    const snowPenalty = this.lastSurface === 'asphalt' ? snow * 0.36 : snow * 0.44;
    this.gripMultiplier = clamp(1.0 - Math.max(wetPenalty, snowPenalty), 0.50, 1.0);
  }

  public setCargoPreset(id: CargoPresetId): void {
    this.cargo.setPreset(id);
    this.cargo.resetCondition();
    this.applyMassProperties();
    this.telemetry.live.cargoPreset = this.cargo.getPreset().id;
    this.telemetry.live.cargoKg = this.cargo.getCargoMassKg();
    this.telemetry.live.totalMassKg = this.cargo.getTotalMassKg();
    this.telemetry.live.cargoConditionPct = this.cargo.getCargoConditionPct();
  }

  public getCargoPresetId(): CargoPresetId {
    return this.cargo.getPreset().id;
  }

  private applyMassProperties(): void {
    const mp = this.cargo.computeMassProperties();
    this.body.setAdditionalMassProperties(
      Math.max(1, mp.totalMassKg - 1),
      { x: mp.com[0], y: mp.com[1], z: mp.com[2] },
      { x: mp.inertia[0], y: mp.inertia[1], z: mp.inertia[2] },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
  }

  // ---------------------------------------------------------------- driver actions

  public toggleIgnition(): boolean {
    if (this.engine.running) {
      this.engine.stop();
      return false;
    }
    if (!this.fuel.hasFuel()) return false;
    this.engine.start();
    return true;
  }

  public startEngine(): boolean {
    if (this.engine.running) return true;
    if (!this.fuel.hasFuel()) return false;
    this.engine.start();
    return true;
  }

  public applyUpgrades(params: {
    engineLevel: number;
    brakesLevel: number;
    suspensionLevel: number;
    fuelTankLevel: number;
  }): void {
    this.upgradeEngineScale = 1 + Math.max(0, params.engineLevel) * 0.08;
    this.upgradeBrakeScale = 1 + Math.max(0, params.brakesLevel) * 0.1;
    this.upgradeSuspScale = 1 + Math.max(0, params.suspensionLevel) * 0.08;
    this.fuel.setCapacityScale(1 + Math.max(0, params.fuelTankLevel) * 0.2);
    this.syncStaticTelemetry();
  }

  public setFuelPercent(pct: number): void {
    const frac = clamp(pct / 100, 0.05, 1);
    this.fuel.setLiters(frac * this.fuel.getCapacity());
    this.telemetry.live.fuelLiters = this.fuel.liters;
    this.telemetry.live.fuelPct = this.fuel.getFraction() * 100;
    this.telemetry.live.fuelLow = this.fuel.isLow();
  }

  public setConditionPercent(pct: number): void {
    const clamped = clamp(pct, 10, 100);
    this.damage.vehiclePct = clamped;
    this.damage.enginePct = clamp(clamped + 4, 20, 100);
    this.engine.setDamageFactor(0.65 + (this.damage.enginePct / 100) * 0.35);
    this.telemetry.live.vehicleConditionPct = this.damage.vehiclePct;
    this.telemetry.live.engineConditionPct = this.damage.enginePct;
  }

  public shiftUp(): boolean {
    return this.transmission.shiftUp(this.cachedVFwd);
  }

  public shiftDown(): boolean {
    return this.transmission.shiftDown(this.cachedVFwd, this.wheelRpmForGear, this.cfg.engine.maxRpm);
  }

  public refuel(): void {
    this.fuel.refill();
    this.telemetry.live.fuelLiters = this.fuel.liters;
    this.telemetry.live.fuelPct = this.fuel.getFraction() * 100;
    this.telemetry.live.fuelLow = this.fuel.isLow();
  }

  public repair(): void {
    this.damage.repairAll();
    this.cargo.resetCondition();
    this.engine.setDamageFactor(1);
    this.telemetry.live.vehicleConditionPct = this.damage.vehiclePct;
    this.telemetry.live.engineConditionPct = this.damage.enginePct;
    this.telemetry.live.cargoConditionPct = this.cargo.getCargoConditionPct();
    this.telemetry.live.lastImpactMs = this.damage.lastImpactMs;
  }

  public consumeRecoveryRequest(): boolean {
    const r = this.recoveryRequested;
    this.recoveryRequested = false;
    return r;
  }

  public getTelemetry(): VehicleTelemetrySnapshot {
    return this.telemetry.snapshot();
  }

  public getBody(): RAPIER.RigidBody {
    return this.body;
  }

  public getGroundedWheelCount(): number {
    return this.telemetry.live.groundedWheels;
  }

  // ---------------------------------------------------------------- simulation step

  public fixedUpdate(dt: number, input: InputState): void {
    const cfg = this.cfg;
    const R = cfg.wheelRadiusM;
    this.body.wakeUp();

    const rot = this.body.rotation();
    const t = this.body.translation();
    const lv = this.body.linvel();
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    this.fwd.set(0, 0, -1).applyQuaternion(this.q);
    this.right.set(1, 0, 0).applyQuaternion(this.q);
    this.up.set(0, 1, 0).applyQuaternion(this.q);
    this.vel.set(lv.x, lv.y, lv.z);

    const finite =
      Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.z) && Number.isFinite(lv.x);
    if (!finite) {
      this.recoveryRequested = true;
      return;
    }

    const vFwd = this.vel.dot(this.fwd);
    this.cachedVFwd = vFwd;
    this.signedSpeedMs = vFwd;
    const mass = this.cargo.getTotalMassKg();

    // ---- driver intent -------------------------------------------------------------
    let driveThrottle: number;
    let serviceBrake: number;
    const targetGear = this.transmission.getTargetGear();
    const inReverse = targetGear < 0;
    if (this.transmission.mode === 'automatic') {
      if (inReverse) {
        if (input.throttle > 0.05 && input.brake < 0.05 && vFwd > -0.8) {
          this.transmission.selectDirection(false, vFwd);
        }
        driveThrottle = input.brake;
        serviceBrake = input.throttle;
      } else {
        if (input.brake > 0.05 && input.throttle < 0.05 && vFwd < 0.8 && !input.handbrake) {
          this.transmission.selectDirection(true, vFwd);
        }
        driveThrottle = input.throttle;
        serviceBrake = input.brake;
      }
    } else {
      driveThrottle = input.throttle;
      serviceBrake = input.brake;
    }
    this.lastServiceBrake = serviceBrake;
    this.lastSteerInput = input.steer;

    // ---- steering ------------------------------------------------------------------
    const steerAngle = this.steering.update(dt, input.steer, vFwd);

    // ---- drivetrain ----------------------------------------------------------------
    const ratio = this.transmission.getTotalRatio();
    const clutchEngaged = ratio !== 0;
    this.clutchRamp = this.transmission.isShifting()
      ? 0
      : Math.min(1, this.clutchRamp + dt / 0.3);
    const drivenRpm = clutchEngaged
      ? (Math.abs(vFwd) / R) * Math.abs(ratio) * RAD_S_TO_RPM
      : 0;

    // Do not up-shift into a gear that cannot hold the current hill.
    let canUpshift = true;
    if (this.transmission.gear > 0 && this.transmission.gear < this.transmission.topGear) {
      const nextRatio = Math.abs(this.transmission.getRatioForGear(this.transmission.gear + 1));
      const nextRpm = this.wheelRpmForGear(this.transmission.gear + 1);
      const nextForce =
        (this.engine.getTorqueAt(Math.max(nextRpm, cfg.engine.idleRpm)) *
          nextRatio *
          this.transmission.getEfficiency()) /
        R;
      const resistance =
        mass * GRAVITY * (Math.max(this.fwd.y, 0) + 0.02) + cfg.dragCoefficientArea * 0.6 * vFwd * vFwd;
      canUpshift = nextForce * 0.97 >= resistance * 1.1 || this.fwd.y < 0.01;
    }
    this.transmission.update(
      dt,
      this.engine.rpm,
      driveThrottle,
      vFwd,
      this.wheelRpmForGear,
      cfg.engine.maxRpm,
      canUpshift,
    );

    this.engine.setDamageFactor(this.damage.getEnginePerformanceFactor());
    const engineTorque = this.engine.update(
      dt,
      driveThrottle,
      drivenRpm,
      clutchEngaged,
      this.options.stallEnabled,
      this.fuel.hasFuel(),
    );

    const launchBlend = clamp(0.4 + Math.abs(vFwd) / 2.5, 0, 1);
    let driveForce =
      ((engineTorque * ratio * this.transmission.getEfficiency()) / R) *
      this.clutchRamp *
      (engineTorque > 0 ? launchBlend : 1);
    const vMaxFwd = this.spec.maxForwardSpeedMs;
    const vMaxRev = this.spec.maxReverseSpeedMs;
    if (ratio > 0 && driveForce > 0) {
      driveForce *= clamp((vMaxFwd - vFwd) / (vMaxFwd * 0.08), 0, 1);
    } else if (ratio < 0 && driveForce < 0) {
      driveForce *= clamp((vMaxRev + vFwd) / (vMaxRev * 0.12), 0, 1);
    }

    // ---- brakes ----------------------------------------------------------------------
    const brake = this.braking.update(
      dt,
      serviceBrake,
      input.handbrake,
      driveThrottle,
      vFwd,
      this.options.hillStartAssist,
    );

    // ---- wheel raycasts + suspension ---------------------------------------------------
    const cornerMass = mass / this.wheelCount;
    let grounded = 0;
    let loadSum = 0;
    let drivenLoadSum = 0;
    const rayLen = this.suspension.maxLengthM + R;
    for (let i = 0; i < this.wheelCount; i++) {
      const wheelCfg = cfg.wheels[i];
      const local = this.attachLocal[i];
      const ray = this.rays[i];
      if (!wheelCfg || !local || !ray) continue;

      this.attachWorld.copy(local).applyQuaternion(this.q);
      this.attachWorld.x += t.x;
      this.attachWorld.y += t.y;
      this.attachWorld.z += t.z;
      ray.origin.x = this.attachWorld.x;
      ray.origin.y = this.attachWorld.y;
      ray.origin.z = this.attachWorld.z;
      ray.dir.x = -this.up.x;
      ray.dir.y = -this.up.y;
      ray.dir.z = -this.up.z;

      const hit = this.world.castRayAndGetNormal(
        ray,
        rayLen,
        true,
        undefined,
        this.rayGroups,
        undefined,
        this.body,
      );

      if (!hit) {
        this.wheelGrounded[i] = false;
        this.loadN[i] = 0;
        this.suspension.markAirborne(i);
        continue;
      }

      const toi = hit.timeOfImpact;
      const load = this.suspension.solve(i, toi, R, cornerMass, dt);
      this.wheelGrounded[i] = true;
      this.loadN[i] = load;
      this.contactX[i] = ray.origin.x + ray.dir.x * toi;
      this.contactY[i] = ray.origin.y + ray.dir.y * toi;
      this.contactZ[i] = ray.origin.z + ray.dir.z * toi;
      this.normX[i] = hit.normal.x;
      this.normY[i] = hit.normal.y;
      this.normZ[i] = hit.normal.z;
      const pv = this.body.velocityAtPoint({
        x: this.contactX[i] as number,
        y: this.contactY[i] as number,
        z: this.contactZ[i] as number,
      });
      this.velX[i] = pv.x;
      this.velY[i] = pv.y;
      this.velZ[i] = pv.z;
      this.wheelSurface[i] = this.resolveSurface(
        hit.collider.handle,
        this.contactX[i] as number,
        this.contactZ[i] as number,
      );
      grounded++;
      loadSum += load;
      if (wheelCfg.driven) drivenLoadSum += load;
    }

    // ---- tyre forces + impulses --------------------------------------------------------
    const sinS = Math.sin(steerAngle);
    const cosS = Math.cos(steerAngle);
    const effMass = mass / Math.max(1, grounded);
    const absLimit = this.braking.getAbsLimit();
    let surfaceForHud: TruckSurface = this.lastSurface;
    let surfaceLoad = -1;

    for (let i = 0; i < this.wheelCount; i++) {
      const wheelCfg = cfg.wheels[i];
      if (!wheelCfg) continue;
      if (!this.wheelGrounded[i]) continue;
      const load = this.loadN[i] as number;

      this.normal.set(this.normX[i] as number, this.normY[i] as number, this.normZ[i] as number);
      if (this.normal.lengthSq() < 0.5) this.normal.copy(this.up);

      if (wheelCfg.steered) {
        this.wheelFwd.copy(this.fwd).multiplyScalar(cosS).addScaledVector(this.right, -sinS);
      } else {
        this.wheelFwd.copy(this.fwd);
      }
      this.wheelFwd.addScaledVector(this.normal, -this.wheelFwd.dot(this.normal));
      if (this.wheelFwd.lengthSq() < 1e-6) continue;
      this.wheelFwd.normalize();
      this.wheelLat.crossVectors(this.wheelFwd, this.normal).normalize();

      this.tmp.set(this.velX[i] as number, this.velY[i] as number, this.velZ[i] as number);
      const vLong = this.tmp.dot(this.wheelFwd);
      const vLat = this.tmp.dot(this.wheelLat);

      const share = loadSum > 1 ? load / loadSum : 1 / Math.max(1, grounded);
      const drivenShare = wheelCfg.driven && drivenLoadSum > 1 ? load / drivenLoadSum : 0;
      const handbrakeLateral = input.handbrake && wheelCfg.driven ? 0.6 : 1;

      computeTyreForce(
        {
          loadN: load,
          surface: this.wheelSurface[i] ?? 'asphalt',
          vLong,
          vLat,
          driveForceN: wheelCfg.driven ? driveForce * this.upgradeEngineScale * drivenShare : 0,
          brakeForceN: brake.serviceForceN * this.upgradeBrakeScale * share,
          handbrakeForceN: wheelCfg.driven ? brake.handbrakeForceN * drivenShare : 0,
          effectiveMassKg: effMass,
          dt,
          lateralGain: cfg.lateralGrip * handbrakeLateral,
          absEnabled: this.options.absAssist,
          absLimit,
          lateralCapG: this.options.tractionAssist ? cfg.assistLateralLimitG : 0,
          gripMultiplier: this.gripMultiplier,
        },
        this.tyreOut,
      );

      // Suspension acts along the chassis up axis; tyre forces act in the ground plane.
      this.impulse.x =
        (this.up.x * load + this.wheelFwd.x * this.tyreOut.fx + this.wheelLat.x * this.tyreOut.fy) * dt;
      this.impulse.y =
        (this.up.y * load + this.wheelFwd.y * this.tyreOut.fx + this.wheelLat.y * this.tyreOut.fy) * dt;
      this.impulse.z =
        (this.up.z * load + this.wheelFwd.z * this.tyreOut.fx + this.wheelLat.z * this.tyreOut.fy) * dt;
      this.point.x = this.contactX[i] as number;
      this.point.y = this.contactY[i] as number;
      this.point.z = this.contactZ[i] as number;
      this.body.applyImpulseAtPoint(this.impulse, this.point, true);

      if (load > surfaceLoad) {
        surfaceLoad = load;
        surfaceForHud = this.wheelSurface[i] ?? surfaceForHud;
      }
    }
    this.lastSurface = surfaceForHud;

    // ---- aerodynamic drag at the centre of mass -------------------------------------
    const speed = this.vel.length();
    if (speed > 0.5) {
      const drag = 0.5 * 1.2 * cfg.dragCoefficientArea * speed;
      this.impulse.x = -this.vel.x * drag * dt;
      this.impulse.y = -this.vel.y * drag * dt * 0.3;
      this.impulse.z = -this.vel.z * drag * dt;
      this.body.applyImpulse(this.impulse, true);
    }

    // ---- stability, damage, fuel ----------------------------------------------------
    if (this.upgradeSuspScale > 1.001 && grounded >= 2) {
      const curAv = this.body.angvel();
      const rollRate = curAv.x * this.fwd.x + curAv.y * this.fwd.y + curAv.z * this.fwd.z;
      const dampTorque = -rollRate * 2400 * (this.upgradeSuspScale - 1) * dt;
      this.body.applyTorqueImpulse(
        { x: this.fwd.x * dampTorque, y: this.fwd.y * dampTorque, z: this.fwd.z * dampTorque },
        true,
      );
    }

    const av = this.body.angvel();
    const avCopy = { x: av.x, y: av.y, z: av.z };
    if (this.traction.clampAngularVelocity(avCopy)) {
      this.body.setAngvel(avCopy, true);
    }

    if (this.settleSteps > 0) {
      this.settleSteps--;
    } else {
      const dvx = lv.x - this.prevVx;
      const dvy = lv.y - this.prevVy;
      const dvz = lv.z - this.prevVz;
      const dv = Math.hypot(dvx, dvy, dvz);
      const cargoLoss = this.damage.registerImpact(dv, mass / cfg.emptyMassKg);
      if (cargoLoss > 0 && this.cargo.getCargoMassKg() > 0) {
        this.cargo.damageCargo(cargoLoss);
      }
    }
    this.prevVx = lv.x;
    this.prevVy = lv.y;
    this.prevVz = lv.z;

    if (this.traction.detectUnstable(dt, this.up.y, t.y, speed, finite, grounded)) {
      this.recoveryRequested = true;
    }

    this.fuel.update(
      dt,
      this.engine.running,
      this.engine.load,
      this.engine.throttle,
      cfg.engine.fuelIdleLph,
      cfg.engine.fuelFullLph,
      mass / cfg.emptyMassKg,
      this.cargo.getPreset().fuelFactor,
    );

    this.lastBraking =
      brake.serviceForceN > 4000 || brake.handbrakeForceN > 0 || serviceBrake > 0.1;
    this.lastReversing = ratio < 0 && !this.transmission.isShifting() && vFwd <= 0.2;

    // ---- visuals + telemetry ----------------------------------------------------------
    for (let i = 0; i < this.wheelCount; i++) {
      const ws = this.suspension.wheels[i];
      const vis = this.wheelVisuals[i];
      if (!ws || !vis) continue;
      vis.offsetY = this.suspension.restHubDistM - ws.hubDistM;
      vis.grounded = this.wheelGrounded[i] ?? false;
    }
    this.writeTelemetry(input, grounded, brake.hillHoldActive, mass);
  }

  private resolveSurface(handle: number, x: number, z: number): TruckSurface {
    const cached = this.surfaceCache.get(handle);
    if (cached) return cached;
    if (cached === undefined) {
      const tag = this.physicsWorld.collisionManager.getTag(handle);
      let resolved: TruckSurface | null = null;
      if (tag.startsWith(SURFACE_TAG_PREFIX)) {
        const name = tag.slice(SURFACE_TAG_PREFIX.length) as TruckSurface;
        resolved = name in CARGO_SURFACE_NAMES ? name : 'asphalt';
      } else if (tag.startsWith('road')) {
        resolved = 'asphalt';
      } else if (!tag.startsWith('terrain')) {
        resolved = 'rock';
      }
      this.surfaceCache.set(handle, resolved);
      if (resolved) return resolved;
    }
    return this.surfaceResolver ? this.surfaceResolver(x, z) : 'grass';
  }

  private writeTelemetry(
    input: InputState,
    grounded: number,
    hillHold: boolean,
    mass: number,
  ): void {
    const tl = this.telemetry.live;
    const speed = Math.abs(this.signedSpeedMs);
    tl.speedKmh = speed * 3.6;
    tl.signedSpeedKmh = this.signedSpeedMs * 3.6;
    tl.rpm = this.engine.rpm;
    tl.maxRpm = this.cfg.engine.maxRpm;
    tl.gear = this.transmission.getTargetGear();
    tl.gearLabel =
      this.transmission.gear === 0 && !this.transmission.isShifting()
        ? 'N'
        : this.transmission.isShifting()
          ? 'N'
          : this.transmission.getLabel();
    tl.transmissionMode = this.transmission.mode;
    tl.shifting = this.transmission.isShifting();
    tl.throttle = this.engine.throttle;
    tl.brake = this.lastServiceBrake;
    tl.steerInput = this.lastSteerInput;
    tl.steerAngleDeg = (-this.steering.angleRad * 180) / Math.PI;
    tl.handbrake = input.handbrake;
    tl.braking = this.lastBraking;
    tl.reversing = this.lastReversing;
    tl.engineRunning = this.engine.running;
    tl.engineStalled = this.engine.stalled;
    tl.engineLoad = this.engine.load;
    tl.engineTorqueNm = this.engine.outputTorqueNm;
    tl.fuelLiters = this.fuel.liters;
    tl.fuelPct = this.fuel.getFraction() * 100;
    tl.fuelLow = this.fuel.isLow();
    tl.fuelRateLph = this.fuel.getRateLph();
    tl.cargoPreset = this.cargo.getPreset().id;
    tl.cargoKg = this.cargo.getCargoMassKg();
    tl.totalMassKg = mass;
    tl.vehicleConditionPct = this.damage.vehiclePct;
    tl.engineConditionPct = this.damage.enginePct;
    tl.cargoConditionPct = this.cargo.getCargoConditionPct();
    tl.lastImpactMs = this.damage.lastImpactMs;
    tl.groundedWheels = grounded;
    tl.grounded = grounded >= 3;
    for (let i = 0; i < this.wheelCount; i++) {
      const ws = this.suspension.wheels[i];
      tl.suspension[i] = ws ? clamp(ws.compressionM / this.suspension.maxLengthM, 0, 1) : 0;
    }
    tl.slopeDeg = (Math.asin(clamp(this.fwd.y, -1, 1)) * 180) / Math.PI;
    tl.surface = this.lastSurface;
    tl.hillHoldActive = hillHold;
    tl.recoveryRequested = this.recoveryRequested;
  }

  private syncStaticTelemetry(): void {
    const tl = this.telemetry.live;
    const mp = this.cargo.computeMassProperties();
    tl.totalMassKg = mp.totalMassKg;
    tl.fuelLiters = this.fuel.liters;
    tl.fuelPct = this.fuel.getFraction() * 100;
    tl.engineRunning = this.engine.running;
    tl.maxRpm = this.cfg.engine.maxRpm;
    tl.transmissionMode = this.transmission.mode;
    tl.gear = this.transmission.gear;
    tl.gearLabel = this.transmission.getLabel();
    tl.rpm = this.engine.rpm;
  }

  // ---------------------------------------------------------------- IVehiclePhysics

  public isBraking(): boolean {
    return this.lastBraking;
  }

  public isReversing(): boolean {
    return this.lastReversing;
  }

  public getSpeedMs(): number {
    return Math.abs(this.signedSpeedMs);
  }

  public getSignedSpeedMs(): number {
    return this.signedSpeedMs;
  }

  public getSteerAngleRad(): number {
    return this.steering.angleRad;
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    const t = this.body.translation();
    return out.set(t.x, t.y, t.z);
  }

  public getQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    const r = this.body.rotation();
    return out.set(r.x, r.y, r.z, r.w);
  }

  public reset(position: [number, number, number], yawRad?: number): void {
    const yaw = yawRad ?? this.spec.spawnYawRad ?? 0;
    this.q.setFromAxisAngle(this.worldUp, yaw);
    this.body.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    this.body.setRotation({ x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.signedSpeedMs = 0;
    this.cachedVFwd = 0;
    this.prevVx = 0;
    this.prevVy = 0;
    this.prevVz = 0;
    this.settleSteps = 12;
    this.recoveryRequested = false;
    this.clutchRamp = 1;
    this.steering.reset();
    this.braking.reset();
    this.traction.reset();
    this.transmission.reset();
    this.engine.reset();
    for (const w of this.suspension.wheels) {
      w.grounded = false;
      w.compressionM = 0;
      w.prevCompressionM = 0;
      w.hubDistM = this.suspension.maxLengthM;
      w.loadN = 0;
    }
    this.physicsWorld.snapSyncedBody(this.body);
  }

  public dispose(): void {
    this.physicsWorld.collisionManager.unregisterCollider(this.upperCollider.handle);
    this.physicsWorld.removeBody(this.body);
  }
}

const CARGO_SURFACE_NAMES: Record<TruckSurface, true> = {
  asphalt: true,
  gravel: true,
  grass: true,
  dirt: true,
  rock: true,
};
