import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '@core/EventBus';
import { TimeManager } from '@core/TimeManager';
import { MissionManager } from '@gameplay/missions';
import {
  GAME_TAGLINE,
  GAME_TITLE,
  STORY_CHAPTERS,
  TRANSPORT_CONTRACTS,
  getContractById,
} from '@gameplay/story/StoryData';
import { StoryEventManager } from '@gameplay/story/StoryEventManager';
import {
  GRAPHICS_TIER_ORDER,
  QUALITY_PROFILES,
  QualityManager,
} from '@optimization/QualityManager';
import { useCareerStore } from '@stores/useCareerStore';
import { buildIndianTruckExteriorDetails } from '@vehicles/IndianTruckExteriorDetail';
import { SharmaTransportYard } from '@world/yard/SharmaTransportYard';

describe('THE LAST HIGHWAY — Story, Career, Yard & Mission Systems', () => {
  it('defines THE LAST HIGHWAY identity, 6 story chapters, and The First Delivery contract', () => {
    expect(GAME_TITLE).toBe('THE LAST HIGHWAY');
    expect(GAME_TAGLINE).toBe('Every delivery has a story. Every road has a secret.');
    expect(STORY_CHAPTERS.length).toBe(6);
    expect(STORY_CHAPTERS[0]?.title).toBe('A New Beginning');
    expect(STORY_CHAPTERS[5]?.title).toBe('The Unknown Destination');

    const first = getContractById('ch1-first-delivery');
    expect(first.title).toBe('The First Delivery');
    expect(first.originLabel).toBe('Sharma Transport Yard');
    expect(first.destinationLabel).toBe('Rampur General Store');
    expect(first.distanceKm).toBe(5.0);
    expect(first.rewardInr).toBe(2500);
    expect(TRANSPORT_CONTRACTS.length).toBeGreaterThanOrEqual(6);
  });

  it('manages persistent career economy, upgrades, liveries, and chapter unlocks', () => {
    const store = useCareerStore.getState();
    store.startNewCareer();
    expect(useCareerStore.getState().hasSave).toBe(true);
    expect(useCareerStore.getState().moneyInr).toBe(1500);
    expect(useCareerStore.getState().currentChapter).toBe(1);

    // Complete first delivery -> earns ₹2,500, unlocks Chapter 2
    const res = store.recordDeliveryCompletion({
      contractId: 'ch1-first-delivery',
      payoutInr: 2500,
      distanceKm: 5.0,
      xpGain: 150,
      reputationGain: 12,
      fuelPct: 84,
      conditionPct: 95,
      destinationId: 'rampur-store',
    });
    expect(res.newChapterUnlocked).toBe(2);
    expect(useCareerStore.getState().moneyInr).toBe(4000);
    expect(useCareerStore.getState().completedDeliveries).toBe(1);
    expect(useCareerStore.getState().currentChapter).toBe(2);

    // Purchase engine upgrade (₹2,000)
    expect(store.purchaseUpgrade('engine')).toBe(true);
    expect(useCareerStore.getState().upgrades.engineLevel).toBe(1);
    expect(useCareerStore.getState().moneyInr).toBe(2000);

    // Purchase Royal Blue livery (₹1,800)
    expect(store.selectOrBuyLivery('royal-blue')).toBe(true);
    expect(useCareerStore.getState().upgrades.paintLivery).toBe('royal-blue');
    expect(useCareerStore.getState().moneyInr).toBe(200);
  });

  it('progresses MissionManager cleanly through The First Delivery lifecycle', () => {
    const bus = new EventBus();
    const mm = new MissionManager(bus, 'ch1-first-delivery');
    const cargoBay = new THREE.Vector3(-15, 76.16, 7);
    const yardExit = new THREE.Vector3(-7, 76.16, -6.5);
    const dest = new THREE.Vector3(1400, 320, -900);

    mm.startContract(
      'ch1-first-delivery',
      { cargoBayPos: cargoBay, yardExitPos: yardExit, destinationPos: dest },
      { withIntro: true, currentFuelPct: 92 },
    );
    expect(mm.getPhase()).toBe('intro');

    mm.finishIntro();
    expect(mm.getPhase()).toBe('start_engine');

    // Step 1: Engine starts
    mm.update({
      dt: 0.1,
      truckPos: new THREE.Vector3(-15, 76.2, 24),
      truckHeadingDeg: 0,
      speedKmh: 0,
      engineRunning: true,
      fuelPct: 92,
      roadDistanceM: 24,
      lookAheadPoint: null,
    });
    expect(mm.getPhase()).toBe('load_cargo');

    // Step 2: Pull into warehouse bay & stop -> cargo loads
    const loadTick = mm.update({
      dt: 0.1,
      truckPos: new THREE.Vector3(-15, 76.2, 7.5),
      truckHeadingDeg: 0,
      speedKmh: 1,
      engineRunning: true,
      fuelPct: 91.5,
      roadDistanceM: 32,
      lookAheadPoint: null,
    });
    expect(loadTick.cargoLoadedJustNow).toBe(true);
    expect(mm.getPhase()).toBe('exit_yard');

    // Step 3: Exit Sharma Transport Yard onto NH-58
    mm.update({
      dt: 0.1,
      truckPos: new THREE.Vector3(-6.5, 76.2, -7),
      truckHeadingDeg: 0,
      speedKmh: 18,
      engineRunning: true,
      fuelPct: 91,
      roadDistanceM: 58,
      lookAheadPoint: { x: 0, z: -80 },
    });
    expect(mm.getPhase()).toBe('en_route');

    // Step 4: Approach Rampur General Store
    mm.update({
      dt: 0.1,
      truckPos: new THREE.Vector3(1380, 320, -900),
      truckHeadingDeg: 90,
      speedKmh: 25,
      engineRunning: true,
      fuelPct: 82,
      roadDistanceM: 4960,
      lookAheadPoint: { x: 1400, z: -900 },
    });
    expect(mm.getPhase()).toBe('park_delivery');

    // Step 5: Stop inside delivery bay for 0.5s -> mission complete
    const completeTick = mm.update({
      dt: 0.6,
      truckPos: new THREE.Vector3(1400, 320, -900),
      truckHeadingDeg: 90,
      speedKmh: 0.5,
      engineRunning: true,
      fuelPct: 81.5,
      roadDistanceM: 5000,
      lookAheadPoint: { x: 1400, z: -900 },
    });
    expect(mm.getPhase()).toBe('completed');
    expect(completeTick.completedJustNow).not.toBeNull();
    expect(completeTick.completedJustNow?.baseRewardInr).toBe(2500);
    expect(completeTick.completedJustNow?.totalPayoutInr).toBe(2750); // includes 10% integrity bonus
  });

  it('keeps all future horror & mystery events strictly disabled in StoryEventManager while firing dispatch dialogue', () => {
    const bus = new EventBus();
    const dialogues: string[] = [];
    bus.on('story:dialogue', (d) => dialogues.push(d.id));

    const mgr = new StoryEventManager(bus);
    expect(mgr.getExpansionFlags().horrorEventsEnabled).toBe(false);
    expect(mgr.getExpansionFlags().mysteryMissionsEnabled).toBe(false);

    // Register a future horror trigger and confirm it never fires
    mgr.registerTrigger({
      id: 'future-horror-test',
      category: 'horror',
      minChapter: 1,
      roadDistanceM: 100,
      radiusM: 50,
      oneShot: true,
      dialogue: {
        id: 'horror-should-not-fire',
        speaker: 'Unknown',
        role: 'Test',
        text: 'Blocked',
        durationS: 3,
      },
    });

    mgr.update(0.1, 70, 10.0);
    expect(dialogues).toContain('dlg-ch1-yard-exit');
    expect(dialogues).not.toContain('horror-should-not-fire');
  });

  it('builds SharmaTransportYard with valid finite geometry, ground pad, and unobstructed spawn bay', () => {
    const scene = new THREE.Scene();
    const yard = new SharmaTransportYard();
    yard.init(scene, QUALITY_PROFILES.MEDIUM);

    const spawn = yard.getTruckSpawnPose(1.1);
    expect(Number.isFinite(spawn.position[0])).toBe(true);
    expect(Number.isFinite(spawn.position[1])).toBe(true);
    expect(Number.isFinite(spawn.position[2])).toBe(true);
    expect(yard.getColliderSpecs().length).toBeGreaterThanOrEqual(6);

    // Confirm no non-ground building collider overlaps the truck spawn point
    for (const col of yard.getColliderSpecs()) {
      if (col.tag.startsWith('surface:')) continue;
      const dx = Math.abs(col.position[0] - spawn.position[0]);
      const dz = Math.abs(col.position[2] - spawn.position[2]);
      const overlaps = dx < col.halfExtents[0] + 1.5 && dz < col.halfExtents[2] + 3.0;
      expect(overlaps).toBe(false);
    }

    // Confirm reference architectural landmarks are mounted
    expect(yard.group.getObjectByName('SharmaTransportOffice')).toBeTruthy();
    expect(yard.group.getObjectByName('SharmaIndustrialWarehouse')).toBeTruthy();
    expect(yard.group.getObjectByName('SharmaOrangeGateway')).toBeTruthy();
    expect(yard.group.getObjectByName('SharmaYardHedgeShrubs')).toBeTruthy();

    yard.dispose();
  });

  it('supports 5-tier adaptive graphics presets, 1% low FPS tracking, and upgraded truck exterior details', () => {
    expect(GRAPHICS_TIER_ORDER).toEqual([
      'ULTRA_PERFORMANCE',
      'PERFORMANCE',
      'BALANCED',
      'HIGH',
      'ULTRA',
    ]);
    const qm = new QualityManager('MEDIUM', true, false);
    const up = qm.setTier('ULTRA_PERFORMANCE', true);
    expect(up.renderScale).toBe(0.65);
    expect(up.shadowsEnabled).toBe(false);
    const high = qm.setTier('HIGH', true);
    expect(high.renderScale).toBe(1.0);
    expect(high.shadowMapSize).toBe(1024);

    // Verify 1% low FPS tracks slowest frame spikes accurately
    const tm = new TimeManager();
    let now = 1000;
    tm.advance(now);
    for (let i = 0; i < 24; i++) {
      now += i === 10 ? 50 : 16.67; // one 50ms spike (~20 FPS)
      tm.advance(now);
    }
    expect(tm.getOnePercentLowFps()).toBeLessThan(tm.getFps());
    expect(tm.getOnePercentLowFps()).toBeGreaterThan(15);

    // Verify upgraded Indian truck exterior bundle mounts and disposes cleanly
    const truckExt = buildIndianTruckExteriorDetails();
    expect(truckExt.group.getObjectByName('RearNumberPlate')).toBeTruthy();
    expect(truckExt.group.getObjectByName('RearHornOkPleasePanel')).toBeTruthy();
    expect(truckExt.group.getObjectByName('VehicleContactShadow')).toBeTruthy();
    truckExt.dispose();
  });
});
