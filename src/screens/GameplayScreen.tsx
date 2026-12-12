import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorOverlay } from '@components/ErrorOverlay';
import { GameCanvas } from '@components/GameCanvas';
import { DrivingHUD } from '@components/hud/DrivingHUD';
import { MobileControls } from '@components/hud/MobileControls';
import { LoadingOverlay } from '@components/LoadingOverlay';
import { PauseMenu } from '@components/PauseMenu';
import { TerrainDebugPanel } from '@components/TerrainDebugPanel';
import type { GameEngine, InspectorTeleportPreset, RouteMinimapData } from '@core/GameEngine';
import type { PhysicsTestSectionId } from '@physics/vehicle/PhysicsTestTrack';
import { createEmptyVehicleTelemetry } from '@physics/vehicle/VehicleTelemetry';
import { useDeviceCapabilities } from '@hooks/useDeviceCapabilities';
import { useFullscreen } from '@hooks/useFullscreen';
import { useGameStore } from '@stores/useGameStore';
import type { CameraMode, EngineTelemetry } from '@/types/engine';
import type { QualityPreset } from '@/types/graphics';
import type { TouchControlKey } from '@/types/input';
import type { RoadDebugFlags } from '@world/roads/RoadTypes';

const SettingsModal = lazy(() =>
  import('@components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ControlsModal = lazy(() =>
  import('@components/ControlsModal').then((m) => ({ default: m.ControlsModal })),
);

const INITIAL_TELEMETRY: EngineTelemetry = {
  fps: 60,
  frameTimeMs: 16.7,
  speedKmh: 0,
  qualityPreset: 'MEDIUM',
  renderScale: 1,
  physicsStatus: 'initializing',
  physicsStepHz: 60,
  cameraMode: 'chase',
  handbrake: false,
  drawCalls: 0,
  triangles: 0,
  workerReady: false,
  activeDynamicBodies: 0,
  collisionCount: 0,
  elevationM: 85,
  slopeDeg: 0,
  surfaceType: 'grass',
  loadedChunks: 0,
  activeColliders: 0,
  pendingTerrainJobs: 0,
  inspectorMode: false,
  inspectorSpeed: 85,
  terrainSeed: 20260714,
  vehicleX: 0,
  vehicleY: 77.05,
  vehicleZ: 6,
  terrainHeightAtVehicle: 76,
  routeLengthM: 7476,
  roadDistanceM: 24,
  roadElevationM: 76,
  roadSlopeDeg: 0,
  roadSegmentIndex: 0,
  hairpinCount: 11,
  activeRoadColliders: 0,
  onRoad: true,
  vegetationInstances: 0,
  vegDrawCalls: 0,
  hdriActive: false,
  postFxMode: 'off',
  physicsMs: 0,
  terrainMs: 0,
  roadMs: 0,
  vegetationMs: 0,
  renderMs: 0,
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
    formattedTime: '15:15',
    hour24: 15.25,
    timePhaseLabel: 'Afternoon',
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
  const qualityPreset = useGameStore((s) => s.qualityPreset);
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const hudVisible = useGameStore((s) => s.hudVisible);
  const cockpitMinimalHud = useGameStore((s) => s.cockpitMinimalHud);
  const touchSteeringStyle = useGameStore((s) => s.touchSteeringStyle);
  const forceTouchControls = useGameStore((s) => s.forceTouchControls);

  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const setQualityPreset = useGameStore((s) => s.setQualityPreset);
  const setShowPhysicsDebug = useGameStore((s) => s.setShowPhysicsDebug);
  const setHudVisible = useGameStore((s) => s.setHudVisible);
  const setCargoPreset = useGameStore((s) => s.setCargoPreset);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const startSession = useGameStore((s) => s.startSession);

  const engineRef = useRef<GameEngine | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(INITIAL_TELEMETRY);
  const [routeData, setRouteData] = useState<RouteMinimapData | null>(null);
  const [showDevStats, setShowDevStats] = useState(false);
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
    }
  }, [status, sessionKey]);

  const handleEngineMount = useCallback((engine: GameEngine | null) => {
    engineRef.current = engine;
    if (engine) {
      setRouteData(engine.getRouteMinimapData());
    }
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause('user');
  }, []);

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

  const handleTogglePhysicsTestMode = useCallback(() => {
    engineRef.current?.togglePhysicsTestMode('flat');
  }, []);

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

  const handleSelectQuality = useCallback(
    (preset: QualityPreset) => {
      setQualityPreset(preset, true);
    },
    [setQualityPreset],
  );

  const handleTouchControl = useCallback((key: TouchControlKey, active: boolean) => {
    engineRef.current?.setTouchControl(key, active);
  }, []);

  const handleRetry = useCallback(() => {
    startSession();
    setSessionKey((k) => k + 1);
  }, [startSession]);

  return (
    <div className="gameplay-screen">
      <GameCanvas key={sessionKey} onEngineMount={handleEngineMount} onTelemetry={setTelemetry} />

      {(status === 'playing' || status === 'paused') && (
        <DrivingHUD
          telemetry={telemetry}
          routeData={routeData}
          hudVisible={hudVisible}
          cockpitMinimalHud={cockpitMinimalHud}
          showDevStats={showDevStats}
          showPhysicsDebug={showPhysicsDebug}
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
          onToggleHudVisible={() => setHudVisible(!hudVisible)}
          onToggleDevStats={() => setShowDevStats((v) => !v)}
          onToggleInspector={handleToggleInspector}
          onTogglePhysicsDebug={handleTogglePhysicsDebug}
          onTogglePhysicsTestMode={handleTogglePhysicsTestMode}
          onSelectQuality={handleSelectQuality}
          onToggleFullscreen={() => void toggleFullscreen()}
        />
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
            <button type="button" className="menu-btn" onClick={returnToMenu}>
              Return to Main Menu
            </button>
          </div>
        </div>
      )}

      {status === 'paused' && !contextLost && activeModal === 'none' && (
        <PauseMenu
          qualityPreset={qualityPreset}
          showPhysicsDebug={showPhysicsDebug}
          onResume={handleResume}
          onResetVehicle={handleResetVehicle}
          onSelectQuality={handleSelectQuality}
          onTogglePhysicsDebug={handleTogglePhysicsDebug}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenControls={() => setActiveModal('controls')}
          onReturnToMenu={returnToMenu}
        />
      )}

      {status === 'error' && error && (
        <ErrorOverlay error={error} onRetry={handleRetry} onReturnToMenu={returnToMenu} />
      )}

      <Suspense fallback={null}>
        {activeModal === 'settings' && <SettingsModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'controls' && <ControlsModal onClose={() => setActiveModal('none')} />}
      </Suspense>
    </div>
  );
}
