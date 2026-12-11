import type { RouteMinimapData } from '@core/GameEngine';
import { QUALITY_PRESET_ORDER } from '@optimization/QualityManager';
import type { CameraMode, EngineTelemetry } from '@/types/engine';
import type { QualityPreset } from '@/types/graphics';
import { FuelIndicator } from './FuelIndicator';
import { GearIndicator } from './GearIndicator';
import { RouteMinimap } from './RouteMinimap';
import { Speedometer } from './Speedometer';
import { Tachometer } from './Tachometer';
import { VehicleIndicators } from './VehicleIndicators';

interface DrivingHUDProps {
  telemetry: EngineTelemetry;
  routeData: RouteMinimapData | null;
  hudVisible: boolean;
  cockpitMinimalHud: boolean;
  showDevStats: boolean;
  showPhysicsDebug: boolean;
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
  onToggleHudVisible: () => void;
  onToggleDevStats: () => void;
  onToggleInspector: () => void;
  onTogglePhysicsDebug: () => void;
  onTogglePhysicsTestMode: () => void;
  onSelectQuality: (preset: QualityPreset) => void;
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

export function DrivingHUD({
  telemetry,
  routeData,
  hudVisible,
  cockpitMinimalHud,
  showDevStats,
  showPhysicsDebug,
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
  onToggleHudVisible,
  onToggleDevStats,
  onToggleInspector,
  onTogglePhysicsDebug,
  onTogglePhysicsTestMode,
  onSelectQuality,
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

  return (
    <div className="hud-overlay">
      <div className="hud-top">
        <div className="hud-strip" data-testid="hud-telemetry">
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
            <span className="hud-label">ALT / SLOPE</span>
            <span className="hud-value" data-testid="hud-altitude">
              {telemetry.elevationM} m · {veh.slopeDeg.toFixed(1)}°
            </span>
          </div>

          <div className="hud-metric">
            <span className="hud-label">FPS</span>
            <span className="hud-value" data-testid="hud-fps">
              {telemetry.fps} ({telemetry.frameTimeMs} ms)
            </span>
          </div>

          <div className="hud-metric">
            <span className="hud-label">ENV / TIME</span>
            <span className="hud-value" data-testid="hud-weather">
              {telemetry.weather.formattedTime} · {telemetry.weather.modeLabel} ·{' '}
              {telemetry.weather.temperatureC.toFixed(0)}°C
            </span>
          </div>

          {showDevStats && (
            <>
              <div className="hud-metric">
                <span className="hud-label">Graphics</span>
                <select
                  aria-label="Graphics Quality Preset"
                  className="hud-select"
                  value={telemetry.qualityPreset}
                  onChange={(e) => onSelectQuality(e.target.value as QualityPreset)}
                >
                  {QUALITY_PRESET_ORDER.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset} ({Math.round(telemetry.renderScale * 100)}%)
                    </option>
                  ))}
                </select>
              </div>

              <div className="hud-metric">
                <span className="hud-label">Physics</span>
                <span className="hud-value" data-testid="hud-physics">
                  {telemetry.physicsStatus.toUpperCase()} · {telemetry.physicsStepHz}Hz
                </span>
              </div>

              <div className="hud-metric">
                <span className="hud-label">Scene</span>
                <span className="hud-value">
                  {telemetry.drawCalls} DC · {telemetry.triangles.toLocaleString()} TRI
                  {telemetry.mirrorsActive ? ` · MIR ${telemetry.mirrorFpsHz}Hz` : ''}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="hud-actions">
          <button
            type="button"
            className="hud-btn"
            onClick={onCycleCamera}
            title="Cycle Camera (C) / Reset Look (X)"
          >
            Cam: {CAMERA_SHORT_LABELS[telemetry.cameraMode]} [C]
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.headlightsOn ? 'hud-btn--active' : ''}`}
            onClick={onToggleHeadlights}
            title="Cycle Headlights Off / Low / High (L)"
          >
            Lights [{telemetry.headlightMode.toUpperCase()}]
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.wiperMode !== 'off' ? 'hud-btn--active' : ''}`}
            onClick={onToggleWipers}
            title="Cycle Wipers Off / Int / Slow / Fast (V)"
          >
            Wipers [
            {telemetry.wiperMode === 'intermittent' ? 'INT' : telemetry.wiperMode.toUpperCase()}]
          </button>
          <button type="button" className="hud-btn" onClick={onTriggerHorn} title="Air Horn (G)">
            Horn [G]
          </button>
          <button
            type="button"
            className={`hud-btn ${showDevStats ? 'hud-btn--active' : ''}`}
            onClick={onToggleDevStats}
            title="Toggle Detailed Perf & Engine Stats"
          >
            Stats
          </button>
          <button
            type="button"
            className={`hud-btn ${telemetry.inspectorMode ? 'hud-btn--active' : ''}`}
            onClick={onToggleInspector}
            title="Toggle Terrain & Physics Inspector (I)"
          >
            Inspect [I]
          </button>
          {showDevStats && (
            <>
              <button
                type="button"
                className={`hud-btn ${telemetry.physicsTestMode ? 'hud-btn--active' : ''}`}
                onClick={onTogglePhysicsTestMode}
              >
                {telemetry.physicsTestMode ? 'Exit Test' : 'Test Track'}
              </button>
              <button
                type="button"
                className={`hud-btn ${showPhysicsDebug ? 'hud-btn--active' : ''}`}
                onClick={onTogglePhysicsDebug}
              >
                Debug [F3]
              </button>
            </>
          )}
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
          />
        )}

        {inCockpitMinimal ? (
          <div className="hud-cockpit-strip" data-testid="hud-speedometer">
            <span className="hud-cockpit-badge">
              RHD COCKPIT · <strong data-testid="hud-speed">{speedDisplay}</strong> KM/H · GEAR{' '}
              <strong data-testid="hud-gear">{veh.gearLabel}</strong>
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
          C: Cam · 1–6: Views · Drag: Look/Orbit · X: Recenter · V: Wipers · G: Horn · L: Lights · [
          / ] / H: Signals
        </div>
      )}
    </div>
  );
}
