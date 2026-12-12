import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAFFIC_SETTINGS,
  TRAFFIC_CATEGORY_ORDER,
  TRAFFIC_CATEGORY_SPECS,
} from '@gameplay/traffic/TrafficConfig';
import { TrafficBehavior } from '@gameplay/traffic/TrafficBehavior';
import { TrafficDensityManager } from '@gameplay/traffic/TrafficDensityManager';
import { TrafficStateMachine } from '@gameplay/traffic/TrafficStateMachine';
import { TrafficWeatherIntegration } from '@gameplay/traffic/TrafficWeatherIntegration';
import { RoadLaneManager } from '@world/roads/RoadLaneManager';
import { RoadManager } from '@world/roads/RoadManager';
import { TrafficRouteGraph } from '@world/roads/TrafficRouteGraph';
import type { WeatherTelemetrySnapshot } from '@world/weather/WeatherTypes';

const ROOT = resolve(__dirname, '..', '..');

const BASE_WEATHER: WeatherTelemetrySnapshot = {
  mode: 'CLEAR',
  modeLabel: 'CLEAR',
  targetMode: 'CLEAR',
  autoWeather: false,
  transitionProgress: 1,
  rainIntensity: 0,
  snowIntensity: 0,
  fogDensity: 1,
  windSpeedKmh: 8,
  surfaceWetness: 0,
  surfaceSnow: 0,
  lightningFlash: 0,
  temperatureC: 16,
  formattedTime: '12:00',
  hour24: 12,
  timePhaseLabel: 'Midday',
  daylightFactor: 1,
  nightFactor: 0,
};

describe('Phase 11: Intelligent AI Traffic & Dynamic Road Vehicle System', () => {
  it('stores all 8 realistic low-to-mid poly traffic GLBs locally within lightweight browser budgets', () => {
    const manifestPath = resolve(ROOT, 'public', 'assets', 'vehicles', 'traffic', 'manifest.json');
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as Record<
      string,
      { file: string; tris: number; kb: number }
    >;

    let totalKb = 0;
    for (const cat of TRAFFIC_CATEGORY_ORDER) {
      const spec = TRAFFIC_CATEGORY_SPECS[cat];
      const rel = spec.modelUrl.replace(/^\//, '');
      const fullPath = resolve(ROOT, 'public', rel);
      expect(existsSync(fullPath)).toBe(true);
      expect(manifest[cat]).toBeDefined();
      expect(manifest[cat]!.tris).toBeLessThan(3500);
      totalKb += manifest[cat]!.kb;
    }
    expect(totalKb).toBeLessThan(600);
  });

  it('generates continuous Indian LHT traffic lanes across hairpins & valid route bounds', () => {
    const roadMgr = new RoadManager();
    const laneMgr = new RoadLaneManager(roadMgr);
    const check = laneMgr.validateContinuity();
    expect(check.valid).toBe(true);
    expect(check.minSeparationM).toBeGreaterThanOrEqual(3.2);

    const hp1 = roadMgr.getHairpins()[0]!;
    const upSample = laneMgr.sampler.sampleLane(hp1.apexDistance, 'uphill');
    const dnSample = laneMgr.sampler.sampleLane(hp1.apexDistance, 'downhill');
    // Uphill (+tangent) and Downhill (-tangent) move in opposing directions on switchbacks
    expect(upSample.tx * dnSample.tx + upSample.tz * dnSample.tz).toBeLessThan(-0.9);
    // Curve-aware speed limit slows down on hairpin turns compared to flat valley straightaways
    const flatStraight = laneMgr.sampler.sampleLane(120, 'uphill');
    expect(upSample.advisedSpeedMs).toBeLessThan(flatStraight.advisedSpeedMs);

    const routeGraph = new TrafficRouteGraph(laneMgr.sampler);
    expect(routeGraph.isValidTrafficDistance(20)).toBe(false); // keeps Base Camp loading bay clear
    expect(routeGraph.isValidTrafficDistance(450)).toBe(true);
    expect(routeGraph.isVehicleCompatibleAt(hp1.apexDistance, 9.6, laneMgr.sampler)).toBe(true);

    laneMgr.dispose();
  });

  it('brakes safely behind stopped vehicles/player, obeys density budgets, and adapts to night/storm weather', () => {
    const roadMgr = new RoadManager();
    const laneMgr = new RoadLaneManager(roadMgr);
    const egoSample = laneMgr.sampler.sampleLane(300, 'uphill');
    const lookSample = laneMgr.sampler.sampleLane(324, 'uphill');

    // Player truck stopped right ahead in ego lane -> AI must decelerate cleanly toward 0
    const lead = TrafficBehavior.findClosestLeadObstacle({
      egoDistanceM: 300,
      egoLane: 'uphill',
      egoLengthM: 4.5,
      egoPos: new THREE.Vector3(egoSample.x, egoSample.y, egoSample.z),
      egoForward: new THREE.Vector3(egoSample.tx, egoSample.ty, egoSample.tz),
      others: [],
      egoId: 'ai_1',
      playerDistanceM: 314,
      playerLane: 'uphill',
      playerLateralM: 1.5,
      playerPos: new THREE.Vector3(
        lookSample.x - egoSample.tx * 8,
        egoSample.y,
        lookSample.z - egoSample.tz * 8,
      ),
      playerSpeedMs: 0,
    });
    expect(lead.hasObstacle).toBe(true);
    expect(lead.isPlayer).toBe(true);

    const stepOut = TrafficBehavior.computeStep({
      dt: 0.1,
      currentSpeedMs: 11,
      spec: TRAFFIC_CATEGORY_SPECS.sedan,
      laneSample: egoSample,
      lookAheadSample: lookSample,
      speedPreferenceScale: 1,
      weatherSpeedScale: 1,
      followingGapScale: 1,
      lead,
    });
    expect(stepOut.braking).toBe(true);
    expect(stepOut.nextSpeedMs).toBeLessThan(11);

    // State machine reaches BLOCKED cleanly after prolonged obstruction
    const sm = new TrafficStateMachine();
    sm.update({
      dt: 0.5,
      speedMs: 8,
      targetSpeedMs: 8,
      hasLeadVehicle: false,
      leadGapM: 99,
      minGapM: 10,
      despawning: false,
    });
    expect(sm.getState()).toBe('CRUISING');
    for (let i = 0; i < 24; i++) {
      sm.update({
        dt: 0.5,
        speedMs: 0,
        targetSpeedMs: 0,
        hasLeadVehicle: true,
        leadGapM: 4,
        minGapM: 10,
        despawning: false,
      });
    }
    expect(sm.getState()).toBe('BLOCKED');

    // Density manager & weather caution integration
    expect(
      TrafficDensityManager.resolveBudget({ ...DEFAULT_TRAFFIC_SETTINGS, enabled: false })
        .maxActive,
    ).toBe(0);
    expect(
      TrafficDensityManager.resolveBudget(DEFAULT_TRAFFIC_SETTINGS, { maxDensity: 'LOW' })
        .maxActive,
    ).toBe(7);

    const stormMods = TrafficWeatherIntegration.computeModifiers({
      ...BASE_WEATHER,
      mode: 'THUNDERSTORM',
      rainIntensity: 0.9,
      fogDensity: 1.8,
      surfaceWetness: 0.95,
      nightFactor: 0.85,
      daylightFactor: 0.2,
    });
    expect(stormMods.headlightsRequired).toBe(true);
    expect(stormMods.speedScale).toBeLessThan(0.8);
    expect(stormMods.followingGapScale).toBeGreaterThan(1.3);

    laneMgr.dispose();
  });
});
