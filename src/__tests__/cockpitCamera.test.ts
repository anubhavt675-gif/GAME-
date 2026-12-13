import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TouchController } from '@controls/TouchController';
import { QUALITY_PROFILES } from '@optimization/QualityManager';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import { CameraManager, VEHICLE_CAMERA_ORDER } from '@rendering/CameraManager';
import { resolveCameraCollision } from '@rendering/cameras/CameraCollision';
import { DEFAULT_CAMERA_SETTINGS } from '@rendering/cameras/CameraConfig';
import { ChaseCamera } from '@rendering/cameras/ChaseCamera';
import { CockpitCamera } from '@rendering/cameras/CockpitCamera';
import { buildCockpitInterior } from '@vehicles/interior/CockpitInteriorBuilder';
import { DashboardController } from '@vehicles/interior/DashboardController';
import { MirrorSystem } from '@vehicles/interior/MirrorSystem';
import { SteeringWheelAnimator } from '@vehicles/interior/SteeringWheelAnimator';
import { WindshieldController } from '@vehicles/interior/WindshieldController';
import { WiperAnimator } from '@vehicles/interior/WiperAnimator';
import { TruckModelLoader } from '@vehicles/TruckModelLoader';
import type { TruckLightingState } from '@vehicles/TruckConfig';
import { RoadManager } from '@world/roads/RoadManager';

function readGlbNodeNames(filePath: string): string[] {
  const buf = readFileSync(filePath);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: Array<{ name: string }>;
  };
  return gltf.nodes.map((n) => n.name);
}

describe('Phase 07: Realistic Cockpit, Camera System & Driving Experience', () => {
  it('verifies interactive cockpit, wiper & mirror nodes inside truck GLBs', () => {
    const baseDir = resolve(process.cwd(), 'public/assets/vehicles/indian-cargo-truck');
    const mainPath = resolve(baseDir, 'truck.glb');
    const interiorPath = resolve(baseDir, 'lod/truck_interior.glb');
    expect(existsSync(mainPath)).toBe(true);
    expect(existsSync(interiorPath)).toBe(true);

    const extNodes = readGlbNodeNames(mainPath);
    for (const req of ['WiperLeft', 'WiperRight', 'MirrorLeftSurface', 'MirrorRightSurface']) {
      expect(extNodes).toContain(req);
    }

    const intNodes = readGlbNodeNames(interiorPath);
    for (const req of [
      'InteriorCabin',
      'SteeringWheel',
      'GearLever',
      'DashInstrumentScreen',
      'NeedleSpeed',
      'NeedleRpm',
      'NeedleFuel',
      'WarnEngine',
      'WarnParkBrake',
      'WarnHeadlight',
      'WarnLeftTurn',
      'WarnRightTurn',
      'WarnCondition',
      'MirrorInteriorSurface',
    ]) {
      expect(intNodes).toContain(req);
    }
  });

  it('synchronizes SteeringWheelAnimator proportionately with physics steer angle', () => {
    const animator = new SteeringWheelAnimator();
    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.02),
      new THREE.MeshStandardMaterial(),
    );
    animator.bind(wheel);

    animator.update(0.25);
    const leftTurnRot = wheel.rotation.z;
    expect(Math.abs(leftTurnRot)).toBeGreaterThan(0.5);

    animator.update(-0.25);
    expect(wheel.rotation.z).toBeCloseTo(-leftTurnRot, 4);

    animator.reset();
    expect(wheel.rotation.z).toBeCloseTo(0, 5);
  });

  it('drives 3D dashboard needles, warning lamps, and gear lever from vehicle telemetry', () => {
    const dash = new DashboardController();
    const needleSpeed = new THREE.Object3D();
    const needleRpm = new THREE.Object3D();
    const needleFuel = new THREE.Object3D();
    const gearLever = new THREE.Object3D();
    const warnPark = new THREE.Mesh(
      new THREE.SphereGeometry(0.01),
      new THREE.MeshStandardMaterial({ emissive: 0x111111, emissiveIntensity: 0.1 }),
    );
    const warnEngine = new THREE.Mesh(
      new THREE.SphereGeometry(0.01),
      new THREE.MeshStandardMaterial({ emissive: 0x111111, emissiveIntensity: 0.1 }),
    );
    const warnHeadlight = new THREE.Mesh(
      new THREE.SphereGeometry(0.01),
      new THREE.MeshStandardMaterial({ emissive: 0x111111, emissiveIntensity: 0.1 }),
    );

    dash.bind(
      {
        screen: null,
        needleSpeed,
        needleRpm,
        needleFuel,
        warnEngine,
        warnParkBrake: warnPark,
        warnHeadlight,
        warnLeftTurn: null,
        warnRightTurn: null,
        warnCondition: null,
      },
      gearLever,
    );

    const tel = createEmptyVehicleTelemetry();
    tel.speedKmh = 60;
    tel.rpm = 2100;
    tel.fuelPct = 85;
    tel.handbrake = true;
    tel.engineStalled = true;
    tel.gear = 4;
    tel.gearLabel = '4';

    const lights: TruckLightingState = {
      headlightsOn: true,
      braking: false,
      reversing: false,
      turnSignal: 'off',
      hazardLightsOn: false,
      indicatorBlinkOn: false,
    };
    for (let i = 0; i < 20; i++) {
      dash.update(0.05, tel, lights);
    }

    expect(needleSpeed.rotation.z).not.toBe(0);
    expect(needleRpm.rotation.z).not.toBe(0);
    expect((warnPark.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(
      1.0,
    );
    expect((warnEngine.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(
      1.0,
    );
    expect(
      (warnHeadlight.material as THREE.MeshStandardMaterial).emissiveIntensity,
    ).toBeGreaterThan(1.0);
    expect(gearLever.rotation.x).not.toBe(0);

    dash.cluster.setNightDimming(0.6);
    dash.reset();
    expect(gearLever.rotation.x).toBeCloseTo(0, 5);
    dash.dispose();
  });

  it('cycles wipers cleanly and configures transparent windshield optics', () => {
    const wipers = new WiperAnimator();
    const left = new THREE.Object3D();
    const right = new THREE.Object3D();
    wipers.bind(left, right);

    expect(wipers.getMode()).toBe('off');
    expect(wipers.cycleMode()).toBe('intermittent');
    wipers.update(0.8);
    expect(wipers.cycleMode()).toBe('slow');
    wipers.update(0.8);
    expect(Math.abs(left.rotation.z)).toBeGreaterThan(0.1);
    expect(right.rotation.z).toBeCloseTo(left.rotation.z, 5);

    expect(wipers.cycleMode()).toBe('fast');
    expect(wipers.cycleMode()).toBe('off');
    wipers.reset();
    expect(left.rotation.z).toBeCloseTo(-1.36, 4);

    const windshield = new WindshieldController();
    const glassMat = new THREE.MeshStandardMaterial({ name: 'Mat_WindshieldGlass' });
    const glassMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), glassMat);
    const root = new THREE.Group();
    root.add(glassMesh);
    windshield.bindFromSubtree(root);
    expect(glassMat.transparent).toBe(true);
    expect(glassMat.opacity).toBeLessThan(0.22);
    expect(glassMat.depthWrite).toBe(false);
    windshield.setWeatherMoisture(0.5);
    expect(glassMat.roughness).toBeGreaterThan(0.08);
    windshield.clear();
  });

  it('gates mirror rendering cleanly on LOW presets and supports OFF toggle', () => {
    const mirrors = new MirrorSystem();
    const leftSurf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.35),
      new THREE.MeshStandardMaterial(),
    );
    const rightSurf = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.35),
      new THREE.MeshStandardMaterial(),
    );
    mirrors.bindSurfaces(leftSurf, rightSurf, null);

    mirrors.applySettings({ enabled: true, quality: 'AUTO' }, QUALITY_PROFILES.LOW);
    expect(mirrors.isDynamicActive()).toBe(false);

    mirrors.applySettings({ enabled: true, quality: 'AUTO' }, QUALITY_PROFILES.HIGH);
    expect(mirrors.isDynamicActive()).toBe(true);
    expect(mirrors.getStats().width).toBe(192);

    mirrors.applySettings({ enabled: false, quality: 'HIGH' }, QUALITY_PROFILES.ULTRA);
    expect(mirrors.isDynamicActive()).toBe(false);
    mirrors.dispose();
  });

  it('bounds RHD CockpitCamera look yaw/pitch and recenters on reset', () => {
    const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 2000);
    const cockpit = new CockpitCamera();
    const truckPos = new THREE.Vector3(0, 77, 0);
    const truckQuat = new THREE.Quaternion();

    cockpit.addLookDelta(-50, 0, false); // attempt excessive yaw
    cockpit.addLookDelta(0, -50, false); // attempt excessive pitch

    for (let i = 0; i < 30; i++) {
      cockpit.update(cam, {
        dt: 0.05,
        targetPos: truckPos,
        targetQuat: truckQuat,
        speedKmh: 40,
        steerInput: 0.5,
        accelLoad: 0.2,
        anchor: null,
        settings: DEFAULT_CAMERA_SETTINGS,
      });
    }

    const angles = cockpit.getLookAngles();
    expect(Math.abs(angles.yaw)).toBeLessThanOrEqual(THREE.MathUtils.degToRad(105) + 0.01);
    expect(angles.pitch).toBeLessThanOrEqual(THREE.MathUtils.degToRad(32) + 0.01);
    // RHD seat must sit on positive local +X side of truck
    expect(cam.position.x).toBeGreaterThan(0.35);

    cockpit.resetLook();
    for (let i = 0; i < 60; i++) {
      cockpit.update(cam, {
        dt: 0.05,
        targetPos: truckPos,
        targetQuat: truckQuat,
        speedKmh: 0,
        anchor: null,
        settings: DEFAULT_CAMERA_SETTINGS,
      });
    }
    expect(Math.abs(cockpit.getLookAngles().yaw)).toBeLessThan(0.02);
  });

  it('supports ChaseCamera orbit/zoom and obstacle raycast collision recovery', () => {
    const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 2000);
    const chase = new ChaseCamera();
    expect(chase.adjustZoom(-20)).toBe(9.5);
    expect(chase.adjustZoom(50)).toBe(22.0);

    const desiredPos = new THREE.Vector3(0, 80, 15);
    const focus = new THREE.Vector3(0, 78, 0);
    resolveCameraCollision(
      focus,
      desiredPos,
      {
        getGroundHeight: () => 79,
        castObstacleRay: (_origin, _dir, maxDist) => (maxDist > 6 ? 6.0 : null),
      },
      1.75,
      0.7,
    );
    // Pulled inward toward obstacle ray hit (~5.3m) and never clipped below terrain + 1.75m (80.75m)
    expect(desiredPos.distanceTo(focus)).toBeLessThan(7.5);
    expect(desiredPos.y).toBeGreaterThanOrEqual(80.74);

    chase.addOrbitDelta(0.8, 0.2, false);
    chase.update(cam, {
      dt: 1,
      targetPos: new THREE.Vector3(0, 77, 0),
      targetQuat: new THREE.Quaternion(),
      speedKmh: 0,
      anchor: null,
      settings: DEFAULT_CAMERA_SETTINGS,
    });
    expect(cam.position.y).toBeGreaterThan(78);
  });

  it('cycles CameraManager modes cleanly and restores active driving mode after inspector', () => {
    const mgr = new CameraManager(16 / 9);
    expect(mgr.getMode()).toBe('chase');
    expect(mgr.cycleMode()).toBe('cockpit');
    expect(VEHICLE_CAMERA_ORDER).toContain('side');
    expect(VEHICLE_CAMERA_ORDER).toContain('reverse');

    mgr.setCameraMode('reverse');
    expect(mgr.getMode()).toBe('reverse');

    mgr.setInspectorMode(true);
    expect(mgr.isInspectorMode()).toBe(true);
    mgr.setInspectorMode(false);
    expect(mgr.getMode()).toBe('reverse');
    mgr.dispose();
  });

  it('handles TouchController analog steering wheel and safe multi-touch reset', () => {
    const touch = new TouchController();
    touch.setControl('throttle', true);
    touch.setControl('steerLeft', true);
    touch.setSensitivity(1.2);
    touch.setAnalogSteer(0.5);
    expect(touch.getAnalogSteer()).toBeCloseTo(0.6, 5);
    touch.clear();
    expect(touch.getControl('throttle')).toBe(false);
    expect(touch.getControl('steerLeft')).toBe(false);
    expect(touch.getAnalogSteer()).toBeNull();
  });

  it('exports continuous procedural route minimap points from RoadManager', () => {
    const roadMgr = new RoadManager();
    const pts = roadMgr.getMinimapPath(10);
    expect(pts.length).toBeGreaterThan(50);
    for (const pt of pts) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.z)).toBe(true);
    }
  });

  it('builds 3D RHD procedural cockpit across LOW/MEDIUM/HIGH/ULTRA with gauges, stalks, handbrake & dual mirrors', () => {
    for (const preset of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'] as const) {
      const built = buildCockpitInterior(preset, 4);

      expect(built.root.getObjectByName('InteriorCabin')).not.toBeNull();
      expect(built.root.getObjectByName('SteeringWheel')).not.toBeNull();
      expect(built.root.getObjectByName('DashInstrumentScreen')).not.toBeNull();
      expect(built.root.getObjectByName('InfotainmentScreen')).not.toBeNull();
      expect(built.root.getObjectByName('ClimateDisplay')).not.toBeNull();
      expect(built.root.getObjectByName('NeedleSpeed')).not.toBeNull();
      expect(built.root.getObjectByName('NeedleRpm')).not.toBeNull();
      expect(built.root.getObjectByName('NeedleFuel')).not.toBeNull();
      expect(built.root.getObjectByName('NeedleTemp')).not.toBeNull();
      expect(built.root.getObjectByName('GearLever')).not.toBeNull();
      expect(built.root.getObjectByName('HandbrakeLever')).not.toBeNull();
      expect(built.root.getObjectByName('IndicatorStalk')).not.toBeNull();
      expect(built.root.getObjectByName('WiperStalk')).not.toBeNull();
      expect(built.root.getObjectByName('CockpitMirrorRightMain')).not.toBeNull();
      expect(built.root.getObjectByName('CockpitMirrorRightWide')).not.toBeNull();
      expect(built.root.getObjectByName('CockpitMirrorLeftMain')).not.toBeNull();
      expect(built.root.getObjectByName('CockpitMirrorLeftWide')).not.toBeNull();
      expect(built.root.getObjectByName('MirrorInteriorSurface')).not.toBeNull();

      // RHD placement: steering wheel on positive +X side, clear of dashboard instrument cluster
      expect(built.steeringWheel.position.x).toBeGreaterThan(0.4);
      const dashScreen = built.root.getObjectByName('DashInstrumentScreen')!;
      const wheelWorld = new THREE.Vector3();
      const dashWorld = new THREE.Vector3();
      built.root.updateMatrixWorld(true);
      built.steeringWheel.getWorldPosition(wheelWorld);
      dashScreen.getWorldPosition(dashWorld);
      expect(wheelWorld.z).toBeGreaterThan(dashWorld.z + 0.18);

      // Decorative Indian props and interior dome light scale cleanly with quality tier
      if (preset === 'LOW') {
        expect(built.domeLight).toBeNull();
        expect(built.hangingDice).toBeNull();
      } else {
        expect(built.domeLight).not.toBeNull();
        expect(built.hangingDice).not.toBeNull();
      }

      built.dispose();
    }
  });

  it('animates engine temp needle, odometer trip accumulation, handbrake lever, and column stalks from live telemetry', () => {
    const built = buildCockpitInterior('HIGH', 4);
    const dash = new DashboardController();
    const needleTemp = built.root.getObjectByName('NeedleTemp')!;

    dash.bind(
      {
        screen: built.root.getObjectByName('DashInstrumentScreen') ?? null,
        needleSpeed: built.root.getObjectByName('NeedleSpeed') ?? null,
        needleRpm: built.root.getObjectByName('NeedleRpm') ?? null,
        needleFuel: built.root.getObjectByName('NeedleFuel') ?? null,
        needleTemp,
        infotainmentScreen: built.infotainmentScreen,
        climateDisplay: built.climateDisplay,
        warnEngine: built.root.getObjectByName('WarnEngine') ?? null,
        warnParkBrake: built.root.getObjectByName('WarnParkBrake') ?? null,
        warnHeadlight: built.root.getObjectByName('WarnHeadlight') ?? null,
        warnLeftTurn: built.root.getObjectByName('WarnLeftTurn') ?? null,
        warnRightTurn: built.root.getObjectByName('WarnRightTurn') ?? null,
        warnCondition: built.root.getObjectByName('WarnCondition') ?? null,
      },
      built.gearLever,
      {
        handbrakeLever: built.handbrakeLever,
        indicatorStalk: built.indicatorStalk,
        wiperStalk: built.wiperStalk,
        hangingDice: built.hangingDice,
      },
    );

    const tel = createEmptyVehicleTelemetry();
    tel.engineRunning = true;
    tel.speedKmh = 72;
    tel.rpm = 1800;
    tel.engineLoad = 0.7;
    tel.handbrake = true;
    tel.gear = 5;
    tel.gearLabel = '5';

    const lights: TruckLightingState = {
      headlightsOn: true,
      braking: false,
      reversing: false,
      turnSignal: 'right',
      hazardLightsOn: false,
      indicatorBlinkOn: true,
    };

    for (let i = 0; i < 40; i++) {
      dash.update(0.1, tel, lights, 'fast');
    }

    expect(dash.cluster.getTripKm()).toBeGreaterThan(0.05);
    expect(dash.cluster.getEngineTempC()).toBeGreaterThan(60);
    expect(needleTemp.rotation.z).not.toBe(0);
    expect(built.handbrakeLever.rotation.x).toBeGreaterThan(0.2);
    expect(built.indicatorStalk.rotation.z).toBeLessThan(-0.1);
    expect(built.wiperStalk.rotation.z).toBeGreaterThan(0.15);

    dash.setNightFactor(1.0);
    dash.reset();
    expect(dash.cluster.getTripKm()).toBe(0);
    dash.dispose();
    built.dispose();
  });

  it('auto-fits and optionally mirrors external Sketchfab GLB interiors into RHD cabin bounds', () => {
    const loader = new TruckModelLoader();
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(10, 6, 8),
      new THREE.MeshStandardMaterial(),
    );
    grp.add(mesh);

    loader.normalizeExternalInterior(grp, {
      enabled: true,
      url: '/assets/vehicles/indian-cargo-truck/lod/cockpit_sketchfab.glb',
      autoFitCabin: true,
      mirrorToRhd: true,
    });

    const box = new THREE.Box3().setFromObject(grp);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    expect(size.x).toBeLessThanOrEqual(2.17);
    expect(size.y).toBeLessThanOrEqual(1.41);
    expect(size.z).toBeLessThanOrEqual(1.39);
    expect(center.y).toBeCloseTo(2.08, 1);
    expect(center.z).toBeCloseTo(-2.14, 1);
    expect(grp.scale.x).toBeLessThan(0);
    expect((mesh.material as THREE.MeshStandardMaterial).side).toBe(THREE.DoubleSide);

    mesh.geometry.dispose();
    (mesh.material as THREE.MeshStandardMaterial).dispose();
  });
});
