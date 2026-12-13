import { memo } from 'react';
import type { RouteMinimapData } from '@core/GameEngine';
import type { ActiveMissionSnapshot } from '@gameplay/missions';
import { formatInr } from '@gameplay/story/StoryData';
import type { CameraMode, EngineTelemetry } from '@/types/engine';
import { FuelIndicator } from './FuelIndicator';
import { GearIndicator } from './GearIndicator';
import { RouteMinimap } from './RouteMinimap';
import { Speedometer } from './Speedometer';
import { Tachometer } from './Tachometer';
import { VehicleIndicators } from './VehicleIndicators';

interface DrivingHUDProps {
  telemetry: EngineTelemetry;
  mission: ActiveMissionSnapshot | null;
  moneyInr: number;
  routeData: RouteMinimapData | null;
  hudVisible: boolean;
  cockpitMinimalHud: boolean;
  showPerfPanel: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  isCompactViewport: boolean;
  onPause: () => void;
  onResetVehicle: () => void;
  onCycleCamera: () => void;
  onSelectCameraMode: (mode: Exclude<CameraMode, 'inspector'>) => void;
  onToggleWipers: () => void;
  onToggleHeadlights: () => void;
  onTriggerHorn: () => void;
  onStartEngine: () => void;
  onInteract: () => void;
  onOpenGarage: () => void;
  onOpenContracts: () => void;
  onToggleHudVisible: () => void;
  onTogglePerfPanel: () => void;
  onToggleInspector: () => void;
  onToggleFullscreen: () => void;
}

const CAMERA_SHORT_LABELS: Record<CameraMode, string> = {
  cockpit: 'COCKPIT',
  chase: 'CHASE',
  hood: 'BONNET',
  front: 'CINEMATIC',
  side: 'SIDE',
  reverse: 'REVERSE',
  orbit: 'ORBIT',
  inspector: 'INSPECTOR',
};

const QUICK_CAMERA_OPTIONS: Array<{ mode: Exclude<CameraMode, 'inspector'>; label: string }> = [
  { mode: 'cockpit', label: '1 · Cockpit' },
  { mode: 'chase', label: '2 · Chase' },
  { mode: 'hood', label: '3 · Bonnet' },
  { mode: 'front', label: '4 · Cinematic' },
  { mode: 'side', label: '5 · Side' },
  { mode: 'reverse', label: '6 · Reverse' },
];

export const DrivingHUD = memo(function DrivingHUD({
  telemetry,
  mission,
  moneyInr,
  routeData,
  hudVisible,
  cockpitMinimalHud,
  showPerfPanel,
  isFullscreen,
  fullscreenSupported,
  isCompactViewport,
  onPause,
  onResetVehicle,
  onCycleCamera,
  onSelectCameraMode,
  onToggleWipers,
  onToggleHeadlights,
  onTriggerHorn,
  onStartEngine,
  onInteract,
  onOpenGarage,
  onOpenContracts,
  onToggleHudVisible,
  onTogglePerfPanel,
  onToggleInspector,
  onToggleFullscreen,
}: DrivingHUDProps) {
  const veh = telemetry.vehicle;
  const speedDisplay = Math.round(veh.speedKmh || telemetry.speedKmh);
  const inCockpitMinimal = telemetry.cameraMode === 'cockpit' && cockpitMinimalHud;

  if (!hudVisible) {
    return (
      <div className="hud-overlay">
        <div className="hud-top">
          <div />
          <div className="hud-actions">
            <button type="button" className="hud-btn" onClick={onToggleHudVisible}>
              Show HUD
            </button>
            <button type="button" className="hud-btn" onClick={onCycleCamera}>
              {CAMERA_SHORT_LABELS[telemetry.cameraMode]} [C]
            </button>
            <button type="button" className="hud-btn" onClick={onPause} data-testid="hud-pause-btn">
              Pause [ESC]
            </button>
          </div>
        </div>
      </div>
    );
  }

  const remainingKm = mission ? (mission.remainingDistanceM / 1000).toFixed(2) : null;
  const showStartEngineBtn = !veh.engineRunning;
  const showLoadCargoBtn = mission?.phase === 'load_cargo' && telemetry.nearCargoBay;
  const showGarageBtn = Boolean(telemetry.inGarageBay);

  return (
    <div className="hud-overlay">
      <div className="hud-top">
        <div className="tlh-hud-left-stack">
          {mission && mission.phase !== 'intro' && (
            <div className="tlh-mission-hud" data-testid="hud-mission">
              <div className="tlh-mission-nav-arrow" title="Navigation Direction">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  style={{
                    transform: `rotate(${mission.navBearingDeg}deg)`,
                    transition: 'transform 160ms ease-out',
                  }}
                >
                  <path d="M12 2L19 20L12 16L5 20L12 2Z" fill="#f59e0b" />
                </svg>
              </div>
              <div className="tlh-mission-body">
                <div className="tlh-mission-head">
                  <span className="tlh-mission-badge">{mission.statusLabel}</span>
                  <span className="tlh-mission-dist">
                    {mission.phase === 'en_route' || mission.phase === 'park_delivery'
                      ? `${remainingKm} km left`
                      : `Ch.${mission.chapter}`}
                  </span>
                </div>
                <div className="tlh-mission-title">{mission.title}</div>
                <div className="tlh-mission-step">{mission.currentInstruction}</div>
              </div>
            </div>
          )}

          <div className="hud-strip" data-testid="hud-telemetry">
            <div className="hud-metric">
              <span className="hud-label">BALANCE</span>
              <span className="hud-value" style={{ color: '#facc15' }}>
                {formatInr(moneyInr)}
              </span>
            </div>

            <div className="hud-metric">
              <span className="hud-label">TIME / WEATHER</span>
              <span className="hud-value" data-testid="hud-weather">
                {telemetry.weather.formattedTime} · {telemetry.weather.modeLabel} ·{' '}
                {telemetry.weather.temperatureC.toFixed(0)}°C
              </span>
            </div>

            <div className="hud-metric">
              <span className="hud-label">CAMERA</span>
              <select
                aria-label="Camera Mode"
                className="hud-select"
                data-testid="hud-camera"
                value={telemetry.cameraMode === 'inspector' ? 'chase' : telemetry.cameraMode}
                onChange={(e) =>
                  onSelectCameraMode(e.target.value as Exclude<CameraMode, 'inspector'>)
                }
              >
                {QUICK_CAMERA_OPTIONS.map((opt) => (
                  <option key={opt.mode} value={opt.mode}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="hud-metric">
              <span className="hud-label">FPS</span>
              <span className="hud-value" data-testid="hud-fps">
                {telemetry.fps} ({telemetry.frameTimeMs} ms)
              </span>
            </div>
          </div>
        </div>

        <div className="hud-actions">
          <button type="button" className="hud-btn" onClick={onOpenContracts}>
            Contracts
          </button>
          <button type="button" className="hud-btn" onClick={onOpenGarage}>
            Garage
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={onCycleCamera}
            title="Cycle Camera (C)"
          >
            Cam: {CAMERA_SHORT_LABELS[telemetry.cameraMode]} [C]
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.headlightsOn ? 'hud-btn--active' : ''}`}
            onClick={onToggleHeadlights}
            title="Cycle Headlights (L)"
          >
            Lights [{telemetry.headlightMode.toUpperCase()}]
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.wiperMode !== 'off' ? 'hud-btn--active' : ''}`}
            onClick={onToggleWipers}
            title="Cycle Wipers (V)"
          >
            Wipers [
            {telemetry.wiperMode === 'intermittent' ? 'INT' : telemetry.wiperMode.toUpperCase()}]
          </button>
          <button type="button" className="hud-btn" onClick={onTriggerHorn} title="Air Horn (G)">
            Horn [G]
          </button>
          <button
            type="button"
            className={`hud-btn ${showPerfPanel ? 'hud-btn--active' : ''}`}
            onClick={onTogglePerfPanel}
            title="Toggle Developer Performance Panel (F8)"
            data-testid="hud-perf-btn"
          >
            Perf [F8]
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.inspectorMode ? 'hud-btn--active' : ''}`}
            onClick={onToggleInspector}
            title="Inspector (I)"
          >
            Inspect
          </button>
          <button type="button" className="hud-btn" onClick={onResetVehicle} title="Reset (R)">
            Reset [R]
          </button>
          <button type="button" className="hud-btn" onClick={onToggleHudVisible}>
            Hide HUD
          </button>
          {fullscreenSupported && (
            <button type="button" className="hud-btn" onClick={onToggleFullscreen}>
              {isFullscreen ? 'Exit FS' : 'FS'}
            </button>
          )}
          <button type="button" className="hud-btn" onClick={onPause} data-testid="hud-pause-btn">
            Pause
          </button>
        </div>
      </div>

      {(showStartEngineBtn || showLoadCargoBtn || showGarageBtn || mission?.actionPrompt) && (
        <div className="tlh-action-prompt-bar">
          {showStartEngineBtn ? (
            <button
              type="button"
              className="tlh-prompt-btn"
              onClick={onStartEngine}
              data-testid="hud-start-engine-btn"
            >
              IGNITION OFF · Click or Press [E] to Start Truck Engine
            </button>
          ) : showLoadCargoBtn ? (
            <button
              type="button"
              className="tlh-prompt-btn tlh-prompt-btn--green"
              onClick={onInteract}
              data-testid="hud-load-cargo-btn"
            >
              WAREHOUSE LOADING BAY · Press [F] to Load {mission?.cargoName}
            </button>
          ) : showGarageBtn ? (
            <button type="button" className="tlh-prompt-btn" onClick={onOpenGarage}>
              SHARMA GARAGE BAY · Press [F] for Repairs, Diesel &amp; Upgrades
            </button>
          ) : mission?.actionPrompt ? (
            <div className="tlh-prompt-pill">{mission.actionPrompt}</div>
          ) : null}
        </div>
      )}

      <div className="hud-bottom">
        {!isCompactViewport && (
          <RouteMinimap
            routeData={routeData}
            vehicleX={telemetry.vehicleX}
            vehicleZ={telemetry.vehicleZ}
            headingDeg={telemetry.headingDeg}
            roadDistanceM={telemetry.roadDistanceM}
            elevationM={telemetry.elevationM}
            onRoad={telemetry.onRoad}
            destinationPos={mission?.destinationPos ?? null}
            destinationLabel={mission?.destinationLabel}
          />
        )}

        {inCockpitMinimal ? (
          <div className="hud-cockpit-strip" data-testid="hud-speedometer">
            <span className="hud-cockpit-badge">
              RHD COCKPIT · <strong data-testid="hud-speed">{speedDisplay}</strong> KM/H · GEAR{' '}
              <strong data-testid="hud-gear">{veh.gearLabel}</strong> · FUEL{' '}
              <strong>{Math.round(veh.fuelPct)}%</strong>
            </span>
            <VehicleIndicators
              engineRunning={veh.engineRunning}
              engineStalled={veh.engineStalled}
              handbrake={veh.handbrake || telemetry.handbrake}
              hillHoldActive={veh.hillHoldActive}
              shifting={veh.shifting}
              headlightsOn={telemetry.headlightsOn}
              headlightMode={telemetry.headlightMode}
              turnSignal={telemetry.turnSignal}
              hazardLightsOn={telemetry.hazardLightsOn}
              wiperMode={telemetry.wiperMode}
              hornActive={telemetry.hornActive}
              physicsTestMode={telemetry.physicsTestMode}
            />
          </div>
        ) : (
          <div className="hud-cluster" data-testid="hud-speedometer">
            <div className="hud-cluster-row">
              <Speedometer speedKmh={speedDisplay} />
              <GearIndicator
                gearLabel={veh.gearLabel}
                transmissionMode={veh.transmissionMode}
                shifting={veh.shifting}
              />
            </div>

            <Tachometer rpm={veh.rpm} maxRpm={veh.maxRpm} />

            <FuelIndicator
              fuelPct={veh.fuelPct}
              fuelLiters={veh.fuelLiters}
              fuelLow={veh.fuelLow}
              vehicleConditionPct={veh.vehicleConditionPct}
              cargoKg={veh.cargoKg}
              surface={veh.surface}
            />

            <VehicleIndicators
              engineRunning={veh.engineRunning}
              engineStalled={veh.engineStalled}
              handbrake={veh.handbrake || telemetry.handbrake}
              hillHoldActive={veh.hillHoldActive}
              shifting={veh.shifting}
              headlightsOn={telemetry.headlightsOn}
              headlightMode={telemetry.headlightMode}
              turnSignal={telemetry.turnSignal}
              hazardLightsOn={telemetry.hazardLightsOn}
              wiperMode={telemetry.wiperMode}
              hornActive={telemetry.hornActive}
              physicsTestMode={telemetry.physicsTestMode}
            />
          </div>
        )}
      </div>

      {!isCompactViewport && (
        <div className="hud-hints-bar">
          E: Engine · F: Load/Service · WASD: Drive · Space: Brake · C: Cam · L: Lights · V: Wipers
          · G: Horn · F8: Perf Panel
        </div>
      )}
    </div>
  );
});
