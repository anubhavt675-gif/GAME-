import * as THREE from 'three';
import type { QualityPreset } from '@/types/graphics';
import { createCockpitMaterials, type CockpitPBRMaterials } from './CockpitTextures';

export interface BuiltCockpitInterior {
  root: THREE.Group;
  materials: CockpitPBRMaterials;
  steeringWheel: THREE.Group;
  gearLever: THREE.Group;
  handbrakeLever: THREE.Group;
  indicatorStalk: THREE.Group;
  wiperStalk: THREE.Group;
  hangingDice: THREE.Group | null;
  domeLight: THREE.PointLight | null;
  dashFillLight: THREE.PointLight | null;
  mirrorRightMain: THREE.Mesh;
  mirrorRightWide: THREE.Mesh;
  mirrorLeftMain: THREE.Mesh;
  mirrorLeftWide: THREE.Mesh;
  mirrorInterior: THREE.Mesh;
  infotainmentScreen: THREE.Mesh;
  climateDisplay: THREE.Mesh;
  dispose: () => void;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * Builds a clean, lightweight (~6k–14k tris), physically proportioned Right-Hand-Drive (RHD)
 * Indian heavy-duty truck cockpit matching the 16:9 reference composition:
 * - 3-spoke matte leather steering wheel with silver inserts & rounded horn pad (no big cylinder)
 * - Rounded dashboard with charcoal-black upper, dark grey lower, red decorative trim
 * - Integrated left-side live GPS screen, 3 circular climate knobs, AC vents, hazard & light buttons
 * - Vertically stacked rounded-corner right-side dual wing mirrors (main + wide-angle)
 * - Red scalloped roof curtain with gold trim & hanging tassels, golden Ganesha, Indian flag & hanging dice
 * - Zero duplicate windshield glass layers (crystal-clear road visibility)
 */
export function buildCockpitInterior(
  preset: QualityPreset,
  maxAnisotropy = 4,
): BuiltCockpitInterior {
  const mats = createCockpitMaterials(preset, maxAnisotropy);
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMaterials.push(m);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'LoadedCabinInterior';

  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'InteriorCabin';
  root.add(cabinGroup);

  const medOrHigher = preset !== 'LOW';
  const curveSegs = preset === 'LOW' ? 8 : 14;
  const radialSegs = preset === 'LOW' ? 14 : 24;

  // ============================================================================
  // 1. FLOOR, ENGINE TUNNEL, RUBBER MATS & PEDALS
  // ============================================================================
  const floorMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.24, 0.06, 1.54)),
    mats.floorCarpet,
  );
  floorMesh.name = 'CabinFloor';
  floorMesh.position.set(0, 1.37, -2.14);
  cabinGroup.add(floorMesh);

  const tunnelMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.48, 0.16, 1.28)),
    mats.dashLower,
  );
  tunnelMesh.name = 'EngineTunnel';
  tunnelMesh.position.set(0, 1.48, -2.18);
  cabinGroup.add(tunnelMesh);

  const matGeo = trackGeo(new THREE.BoxGeometry(0.64, 0.015, 0.68));
  const driverMat = new THREE.Mesh(matGeo, mats.floorMatRubber);
  driverMat.position.set(0.6, 1.408, -2.32);
  cabinGroup.add(driverMat);

  const passMat = new THREE.Mesh(matGeo, mats.floorMatRubber);
  passMat.position.set(-0.6, 1.408, -2.32);
  cabinGroup.add(passMat);

  // Driver footwell pedals
  const pedalArmGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 8));
  for (const p of [
    { x: 0.72, w: 0.05, h: 0.13 },
    { x: 0.56, w: 0.085, h: 0.07 },
    { x: 0.4, w: 0.07, h: 0.07 },
  ]) {
    const arm = new THREE.Mesh(pedalArmGeo, mats.dashTrimDark);
    arm.position.set(p.x, 1.66, -2.68);
    arm.rotation.x = 0.26;
    cabinGroup.add(arm);

    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(p.w, p.h, 0.016)), mats.matteRubber);
    pad.position.set(p.x, 1.55, -2.64);
    pad.rotation.x = -0.32;
    cabinGroup.add(pad);
  }

  // ============================================================================
  // 2. CURVED, BEVELED RHD DASHBOARD & ROUNDED INSTRUMENT CLUSTER HOUSING
  // ============================================================================
  const dashGroup = new THREE.Group();
  dashGroup.name = 'DashboardAssembly';
  cabinGroup.add(dashGroup);

  // Upper dashboard shelf (left & right of instrument cluster — NEVER blocking the recessed gauges!)
  const upperShelfLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.36, 0.065, 0.34)),
    mats.dashUpper,
  );
  upperShelfLeft.position.set(-0.4, 2.135, -2.76);
  dashGroup.add(upperShelfLeft);

  const upperShelfRight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.065, 0.34)),
    mats.dashUpper,
  );
  upperShelfRight.position.set(0.96, 2.135, -2.76);
  dashGroup.add(upperShelfRight);

  // Smooth rounded front lip ONLY on left & right sections (open gap for instrument cluster!)
  const cowlLipLeft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.36, radialSegs)),
    mats.dashUpper,
  );
  cowlLipLeft.rotation.z = Math.PI * 0.5;
  cowlLipLeft.position.set(-0.4, 2.135, -2.592);
  dashGroup.add(cowlLipLeft);

  const cowlLipRight = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.28, radialSegs)),
    mats.dashUpper,
  );
  cowlLipRight.rotation.z = Math.PI * 0.5;
  cowlLipRight.position.set(0.96, 2.135, -2.592);
  dashGroup.add(cowlLipRight);

  // Main mid fascia & lower dark grey knee panel (recessed behind cluster & GPS)
  const midFascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.16, 0.44, 0.22)),
    mats.dashLower,
  );
  midFascia.position.set(0, 1.91, -2.73);
  dashGroup.add(midFascia);

  const firewall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.2, 0.36, 0.08)),
    mats.floorCarpet,
  );
  firewall.position.set(0, 1.56, -2.81);
  dashGroup.add(firewall);

  // Thin Red Decorative Trim Strip across left-side dashboard brow (matches reference!)
  const leftRedTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.014, 0.018)),
    mats.accentRedStitch,
  );
  leftRedTrim.position.set(-0.08, 2.126, -2.568);
  dashGroup.add(leftRedTrim);

  // Short Red Decorative Trim Bar above right-side AC vent (matches reference!)
  const rightRedTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.014, 0.018)),
    mats.accentRedStitch,
  );
  rightRedTrim.position.set(0.94, 2.126, -2.568);
  dashGroup.add(rightRedTrim);

  // Rounded Curved Instrument Cluster Housing behind Steering Wheel (RHD X = 0.56)
  const binnacleGroup = new THREE.Group();
  binnacleGroup.name = 'InstrumentBinnacle';
  binnacleGroup.position.set(0.56, 2.12, -2.62);
  dashGroup.add(binnacleGroup);

  const browShape = new THREE.Shape();
  browShape.moveTo(-0.3, -0.09);
  browShape.quadraticCurveTo(-0.29, 0.11, -0.17, 0.128);
  browShape.lineTo(0.17, 0.128);
  browShape.quadraticCurveTo(0.29, 0.11, 0.3, -0.09);
  browShape.lineTo(0.268, -0.09);
  browShape.quadraticCurveTo(0.26, 0.085, 0.155, 0.1);
  browShape.lineTo(-0.155, 0.1);
  browShape.quadraticCurveTo(-0.26, 0.085, -0.268, -0.09);
  browShape.closePath();

  const browGeo = trackGeo(
    new THREE.ExtrudeGeometry(browShape, {
      depth: 0.19,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 1,
      curveSegments: curveSegs,
    }),
  );
  browGeo.translate(0, 0, -0.15);
  const browMesh = new THREE.Mesh(browGeo, mats.dashUpper);
  binnacleGroup.add(browMesh);

  // Recessed Instrument Cluster Face (completely unobstructed in front of fascia!)
  const clusterPivot = new THREE.Group();
  clusterPivot.name = 'InstrumentClusterMount';
  clusterPivot.position.set(0, -0.004, 0.012);
  clusterPivot.rotation.x = -0.08;
  binnacleGroup.add(clusterPivot);

  const clusterBezelGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.52, 0.195, 0.022), {
      depth: 0.02,
      bevelEnabled: false,
      curveSegments: 8,
    }),
  );
  clusterBezelGeo.translate(0, 0, -0.022);
  const clusterBezel = new THREE.Mesh(clusterBezelGeo, mats.glossBlackBezel);
  clusterPivot.add(clusterBezel);

  // Live CanvasTexture Instrument Cluster (RPM Left, Digital Center, Speedometer Right)
  const screenMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_DashInstrumentScreen',
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 0.82,
    }),
  );
  const dashScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.495, 0.176)), screenMat);
  dashScreen.name = 'DashInstrumentScreen';
  dashScreen.position.set(0, 0, -0.001);
  clusterPivot.add(dashScreen);

  // 3D Satin-Chrome Bezel Rings around RPM & Speedometer dials for true 3D depth
  const dialRingGeo = trackGeo(new THREE.TorusGeometry(0.068, 0.0042, 10, radialSegs));
  const rpmRing = new THREE.Mesh(dialRingGeo, mats.satinChrome);
  rpmRing.position.set(-0.145, -0.004, 0.003);
  clusterPivot.add(rpmRing);

  const speedRing = new THREE.Mesh(dialRingGeo, mats.satinChrome);
  speedRing.position.set(0.145, -0.004, 0.003);
  clusterPivot.add(speedRing);

  // Lightweight 3D Rotating Gauge Needles (RPM left, Speed right, Fuel & Temp sub-needles)
  const needleRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_GaugeNeedleRed',
      color: 0xe63529,
      emissive: 0xcc2218,
      emissiveIntensity: 0.65,
      roughness: 0.4,
      metalness: 0.0,
    }),
  );

  const buildNeedle = (name: string, length: number, x: number, y: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, 0.004);

    const blade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004, length, 0.0018)),
      needleRedMat,
    );
    blade.position.set(0, length * 0.4, 0);
    pivot.add(blade);

    const cap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0075, 0.0085, 0.004, 12)),
      mats.dashTrimDark,
    );
    cap.rotation.x = Math.PI * 0.5;
    pivot.add(cap);

    clusterPivot.add(pivot);
    return pivot;
  };

  buildNeedle('NeedleRpm', 0.052, -0.145, -0.004);
  buildNeedle('NeedleSpeed', 0.052, 0.145, -0.004);
  buildNeedle('NeedleFuel', 0.024, -0.222, -0.05);
  buildNeedle('NeedleTemp', 0.024, 0.222, -0.05);

  // Compact Warning Bulbs along top edge of instrument cluster
  const warnSpecs: Array<{ name: string; x: number; y: number }> = [
    { name: 'WarnLeftTurn', x: -0.062, y: 0.072 },
    { name: 'WarnEngine', x: -0.036, y: 0.072 },
    { name: 'WarnParkBrake', x: -0.012, y: 0.072 },
    { name: 'WarnHeadlight', x: 0.012, y: 0.072 },
    { name: 'WarnCondition', x: 0.036, y: 0.072 },
    { name: 'WarnRightTurn', x: 0.062, y: 0.072 },
  ];
  const warnGeo = trackGeo(new THREE.CircleGeometry(0.0055, 10));
  for (const w of warnSpecs) {
    const lampMat = trackMat(
      new THREE.MeshStandardMaterial({
        name: `Mat_${w.name}`,
        color: 0x1a1e24,
        emissive: 0x101318,
        emissiveIntensity: 0.08,
        roughness: 0.4,
        metalness: 0.0,
      }),
    );
    const bulb = new THREE.Mesh(warnGeo, lampMat);
    bulb.name = w.name;
    bulb.position.set(w.x, w.y, 0.003);
    clusterPivot.add(bulb);
  }

  // ============================================================================
  // 3. LEFT-SIDE GPS NAVIGATION, 3 CLIMATE KNOBS, AC VENTS, HAZARD & LIGHT BUTTONS
  // ============================================================================
  const leftConsole = new THREE.Group();
  leftConsole.name = 'LeftDashboardConsole';
  leftConsole.position.set(0.03, 1.985, -2.555);
  leftConsole.rotation.y = 0.06; // Cleanly proud of midFascia so GPS & knobs are 100% unclipped
  dashGroup.add(leftConsole);

  // Rounded dark bezel housing the integrated GPS screen
  const gpsBezelGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.285, 0.148, 0.014), {
      depth: 0.022,
      bevelEnabled: false,
      curveSegments: 6,
    }),
  );
  gpsBezelGeo.translate(0, 0, -0.02);
  const gpsBezel = new THREE.Mesh(gpsBezelGeo, mats.glossBlackBezel);
  gpsBezel.position.set(-0.02, 0.068, 0);
  leftConsole.add(gpsBezel);

  // 3 physical media/nav shortcut buttons on left edge of GPS bezel (Home, Music, Phone)
  const navBtnGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.032, 0.008));
  for (let i = 0; i < 3; i++) {
    const nb = new THREE.Mesh(navBtnGeo, mats.buttonMatte);
    nb.position.set(-0.136, 0.106 - i * 0.038, 0.005);
    leftConsole.add(nb);
  }

  // Integrated Live GPS Navigation Screen (reuses real RouteMinimap path!)
  const infoMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_InfotainmentScreen',
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 0.78,
    }),
  );
  const infotainmentScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.215, 0.125)),
    infoMat,
  );
  infotainmentScreen.name = 'InfotainmentScreen';
  infotainmentScreen.position.set(0.004, 0.068, 0.006);
  leftConsole.add(infotainmentScreen);

  // Three Circular Climate Control Knobs directly below GPS (Temp, Fan, Airflow — matches reference!)
  const knobBodyGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.031, 0.022, 20));
  knobBodyGeo.rotateX(Math.PI * 0.5);
  const knobRingGeo = trackGeo(new THREE.TorusGeometry(0.029, 0.003, 8, 20));
  const knobPointerGeo = trackGeo(new THREE.BoxGeometry(0.005, 0.018, 0.005));

  for (let i = 0; i < 3; i++) {
    const kx = -0.095 + i * 0.088;
    const ky = -0.062;
    const knob = new THREE.Mesh(knobBodyGeo, mats.buttonMatte);
    knob.position.set(kx, ky, 0.01);
    leftConsole.add(knob);

    const ring = new THREE.Mesh(knobRingGeo, i === 0 ? mats.accentRedStitch : mats.dashTrimDark);
    ring.position.set(kx, ky, 0.018);
    leftConsole.add(ring);

    const ptr = new THREE.Mesh(knobPointerGeo, mats.brushedAluminum);
    ptr.position.set(kx, ky + 0.008, 0.022);
    leftConsole.add(ptr);
  }

  // Hidden/compact climate readout mesh (keeps DashboardController interface intact)
  const climateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Mat_ClimateDisplay',
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 0.5,
    }),
  );
  const climateDisplay = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.001, 0.001)), climateMat);
  climateDisplay.name = 'ClimateDisplay';
  climateDisplay.visible = false;
  leftConsole.add(climateDisplay);

  // Three Headlight & Auxiliary Control Buttons below climate knobs (matches reference!)
  const lightBtnGeo = trackGeo(new THREE.BoxGeometry(0.056, 0.034, 0.012));
  for (let i = 0; i < 3; i++) {
    const lb = new THREE.Mesh(lightBtnGeo, mats.buttonMatte);
    lb.position.set(-0.085 + i * 0.074, -0.135, 0.006);
    leftConsole.add(lb);
  }

  // Hazard Light Button directly under the center-left AC vent (matches reference!)
  const hazardBtn = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.026, 0.012)),
    mats.hazardRed,
  );
  hazardBtn.name = 'HazardButton';
  hazardBtn.position.set(0.185, -0.038, 0.008);
  leftConsole.add(hazardBtn);

  // Rectangular Slatted AC Vents (Center-Left beside GPS, Right-Side of steering wheel, Far-Left)
  const buildAcVent = (x: number, y: number, z: number, rotY: number): void => {
    const vent = new THREE.Group();
    vent.position.set(x, y, z);
    vent.rotation.y = rotY;

    const frame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.095, 0.125, 0.022)),
      mats.dashTrimDark,
    );
    vent.add(frame);

    const cavity = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.078, 0.106, 0.016)),
      mats.glossBlackBezel,
    );
    cavity.position.z = 0.004;
    vent.add(cavity);

    const slatCount = preset === 'LOW' ? 4 : 5;
    const slatGeo = trackGeo(new THREE.BoxGeometry(0.074, 0.0055, 0.012));
    for (let i = 0; i < slatCount; i++) {
      const ty = (i / (slatCount - 1) - 0.5) * 0.082;
      const slat = new THREE.Mesh(slatGeo, mats.pillarPlastic);
      slat.position.set(0, ty, 0.01);
      vent.add(slat);
    }

    dashGroup.add(vent);
  };

  buildAcVent(0.215, 2.048, -2.592, 0.04); // Center-left vent between GPS and steering wheel
  buildAcVent(0.935, 2.045, -2.585, -0.1); // Right-side driver vent
  buildAcVent(-0.88, 2.045, -2.585, 0.12); // Passenger far-left vent

  // ============================================================================
  // 4. THREE-SPOKE MATTE LEATHER STEERING WHEEL & COLUMN STALKS (NO BIG CYLINDER!)
  // ============================================================================
  const colPos = new THREE.Vector3(0.56, 1.975, -2.40);
  const colTiltX = 0.22; // Lowered 4.5cm so digital speed & ODO are 100% unobstructed + silver spokes visible!

  // Fixed steering column shroud behind wheel
  const columnMount = new THREE.Group();
  columnMount.name = 'SteeringColumn';
  columnMount.position.copy(colPos);
  columnMount.rotation.x = colTiltX;
  cabinGroup.add(columnMount);

  const shroud = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.095, 0.085, 0.18)),
    mats.dashLower,
  );
  shroud.position.set(0, -0.01, -0.115);
  columnMount.add(shroud);

  // Indicator Stalk (Right) & Wiper Stalk (Left)
  const stalkShaftGeo = trackGeo(new THREE.CylinderGeometry(0.006, 0.007, 0.13, 8));
  stalkShaftGeo.rotateZ(-Math.PI * 0.5);

  const indicatorStalk = new THREE.Group();
  indicatorStalk.name = 'IndicatorStalk';
  indicatorStalk.position.set(0.048, 0.008, -0.055);
  const indShaft = new THREE.Mesh(stalkShaftGeo, mats.buttonMatte);
  indShaft.position.set(0.065, 0.01, 0);
  indShaft.rotation.z = 0.12;
  indicatorStalk.add(indShaft);
  columnMount.add(indicatorStalk);

  const wiperStalk = new THREE.Group();
  wiperStalk.name = 'WiperStalk';
  wiperStalk.position.set(-0.048, 0.008, -0.055);
  const wipShaft = new THREE.Mesh(stalkShaftGeo, mats.buttonMatte);
  wipShaft.position.set(-0.065, 0.01, 0);
  wipShaft.rotation.z = -0.12;
  wiperStalk.add(wipShaft);
  columnMount.add(wiperStalk);

  // Rotating 3-Spoke Steering Wheel (spins around local +Z via SteeringWheelAnimator)
  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'SteeringWheel';
  steeringWheel.position.copy(colPos);
  steeringWheel.rotation.x = colTiltX;
  cabinGroup.add(steeringWheel);

  const wheelRadius = 0.185;
  const rimTube = 0.019;
  const rimRadialSegs = preset === 'LOW' ? 8 : 10; // 8–12 cross-section segments
  const rimPathSegs = preset === 'LOW' ? 48 : 56; // 48–64 radial path segments

  // Complete circular outer rim
  const rimMesh = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius, rimTube, rimRadialSegs, rimPathSegs)),
    mats.steeringLeather,
  );
  steeringWheel.add(rimMesh);

  // Subtle red inner stitching ring
  if (medOrHigher) {
    const stitchRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(wheelRadius - 0.014, 0.002, 6, rimPathSegs)),
      mats.accentRedStitch,
    );
    stitchRing.position.z = 0.005;
    steeringWheel.add(stitchRing);
  }

  // Rounded Central Horn Pad (sculpted beveled shield — NO big visible cylinder!)
  const padShape = createRoundedRectShape(0.132, 0.092, 0.032);
  const padGeo = trackGeo(
    new THREE.ExtrudeGeometry(padShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 10,
    }),
  );
  padGeo.translate(0, -0.012, -0.012);
  const hornPad = new THREE.Mesh(padGeo, mats.steeringLeather);
  hornPad.name = 'SteeringHornPad';
  steeringWheel.add(hornPad);

  // Three Correctly Positioned Spokes (Left 9 o'clock, Right 3 o'clock, Bottom 6 o'clock)
  // with subtle metallic silver inserts (#A0A4A8) matching reference!
  const sideSpokeBaseGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.036, 0.014));
  const sideSpokeSilverGeo = trackGeo(new THREE.BoxGeometry(0.105, 0.022, 0.016));

  const leftSpoke = new THREE.Mesh(sideSpokeBaseGeo, mats.steeringLeather);
  leftSpoke.position.set(-0.115, -0.016, -0.002);
  leftSpoke.rotation.z = 0.08;
  steeringWheel.add(leftSpoke);

  const leftSilver = new THREE.Mesh(sideSpokeSilverGeo, mats.brushedAluminum);
  leftSilver.position.set(-0.115, -0.016, 0.003);
  leftSilver.rotation.z = 0.08;
  steeringWheel.add(leftSilver);

  const rightSpoke = new THREE.Mesh(sideSpokeBaseGeo, mats.steeringLeather);
  rightSpoke.position.set(0.115, -0.016, -0.002);
  rightSpoke.rotation.z = -0.08;
  steeringWheel.add(rightSpoke);

  const rightSilver = new THREE.Mesh(sideSpokeSilverGeo, mats.brushedAluminum);
  rightSilver.position.set(0.115, -0.016, 0.003);
  rightSilver.rotation.z = -0.08;
  steeringWheel.add(rightSilver);

  // Bottom 6 o'clock spoke with metallic silver insert
  const bottomSpoke = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.125, 0.014)),
    mats.steeringLeather,
  );
  bottomSpoke.position.set(0, -0.118, -0.002);
  steeringWheel.add(bottomSpoke);

  const bottomSilver = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.105, 0.016)),
    mats.brushedAluminum,
  );
  bottomSilver.position.set(0, -0.118, 0.003);
  steeringWheel.add(bottomSilver);

  // ============================================================================
  // 5. GEAR SHIFT LEVER & HANDBRAKE
  // ============================================================================
  const gearBoot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.04, 0.065, 0.08, 12)),
    mats.matteRubber,
  );
  gearBoot.position.set(0.14, 1.59, -2.24);
  cabinGroup.add(gearBoot);

  const gearLever = new THREE.Group();
  gearLever.name = 'GearLever';
  gearLever.position.set(0.14, 1.61, -2.24);
  cabinGroup.add(gearLever);

  const gearShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.008, 0.01, 0.32, 10)),
    mats.satinChrome,
  );
  gearShaft.position.y = 0.16;
  gearLever.add(gearShaft);

  const gearKnob = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.026, 12, 10)),
    mats.steeringLeather,
  );
  gearKnob.position.y = 0.335;
  gearLever.add(gearKnob);

  const handbrakeLever = new THREE.Group();
  handbrakeLever.name = 'HandbrakeLever';
  handbrakeLever.position.set(0.22, 1.62, -1.96);
  cabinGroup.add(handbrakeLever);

  const hbShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.15, 8)),
    mats.satinChrome,
  );
  hbShaft.position.set(0, 0.075, -0.02);
  hbShaft.rotation.x = -0.3;
  handbrakeLever.add(hbShaft);

  const hbHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.025, 0.032)),
    mats.hazardRed,
  );
  hbHandle.position.set(0, 0.145, -0.042);
  handbrakeLever.add(hbHandle);

  // ============================================================================
  // 6. DOORS, WINDOW CONTROLS, A-PILLARS & CABIN SHELL
  // ============================================================================
  const buildDoor = (side: 1 | -1): void => {
    const door = new THREE.Group();
    door.name = side === 1 ? 'DriverDoorPanel' : 'PassengerDoorPanel';
    cabinGroup.add(door);

    const xInner = side * 1.07;

    // Lower door card
    const card = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.72, 1.18)),
      mats.doorPanel,
    );
    card.position.set(xInner, 1.76, -2.06);
    door.add(card);

    // Upper window sill
    const sill = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.06, 1.18)),
      mats.dashUpper,
    );
    sill.position.set(xInner - side * 0.01, 2.12, -2.06);
    door.add(sill);

    // Bold Red Diagonal Door Trim Accent (matching reference right-side door!)
    const redDoorBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.02, 0.028, 0.72)),
      mats.doorRedAccent,
    );
    redDoorBar.position.set(xInner - side * 0.048, 1.98, -2.26);
    redDoorBar.rotation.x = 0.16;
    door.add(redDoorBar);

    // Driver power window switches on right door armrest (matches reference!)
    if (side === 1) {
      const swPod = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.055, 0.018, 0.14)),
        mats.glossBlackBezel,
      );
      swPod.position.set(xInner - 0.06, 2.045, -2.35);
      swPod.rotation.x = 0.16;
      door.add(swPod);

      const btnGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.012, 0.032));
      for (const dz of [-0.028, 0.028]) {
        const b = new THREE.Mesh(btnGeo, mats.buttonMatte);
        b.position.set(xInner - 0.06, 2.056, -2.35 + dz);
        door.add(b);
      }
    }

    // Slanted A-Pillar with visible red exterior jamb edge (matches reference!)
    const aPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.088, 0.82, 0.1)),
      mats.pillarPlastic,
    );
    aPillar.position.set(side * 1.045, 2.48, -2.69);
    aPillar.rotation.x = 0.16;
    door.add(aPillar);

    const redJamb = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.038, 0.82, 0.05)),
      mats.cabExteriorRed,
    );
    redJamb.position.set(side * 1.095, 2.48, -2.64);
    redJamb.rotation.x = 0.16;
    door.add(redJamb);

    // B-Pillar
    const bPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.1, 1.44, 0.16)),
      mats.pillarPlastic,
    );
    bPillar.position.set(side * 1.07, 2.1, -1.48);
    door.add(bPillar);
  };

  buildDoor(1);
  buildDoor(-1);

  const rearWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.22, 1.44, 0.08)),
    mats.pillarPlastic,
  );
  rearWall.position.set(0, 2.1, -1.41);
  cabinGroup.add(rearWall);

  // Seats (Driver + Passenger)
  const buildSeat = (x: number, name: string, upperBack: boolean): void => {
    const seat = new THREE.Group();
    seat.name = name;
    seat.position.set(x, 1.4, -1.9);
    cabinGroup.add(seat);

    const cushion = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.5, 0.11, 0.48)),
      mats.seatFabric,
    );
    cushion.position.set(0, 0.28, -0.02);
    seat.add(cushion);

    const back = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.48, upperBack ? 0.66 : 0.54, 0.1)),
      mats.seatFabric,
    );
    back.position.set(0, 0.62, 0.22);
    back.rotation.x = 0.14;
    seat.add(back);
  };

  buildSeat(0.56, 'DriverSeat', false);
  buildSeat(-0.56, 'PassengerSeat', true);

  // Headliner & Roof Header Bar
  const headliner = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.22, 0.06, 1.38)),
    mats.headlinerFabric,
  );
  headliner.position.set(0, 2.78, -2.06);
  cabinGroup.add(headliner);

  const roofHeader = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.14, 0.08, 0.22)),
    mats.pillarPlastic,
  );
  roofHeader.position.set(0, 2.74, -2.63);
  cabinGroup.add(roofHeader);

  // Balanced 2-light cabin daylight + warm dome fill (no shadow maps = zero FPS cost, lifts all interior PBR detail)
  let domeLight: THREE.PointLight | null = null;
  let dashFillLight: THREE.PointLight | null = null;
  if (medOrHigher) {
    domeLight = new THREE.PointLight(0xffe0b5, 0.85, 3.4, 1.4);
    domeLight.name = 'CabinDomeLight';
    domeLight.position.set(0.32, 2.6, -2.14);
    cabinGroup.add(domeLight);

    dashFillLight = new THREE.PointLight(0xe4f0ff, 1.45, 3.6, 1.35);
    dashFillLight.name = 'DashAmbientBounceLight';
    dashFillLight.position.set(0.32, 2.46, -2.42);
    cabinGroup.add(dashFillLight);
  }

  // Interior Rear-View Mirror (compact, tucked near roof center)
  const mirrorInterior = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.18, 0.048)),
    trackMat(mats.mirrorGlass.clone()),
  );
  mirrorInterior.name = 'MirrorInteriorSurface';
  mirrorInterior.position.set(-0.08, 2.66, -2.56);
  mirrorInterior.rotation.y = 0.28;
  cabinGroup.add(mirrorInterior);

  // ============================================================================
  // 7. INDIAN TRUCK DECORATIONS (RED SCALLOPED CURTAIN + TASSELS, GANESHA, FLAG, DICE)
  // ============================================================================
  const curtainGroup = new THREE.Group();
  curtainGroup.name = 'WindshieldRedCurtain';
  cabinGroup.add(curtainGroup);

  // Scalloped red roof valance stretching across top of windshield (matches reference!)
  const swagCount = 9;
  const totalCurtainW = 1.98;
  const swagW = totalCurtainW / swagCount;
  const swagShape = new THREE.Shape();
  swagShape.moveTo(-swagW * 0.5, 0.055);
  swagShape.lineTo(swagW * 0.5, 0.055);
  swagShape.lineTo(swagW * 0.5, 0.005);
  swagShape.quadraticCurveTo(0, -0.055, -swagW * 0.5, 0.005);
  swagShape.closePath();

  const swagGeo = trackGeo(new THREE.ShapeGeometry(swagShape, 6));
  const goldPipingGeo = trackGeo(new THREE.TorusGeometry(swagW * 0.48, 0.0038, 6, 10, Math.PI));
  const tasselCordGeo = trackGeo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.022, 5));
  const tasselBeadGeo = trackGeo(new THREE.SphereGeometry(0.0055, 7, 6));
  const tasselSkirtGeo = trackGeo(new THREE.ConeGeometry(0.0105, 0.032, 8));

  for (let i = 0; i < swagCount; i++) {
    const sx = -0.99 + (i + 0.5) * swagW;
    const sy = 2.585;
    const sz = -2.655;

    const swag = new THREE.Mesh(swagGeo, mats.accentRedStitch);
    swag.position.set(sx, sy, sz);
    curtainGroup.add(swag);

    // Gold braided trim seated flush along the bottom edge of each red swag
    const piping = new THREE.Mesh(goldPipingGeo, mats.brassMetal);
    piping.scale.set(1.0, 0.34, 1.0);
    piping.position.set(sx, sy + 0.004, sz + 0.003);
    piping.rotation.z = Math.PI;
    curtainGroup.add(piping);

    // Hanging red tassel at the bottom peak of each swag (and joints on MED+)
    const tasselPositions = medOrHigher ? [sx, sx - swagW * 0.5] : [sx];
    for (const tx of tasselPositions) {
      const ty = tx === sx ? sy - 0.032 : sy - 0.006;
      const cord = new THREE.Mesh(tasselCordGeo, mats.brassMetal);
      cord.position.set(tx, ty + 0.008, sz + 0.004);
      curtainGroup.add(cord);

      const bead = new THREE.Mesh(tasselBeadGeo, mats.brassMetal);
      bead.position.set(tx, ty - 0.002, sz + 0.004);
      curtainGroup.add(bead);

      const skirt = new THREE.Mesh(tasselSkirtGeo, mats.accentRedStitch);
      skirt.position.set(tx, ty - 0.02, sz + 0.004);
      curtainGroup.add(skirt);
    }
  }

  // Golden Ganesha Idol on Left Dashboard Shelf (facing driver cleanly with lotus halo!)
  const idolGroup = new THREE.Group();
  idolGroup.name = 'DashboardGaneshaIdol';
  idolGroup.position.set(0.06, 2.168, -2.66);
  idolGroup.rotation.y = 0.34;
  dashGroup.add(idolGroup);

  const halo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.048, 0.0045, 8, 20, Math.PI * 1.35)),
    mats.brassMetal,
  );
  halo.position.set(0, 0.068, -0.016);
  halo.rotation.z = -Math.PI * 0.175;
  idolGroup.add(halo);

  const pedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.038, 0.044, 0.016, 16)),
    mats.brassMetal,
  );
  pedestal.position.y = 0.008;
  idolGroup.add(pedestal);

  const torso = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.028, 12, 10)),
    mats.idolBronze,
  );
  torso.scale.set(1.08, 1.12, 0.88);
  torso.position.y = 0.042;
  idolGroup.add(torso);

  const head = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.02, 12, 10)),
    mats.idolBronze,
  );
  head.position.set(0, 0.082, 0.003);
  idolGroup.add(head);

  const crown = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.014, 0.028, 10)),
    mats.brassMetal,
  );
  crown.position.set(0, 0.11, 0.002);
  idolGroup.add(crown);

  const earGeo = trackGeo(new THREE.SphereGeometry(0.013, 8, 8));
  for (const ex of [-0.022, 0.022]) {
    const ear = new THREE.Mesh(earGeo, mats.idolBronze);
    ear.scale.set(0.5, 1.1, 0.45);
    ear.position.set(ex, 0.08, -0.002);
    idolGroup.add(ear);
  }

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.078, 0.017),
    new THREE.Vector3(0.002, 0.064, 0.027),
    new THREE.Vector3(0.011, 0.056, 0.021),
  ]);
  const trunk = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(trunkCurve, 8, 0.005, 6, false)),
    mats.idolBronze,
  );
  idolGroup.add(trunk);

  // Small Indian Tricolour Flag with Golden Stand right beside Ganesha (matches reference!)
  const flagGroup = new THREE.Group();
  flagGroup.name = 'IndianDashFlag';
  flagGroup.position.set(0.21, 2.168, -2.66);
  dashGroup.add(flagGroup);

  const flagBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.019, 0.025, 0.012, 14)),
    mats.brassMetal,
  );
  flagBase.position.y = 0.006;
  flagGroup.add(flagBase);

  const flagPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0024, 0.0028, 0.125, 8)),
    mats.brassMetal,
  );
  flagPole.position.y = 0.068;
  flagGroup.add(flagPole);

  const flagFinial = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.0045, 8, 6)),
    mats.brassMetal,
  );
  flagFinial.position.y = 0.132;
  flagGroup.add(flagFinial);

  const flagCloth = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.078, 0.05, 4, 1)),
    mats.flagFabric,
  );
  flagCloth.position.set(-0.04, 0.102, 0);
  flagGroup.add(flagCloth);

  // Two Hanging Black Dice with White Dots (upper-left windshield, matches reference!)
  let hangingDice: THREE.Group | null = null;
  if (medOrHigher) {
    hangingDice = new THREE.Group();
    hangingDice.name = 'HangingDice';
    hangingDice.position.set(0.04, 2.57, -2.58);
    cabinGroup.add(hangingDice);

    const cordGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.13, 5));
    const dieGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.044));
    const pipMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeaecef,
        roughness: 0.75,
        metalness: 0.0,
      }),
    );
    const pipGeo = trackGeo(new THREE.CircleGeometry(0.0042, 8));

    const pips5: ReadonlyArray<readonly [number, number]> = [
      [-0.011, -0.011],
      [0.011, -0.011],
      [0, 0],
      [-0.011, 0.011],
      [0.011, 0.011],
    ];
    const pips2: ReadonlyArray<readonly [number, number]> = [
      [-0.01, 0.01],
      [0.01, -0.01],
    ];

    const buildDie = (
      x: number,
      y: number,
      z: number,
      rx: number,
      ry: number,
      pips: ReadonlyArray<readonly [number, number]>,
    ): void => {
      const cord = new THREE.Mesh(cordGeo, mats.matteRubber);
      cord.position.set(x * 0.5, y * 0.5, z * 0.5);
      cord.rotation.z = -x * 2.8;
      hangingDice!.add(cord);

      const die = new THREE.Group();
      die.position.set(x, y, z);
      die.rotation.set(rx, ry, 0.16);
      die.add(new THREE.Mesh(dieGeo, mats.diceBlack));

      for (const [px, py] of pips) {
        const pip = new THREE.Mesh(pipGeo, pipMat);
        pip.position.set(px, py, 0.0226);
        die.add(pip);
      }
      hangingDice!.add(die);
    };

    buildDie(-0.026, -0.125, 0.004, 0.12, 0.25, pips5);
    buildDie(0.028, -0.148, -0.008, -0.1, -0.28, pips2);
  }

  // ============================================================================
  // 8. VERTICALLY STACKED ROUNDED-CORNER DUAL WING MIRRORS (FAR-RIGHT EDGE!)
  // ============================================================================
  const mainShellGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.165, 0.295, 0.024), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  mainShellGeo.translate(0, 0, -0.036);

  const wideShellGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.165, 0.138, 0.022), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  wideShellGeo.translate(0, 0, -0.036);

  const armGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.18, 8));
  armGeo.rotateZ(Math.PI * 0.5);

  const buildWingMirrorAssembly = (
    side: 1 | -1,
  ): { mainSurface: THREE.Mesh; wideSurface: THREE.Mesh } => {
    const grp = new THREE.Group();
    grp.name = side === 1 ? 'CockpitRightWingMirror' : 'CockpitLeftWingMirror';
    // Placed right outside A-pillar so both stacked mirrors sit cleanly at far-right of 58° FOV!
    grp.position.set(side * 1.16, 2.26, -2.64);
    grp.rotation.y = side * -0.22;
    cabinGroup.add(grp);

    // Twin horizontal mounting arms
    for (const ay of [0.13, -0.12]) {
      const arm = new THREE.Mesh(armGeo, mats.mirrorHousing);
      arm.position.set(-side * 0.1, ay, -0.02);
      grp.add(arm);
    }

    // Upper large rectangular mirror with rounded corners (surface proud of 0.006 bevel!)
    const mainShell = new THREE.Mesh(mainShellGeo, mats.mirrorHousing);
    mainShell.position.set(0, 0.068, 0);
    grp.add(mainShell);

    const mainSurface = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.145, 0.272)),
      trackMat(mats.mirrorGlass.clone()),
    );
    mainSurface.name = side === 1 ? 'CockpitMirrorRightMain' : 'CockpitMirrorLeftMain';
    mainSurface.position.set(0, 0.068, 0.011);
    grp.add(mainSurface);

    // Lower smaller wide-angle mirror with rounded corners (surface proud of 0.006 bevel!)
    const wideShell = new THREE.Mesh(wideShellGeo, mats.mirrorHousing);
    wideShell.position.set(0, -0.162, 0);
    grp.add(wideShell);

    const wideSurface = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.145, 0.118)),
      trackMat(mats.mirrorGlass.clone()),
    );
    wideSurface.name = side === 1 ? 'CockpitMirrorRightWide' : 'CockpitMirrorLeftWide';
    wideSurface.position.set(0, -0.162, 0.011);
    grp.add(wideSurface);

    return { mainSurface, wideSurface };
  };

  const rightMirrors = buildWingMirrorAssembly(1);
  const leftMirrors = buildWingMirrorAssembly(-1);

  return {
    root,
    materials: mats,
    steeringWheel,
    gearLever,
    handbrakeLever,
    indicatorStalk,
    wiperStalk,
    hangingDice,
    domeLight,
    dashFillLight,
    mirrorRightMain: rightMirrors.mainSurface,
    mirrorRightWide: rightMirrors.wideSurface,
    mirrorLeftMain: leftMirrors.mainSurface,
    mirrorLeftWide: leftMirrors.wideSurface,
    mirrorInterior,
    infotainmentScreen,
    climateDisplay,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of extraMaterials) m.dispose();
      mats.dispose();
    },
  };
}
