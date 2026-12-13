import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { CinematicIntroOverlay } from '@components/CinematicIntroOverlay';
import { ErrorOverlay } from '@components/ErrorOverlay';
import { GameCanvas } from '@components/GameCanvas';
import { DrivingHUD } from '@components/hud/DrivingHUD';
import { MobileControls } from '@components/hud/MobileControls';
import { LoadingOverlay } from '@components/LoadingOverlay';
import { MissionCompleteModal } from '@components/MissionCompleteModal';
import { PauseMenu } from '@components/PauseMenu';
import { PerformanceDebugPanel } from '@components/PerformanceDebugPanel';
import { TerrainDebugPanel } from '@components/TerrainDebugPanel';
import type { GameEngine, InspectorTeleportPreset, RouteMinimapData } from '@core/GameEngine';
import type { ActiveMissionSnapshot, MissionCompletionSummary } from '@gameplay/missions';
import { getContractById } from '@gameplay/story/StoryData';
import type { DialogueEntry } from '@gameplay/story/StoryEventManager';
import type { PhysicsTestSectionId } from '@physics/vehicle/PhysicsTestTrack';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import { useDeviceCapabilities } from '@hooks/useDeviceCapabilities';
import { useFullscreen } from '@hooks/useFullscreen';
import { useCareerStore } from '@stores/useCareerStore';
import { useGameStore } from '@stores/useGameStore';
import type { CameraMode, EngineTelemetry } from '@/types/engine';
import type { GraphicsTier } from '@/types/graphics';
import type { TouchControlKey } from '@/types/input';
import type { RoadDebugFlags } from '@world/roads/RoadTypes';

const SettingsModal = lazy(() =>
  import('@components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ControlsModal = lazy(() =>
  import('@components/ControlsModal').then((m) => ({ default: m.ControlsModal })),
);
const ContractsModal = lazy(() =>
  import('@components/ContractsModal').then((m) => ({ default: m.ContractsModal })),
);
const GarageModal = lazy(() =>
  import('@components/GarageModal').then((m) => ({ default: m.GarageModal })),
);

const INITIAL_TELEMETRY: EngineTelemetry = {
  fps: 60,
  avgFps: 60,
  onePercentLowFps: 60,
  frameTimeMs: 16.7,
  speedKmh: 0,
  qualityPreset: 'HIGH',
  graphicsTier: 'HIGH',
  autoQuality: true,
  renderScale: 1,
  rendererType: 'WebGL 2',
  gpuRendererName: 'Detecting GPU...',
  webgpuSupported: false,
  loadedTextures: 0,
  loadedGeometries: 0,
  physicsStatus: 'initializing',
  physicsStepHz: 60,
  cameraMode: 'chase',
  handbrake: false,
  drawCalls: 0,
  triangles: 0,
  workerReady: false,
  activeDynamicBodies: 0,
  collisionCount: 0,
  elevationM: 76,
  slopeDeg: 0,
  surfaceType: 'grass',
  loadedChunks: 0,
  activeColliders: 0,
  pendingTerrainJobs: 0,
  inspectorMode: false,
  inspectorSpeed: 85,
  terrainSeed: 20260714,
  vehicleX: -15,
  vehicleY: 77.2,
  vehicleZ: 24.5,
  terrainHeightAtVehicle: 76,
  routeLengthM: 7476,
  roadDistanceM: 24,
  roadElevationM: 76,
  roadSlopeDeg: 0,
  roadSegmentIndex: 0,
  hairpinCount: 11,
  activeRoadColliders: 0,
  onRoad: false,
  vegetationInstances: 0,
  vegDrawCalls: 0,
  hdriActive: false,
  postFxMode: 'off',
  physicsMs: 0,
  terrainMs: 0,
  roadMs: 0,
  vegetationMs: 0,
  renderMs: 0,
  trafficActiveCount: 0,
  memoryUsedMb: null,
  inGarageBay: false,
  nearCargoBay: false,
  physicsTestMode: false,
  headingDeg: 0,
  wiperMode: 'off',
  headlightsOn: true,
  headlightMode: 'low',
  turnSignal: 'off',
  hazardLightsOn: false,
  mirrorsActive: false,
  mirrorFpsHz: 0,
  hornActive: false,
  weather: {
    mode: 'CLEAR',
    modeLabel: 'CLEAR',
    targetMode: 'CLEAR',
    autoWeather: true,
    transitionProgress: 1,
    rainIntensity: 0,
    snowIntensity: 0,
    fogDensity: 1,
    windSpeedKmh: 7,
    surfaceWetness: 0,
    surfaceSnow: 0,
    lightningFlash: 0,
    temperatureC: 17.5,
    formattedTime: '09:30',
    hour24: 9.5,
    timePhaseLabel: 'Morning',
    daylightFactor: 1,
    nightFactor: 0,
  },
  vehicle: createEmptyVehicleTelemetry(),
};

export function GameplayScreen() {
  const status = useGameStore((s) => s.status);
  const loadingProgress = useGameStore((s) => s.loadingProgress);
  const loadingLabel = useGameStore((s) => s.loadingLabel);
  const error = useGameStore((s) => s.error);
  const contextLost = useGameStore((s) => s.contextLost);
  const activeModal = useGameStore((s) => s.activeModal);
  const graphicsTier = useGameStore((s) => s.graphicsTier);
  const autoQuality = useGameStore((s) => s.autoQuality);
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const showPerfPanel = useGameStore((s) => s.showPerfPanel);
  const hudVisible = useGameStore((s) => s.hudVisible);
  const cockpitMinimalHud = useGameStore((s) => s.cockpitMinimalHud);
  const touchSteeringStyle = useGameStore((s) => s.touchSteeringStyle);
  const forceTouchControls = useGameStore((s) => s.forceTouchControls);
  const startWithIntro = useGameStore((s) => s.startWithIntro);

  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const setGraphicsTier = useGameStore((s) => s.setGraphicsTier);
  const setAutoQuality = useGameStore((s) => s.setAutoQuality);
  const setShowPhysicsDebug = useGameStore((s) => s.setShowPhysicsDebug);
  const setShowPerfPanel = useGameStore((s) => s.setShowPerfPanel);
  const setHudVisible = useGameStore((s) => s.setHudVisible);
  const setCargoPreset = useGameStore((s) => s.setCargoPreset);
  const setStartWithIntro = useGameStore((s) => s.setStartWithIntro);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const startSession = useGameStore((s) => s.startSession);

  const moneyInr = useCareerStore((s) => s.moneyInr);
  const selectedContractId = useCareerStore((s) => s.selectedContractId);
  const markIntroCompleted = useCareerStore((s) => s.markIntroCompleted);
  const selectContract = useCareerStore((s) => s.selectContract);
  const recordDeliveryCompletion = useCareerStore((s) => s.recordDeliveryCompletion);
  const addDrivenDistance = useCareerStore((s) => s.addDrivenDistance);
  const syncTruckVitals = useCareerStore((s) => s.syncTruckVitals);

  const engineRef = useRef<GameEngine | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(INITIAL_TELEMETRY);
  const [mission, setMission] = useState<ActiveMissionSnapshot | null>(null);
  const [showIntro, setShowIntro] = useState(startWithIntro);
  const [dialogue, setDialogue] = useState<DialogueEntry | null>(null);
  const [notification, setNotification] = useState<{
    title: string;
    body: string;
    tone?: 'info' | 'success' | 'warning';
  } | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    summary: MissionCompletionSummary;
    nextContractId: string | null;
    newChapterUnlocked: number | null;
  } | null>(null);

  const [routeData, setRouteData] = useState<RouteMinimapData | null>(null);
  const [isCompactViewport, setIsCompactViewport] = useState(
    typeof window !== 'undefined' ? window.innerWidth <= 720 : false,
  );
  const [terrainWireframe, setTerrainWireframe] = useState(false);
  const [showChunkBounds, setShowChunkBounds] = useState(false);
  const [trafficLanesDebug, setTrafficLanesDebug] = useState(false);
  const [roadDebugFlags, setRoadDebugFlags] = useState<RoadDebugFlags>({
    showCenterline: false,
    showBoundaries: false,
    showCorridor: false,
    showCheckpoints: false,
  });

  const { isFullscreen, isSupported, toggleFullscreen } = useFullscreen();
  const { isTouchDevice } = useDeviceCapabilities();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsCompactViewport(window.innerWidth <= 720);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (status === 'playing' && engineRef.current) {
      setRouteData(engineRef.current.getRouteMinimapData());
      setMission(engineRef.current.getMissionSnapshot());
    }
  }, [status, sessionKey]);

  // Periodically persist driven distance & truck vitals (every 4s, zero per-frame React churn)
  useEffect(() => {
    if (status !== 'playing') return;
    const id = window.setInterval(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const km = eng.consumePendingDrivenKm();
      if (km > 0.01) {
        addDrivenDistance(km);
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [status, addDrivenDistance]);

  const handleEngineMount = useCallback((engine: GameEngine | null) => {
    engineRef.current = engine;
    if (engine) {
      setRouteData(engine.getRouteMinimapData());
      setMission(engine.getMissionSnapshot());
    }
  }, []);

  const handleMissionCompleted = useCallback(
    (summary: MissionCompletionSummary) => {
      const res = recordDeliveryCompletion({
        contractId: summary.contractId,
        payoutInr: summary.totalPayoutInr,
        distanceKm: summary.distanceKm,
        xpGain: summary.xpGain,
        reputationGain: summary.reputationGain,
        fuelPct: telemetry.vehicle.fuelPct,
        conditionPct: telemetry.vehicle.vehicleConditionPct,
        destinationId: mission?.destinationId ?? 'rampur-store',
      });
      setCompletionModal({
        summary,
        nextContractId: res.nextContractId,
        newChapterUnlocked: res.newChapterUnlocked,
      });
    },
    [recordDeliveryCompletion, telemetry.vehicle.fuelPct, telemetry.vehicle.vehicleConditionPct, mission?.destinationId],
  );

  const handleMissionNotification = useCallback(
    (notice: { title: string; body: string; tone?: 'info' | 'success' | 'warning' }) => {
      setNotification(notice);
    },
    [],
  );

  useEffect(() => {
    if (!notification) return;
    const t = window.setTimeout(() => setNotification(null), 5200);
    return () => window.clearTimeout(t);
  }, [notification]);

  const handleCompleteIntro = useCallback(() => {
    setShowIntro(false);
    setStartWithIntro(false);
    markIntroCompleted();
    engineRef.current?.finishCinematicIntro();
  }, [setStartWithIntro, markIntroCompleted]);

  const handlePause = useCallback(() => {
    syncTruckVitals(telemetry.vehicle.fuelPct, telemetry.vehicle.vehicleConditionPct);
    engineRef.current?.pause('user');
  }, [syncTruckVitals, telemetry.vehicle.fuelPct, telemetry.vehicle.vehicleConditionPct]);

  const handleResume = useCallback(() => {
    setActiveModal('none');
    engineRef.current?.resume();
  }, [setActiveModal]);

  const handleResetVehicle = useCallback(() => {
    engineRef.current?.resetVehicle();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleSelectCameraMode = useCallback((mode: Exclude<CameraMode, 'inspector'>) => {
    engineRef.current?.setCameraMode(mode);
  }, []);

  const handleToggleWipers = useCallback(() => {
    engineRef.current?.cycleWipers();
  }, []);

  const handleToggleHeadlights = useCallback(() => {
    engineRef.current?.toggleHeadlights();
  }, []);

  const handleTriggerHorn = useCallback(() => {
    engineRef.current?.triggerHorn();
  }, []);

  const handleStartEngine = useCallback(() => {
    engineRef.current?.startEngine();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.triggerInteractAction();
  }, []);

  const handleAcceptContractInGame = useCallback(
    (contractId: string) => {
      selectContract(contractId);
      setCompletionModal(null);
      setActiveModal('none');
      engineRef.current?.startContract(contractId, false);
      engineRef.current?.resume();
    },
    [selectContract, setActiveModal],
  );

  const handleSyncVitalsToEngine = useCallback(() => {
    const career = useCareerStore.getState();
    const eng = engineRef.current;
    if (!eng) return;
    if (career.truckFuelPct >= 99) eng.refuelVehicle();
    if (career.truckConditionPct >= 99) eng.repairVehicle();
  }, []);

  const handleAnalogSteer = useCallback((value: number | null) => {
    engineRef.current?.setTouchAnalogSteer(value);
  }, []);

  const handleToggleInspector = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setInspectorMode(!engine.isInspectorMode());
  }, []);

  const handleToggleWireframe = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !engine.isTerrainWireframe();
    engine.setTerrainWireframe(next);
    setTerrainWireframe(next);
  }, []);

  const handleToggleChunkBounds = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !engine.isShowChunkBounds();
    engine.setShowChunkBounds(next);
    setShowChunkBounds(next);
  }, []);

  const handleInspectorSpeed = useCallback((speed: number) => {
    engineRef.current?.setInspectorSpeed(speed);
  }, []);

  const handleTeleport = useCallback((preset: InspectorTeleportPreset) => {
    engineRef.current?.teleportInspector(preset);
  }, []);

  const handleTogglePhysicsDebug = useCallback(() => {
    setShowPhysicsDebug(!showPhysicsDebug);
  }, [setShowPhysicsDebug, showPhysicsDebug]);

  const handleTeleportTestSection = useCallback((section: PhysicsTestSectionId) => {
    engineRef.current?.teleportPhysicsTestSection(section);
  }, []);

  const handleToggleRoadDebug = useCallback((flag: keyof RoadDebugFlags) => {
    const engine = engineRef.current;
    if (!engine) return;
    const current = engine.getRoadDebugFlags();
    const updated = engine.setRoadDebugFlags({ [flag]: !current[flag] });
    setRoadDebugFlags(updated);
  }, []);

  const handleSelectTier = useCallback(
    (tier: GraphicsTier) => {
      setGraphicsTier(tier, true);
    },
    [setGraphicsTier],
  );

  const handleSelectAutoQuality = useCallback(() => {
    setAutoQuality(true);
  }, [setAutoQuality]);

  const handleTouchControl = useCallback((key: TouchControlKey, active: boolean) => {
    engineRef.current?.setTouchControl(key, active);
  }, []);

  const handleRetry = useCallback(() => {
    startSession();
    setSessionKey((k) => k + 1);
  }, [startSession]);

  const handleReturnToMenu = useCallback(() => {
    syncTruckVitals(telemetry.vehicle.fuelPct, telemetry.vehicle.vehicleConditionPct);
    returnToMenu();
  }, [syncTruckVitals, telemetry.vehicle.fuelPct, telemetry.vehicle.vehicleConditionPct, returnToMenu]);

  const activeContract = getContractById(selectedContractId);

  return (
    <div className="gameplay-screen">
      <GameCanvas
        key={sessionKey}
        onEngineMount={handleEngineMount}
        onTelemetry={setTelemetry}
        onMissionUpdate={setMission}
        onMissionCompleted={handleMissionCompleted}
        onStoryDialogue={setDialogue}
        onMissionNotification={handleMissionNotification}
        onYardGarageRequested={() => setActiveModal('garage')}
      />

      {status === 'playing' && showIntro && (
        <CinematicIntroOverlay contract={activeContract} onComplete={handleCompleteIntro} />
      )}

      {(status === 'playing' || status === 'paused') && !showIntro && (
        <DrivingHUD
          telemetry={telemetry}
          mission={mission}
          moneyInr={moneyInr}
          routeData={routeData}
          hudVisible={hudVisible}
          cockpitMinimalHud={cockpitMinimalHud}
          showPerfPanel={showPerfPanel}
          isFullscreen={isFullscreen}
          fullscreenSupported={isSupported}
          isCompactViewport={isCompactViewport}
          onPause={handlePause}
          onResetVehicle={handleResetVehicle}
          onCycleCamera={handleCycleCamera}
          onSelectCameraMode={handleSelectCameraMode}
          onToggleWipers={handleToggleWipers}
          onToggleHeadlights={handleToggleHeadlights}
          onTriggerHorn={handleTriggerHorn}
          onStartEngine={handleStartEngine}
          onInteract={handleInteract}
          onOpenGarage={() => setActiveModal('garage')}
          onOpenContracts={() => setActiveModal('contracts')}
          onToggleHudVisible={() => setHudVisible(!hudVisible)}
          onTogglePerfPanel={() => setShowPerfPanel(!showPerfPanel)}
          onToggleInspector={handleToggleInspector}
          onToggleFullscreen={() => void toggleFullscreen()}
        />
      )}

      {status === 'playing' && showPerfPanel && (
        <PerformanceDebugPanel telemetry={telemetry} onClose={() => setShowPerfPanel(false)} />
      )}

      {status === 'playing' && notification && !showIntro && (
        <div
          className={`tlh-toast tlh-toast--${notification.tone ?? 'info'}`}
          role="status"
          data-testid="mission-toast"
        >
          <strong>{notification.title}</strong>
          <span>{notification.body}</span>
        </div>
      )}

      {status === 'playing' && dialogue && !showIntro && (
        <div className="tlh-dialogue-bar" role="status">
          <div className="tlh-dialogue-speaker">
            <strong>{dialogue.speaker}</strong> · <span>{dialogue.role}</span>
          </div>
          <div className="tlh-dialogue-text">“{dialogue.text}”</div>
        </div>
      )}

      {status === 'playing' && telemetry.inspectorMode && (
        <TerrainDebugPanel
          telemetry={telemetry}
          wireframe={terrainWireframe}
          showChunkBounds={showChunkBounds}
          showPhysicsDebug={showPhysicsDebug}
          roadDebugFlags={roadDebugFlags}
          onToggleWireframe={handleToggleWireframe}
          onToggleChunkBounds={handleToggleChunkBounds}
          onTogglePhysicsDebug={handleTogglePhysicsDebug}
          onToggleRoadDebug={handleToggleRoadDebug}
          onSpeedChange={handleInspectorSpeed}
          onTeleport={handleTeleport}
          onSelectCargoPreset={setCargoPreset}
          onRefuel={() => engineRef.current?.refuelVehicle()}
          onRepair={() => engineRef.current?.repairVehicle()}
          onTeleportTestSection={handleTeleportTestSection}
          onSetWeatherImmediate={(mode) => engineRef.current?.setWeatherMode(mode, true)}
          onSetTimePreset={(preset) => {
            engineRef.current?.setTimePreset(preset);
          }}
          trafficLanesDebug={trafficLanesDebug}
          onToggleTrafficLanes={() => {
            const eng = engineRef.current;
            if (!eng) return;
            const next = !trafficLanesDebug;
            eng.setTrafficDebugLanes(next);
            setTrafficLanesDebug(next);
          }}
          onExitInspector={() => engineRef.current?.setInspectorMode(false)}
        />
      )}

      {status === 'playing' &&
        !showIntro &&
        (isTouchDevice || forceTouchControls) &&
        !telemetry.inspectorMode && (
          <MobileControls
            steeringStyle={touchSteeringStyle}
            handbrakeActive={telemetry.handbrake || telemetry.vehicle.handbrake}
            headlightsOn={telemetry.headlightsOn}
            onTouchControl={handleTouchControl}
            onAnalogSteer={handleAnalogSteer}
            onHorn={handleTriggerHorn}
            onToggleHeadlights={handleToggleHeadlights}
            onToggleWipers={handleToggleWipers}
            onCycleCamera={handleCycleCamera}
            onPause={handlePause}
          />
        )}

      {status === 'loading' && <LoadingOverlay ratio={loadingProgress} label={loadingLabel} />}

      {contextLost && status !== 'error' && (
        <div className="overlay-backdrop" role="status">
          <div className="panel-card" style={{ maxWidth: 420 }}>
            <div className="menu-eyebrow" style={{ color: 'var(--status-warn)' }}>
              WEBGL CONTEXT LOST
            </div>
            <h2 className="panel-title">Recovering Graphics Context</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              The browser suspended the WebGL context. Simulation is paused until GPU resources are
              restored.
            </p>
            <button type="button" className="menu-btn" onClick={handleReturnToMenu}>
              Return to Main Menu
            </button>
          </div>
        </div>
      )}

      {completionModal && (
        <MissionCompleteModal
          summary={completionModal.summary}
          nextContractId={completionModal.nextContractId}
          newChapterUnlocked={completionModal.newChapterUnlocked}
          onStartNextContract={handleAcceptContractInGame}
          onOpenGarage={() => {
            setCompletionModal(null);
            setActiveModal('garage');
          }}
          onContinueFreeDrive={() => setCompletionModal(null)}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {status === 'paused' && !contextLost && activeModal === 'none' && !completionModal && (
        <PauseMenu
          graphicsTier={graphicsTier}
          autoQuality={autoQuality}
          showPhysicsDebug={showPhysicsDebug}
          onResume={handleResume}
          onResetVehicle={handleResetVehicle}
          onSelectTier={handleSelectTier}
          onSelectAutoQuality={handleSelectAutoQuality}
          onTogglePhysicsDebug={handleTogglePhysicsDebug}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenControls={() => setActiveModal('controls')}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {status === 'error' && error && (
        <ErrorOverlay error={error} onRetry={handleRetry} onReturnToMenu={handleReturnToMenu} />
      )}

      <Suspense fallback={null}>
        {activeModal === 'contracts' && (
          <ContractsModal
            onClose={() => setActiveModal('none')}
            onAcceptContract={handleAcceptContractInGame}
          />
        )}
        {activeModal === 'garage' && (
          <GarageModal
            onClose={() => setActiveModal('none')}
            onSyncVehicleVitals={handleSyncVitalsToEngine}
          />
        )}
        {activeModal === 'settings' && <SettingsModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'controls' && <ControlsModal onClose={() => setActiveModal('none')} />}
      </Suspense>
    </div>
  );
}
