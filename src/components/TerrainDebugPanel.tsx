import type { InspectorTeleportPreset } from '@core/GameEngine';
import type { PhysicsTestSectionId } from '@physics/vehicle/PhysicsTestTrack';
import type { CargoPresetId } from '@physics/vehicle/VehiclePhysicsConfig';
import type { EngineTelemetry } from '@/types/engine';
import type { RoadDebugFlags } from '@world/roads/RoadTypes';
import { WEATHER_MODE_ORDER } from '@world/weather/WeatherConfig';
import type { WeatherMode } from '@world/weather/WeatherTypes';
import type { TimeOfDayPresetId } from '@world/time/TimeOfDayTypes';

interface TerrainDebugPanelProps {
  telemetry: EngineTelemetry;
  wireframe: boolean;
  showChunkBounds: boolean;
  showPhysicsDebug: boolean;
  roadDebugFlags: RoadDebugFlags;
  onToggleWireframe: () => void;
  onToggleChunkBounds: () => void;
  onTogglePhysicsDebug: () => void;
  onToggleRoadDebug: (flag: keyof RoadDebugFlags) => void;
  onSpeedChange: (speed: number) => void;
  onTeleport: (preset: InspectorTeleportPreset) => void;
  onSelectCargoPreset: (id: CargoPresetId) => void;
  onRefuel: () => void;
  onRepair: () => void;
  onTeleportTestSection: (section: PhysicsTestSectionId) => void;
  onSetWeatherImmediate?: (mode: WeatherMode) => void;
  onSetTimePreset?: (preset: TimeOfDayPresetId) => void;
  trafficLanesDebug?: boolean;
  onToggleTrafficLanes?: () => void;
  onExitInspector: () => void;
}

export function TerrainDebugPanel({
  telemetry,
  wireframe,
  showChunkBounds,
  showPhysicsDebug,
  roadDebugFlags,
  onToggleWireframe,
  onToggleChunkBounds,
  onTogglePhysicsDebug,
  onToggleRoadDebug,
  onSpeedChange,
  onTeleport,
  onSelectCargoPreset,
  onRefuel,
  onRepair,
  onTeleportTestSection,
  onSetWeatherImmediate,
  onSetTimePreset,
  trafficLanesDebug = false,
  onToggleTrafficLanes,
  onExitInspector,
}: TerrainDebugPanelProps) {
  const veh = telemetry.vehicle;
  return (
    <aside
      style={{
        position: 'absolute',
        top: 72,
        right: 16,
        zIndex: 10,
        width: 300,
        padding: 12,
        backgroundColor: 'rgba(14, 19, 25, 0.90)',
        border: '1px solid rgba(246, 161, 43, 0.45)',
        borderRadius: 2,
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        color: 'var(--text-primary)',
        pointerEvents: 'auto',
      }}
      aria-label="Terrain Inspector Panel"
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: 8,
          marginBottom: 8,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <span style={{ color: '#f6a12b', fontWeight: 700, letterSpacing: '0.08em' }}>
          TERRAIN & ROAD INSPECTOR
        </span>
        <button type="button" className="panel-close-btn" onClick={onExitInspector}>
          Vehicle [I]
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '4px 8px',
          marginBottom: 10,
        }}
      >
        <span style={{ color: 'var(--text-muted)' }}>ELEVATION</span>
        <span style={{ textAlign: 'right' }}>{telemetry.elevationM} m</span>
        <span style={{ color: 'var(--text-muted)' }}>SLOPE</span>
        <span style={{ textAlign: 'right' }}>{telemetry.slopeDeg}°</span>
        <span style={{ color: 'var(--text-muted)' }}>SURFACE</span>
        <span style={{ textAlign: 'right', textTransform: 'uppercase' }}>
          {telemetry.surfaceType}
        </span>
        <span style={{ color: 'var(--text-muted)' }}>ROUTE LEN</span>
        <span style={{ textAlign: 'right' }}>
          {(telemetry.routeLengthM / 1000).toFixed(2)} km ({telemetry.hairpinCount} HP)
        </span>
        <span style={{ color: 'var(--text-muted)' }}>ROAD DIST / ELV</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.roadDistanceM} m · {telemetry.roadElevationM} m
        </span>
        <span style={{ color: 'var(--text-muted)' }}>ROAD SEG / SLP</span>
        <span style={{ textAlign: 'right' }}>
          #{telemetry.roadSegmentIndex} · {telemetry.roadSlopeDeg}°
        </span>
        <span style={{ color: 'var(--text-muted)' }}>CHUNKS</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.loadedChunks} ({telemetry.pendingTerrainJobs} q)
        </span>
        <span style={{ color: 'var(--text-muted)' }}>COLLIDERS (TER/RD)</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.activeColliders} / {telemetry.activeRoadColliders}
        </span>
        <span style={{ color: 'var(--text-muted)' }}>VEH POS</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.vehicleX}, {telemetry.vehicleY}, {telemetry.vehicleZ}
        </span>
        <span style={{ color: 'var(--text-muted)' }}>GND @ VEH</span>
        <span style={{ textAlign: 'right' }}>{telemetry.terrainHeightAtVehicle} m</span>
        <span style={{ color: 'var(--text-muted)' }}>SEED</span>
        <span style={{ textAlign: 'right' }}>{telemetry.terrainSeed}</span>
        <span style={{ color: 'var(--text-muted)' }}>VEGETATION</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.vegetationInstances} ({telemetry.vegDrawCalls} dc)
        </span>
        <span style={{ color: 'var(--text-muted)' }}>IBL / POST FX</span>
        <span style={{ textAlign: 'right', textTransform: 'uppercase' }}>
          {telemetry.hdriActive ? 'HDRI' : 'SKY'} · {telemetry.postFxMode}
        </span>
        <span style={{ color: 'var(--text-muted)' }}>CPU (PHY/RND)</span>
        <span style={{ textAlign: 'right' }}>
          {telemetry.physicsMs.toFixed(1)} / {telemetry.renderMs.toFixed(1)} ms
        </span>
        <span style={{ color: 'var(--text-muted)' }}>ENG TRQ / LOAD</span>
        <span style={{ textAlign: 'right' }}>
          {Math.round(veh.engineTorqueNm)} Nm · {Math.round(veh.engineLoad * 100)}%
        </span>
        <span style={{ color: 'var(--text-muted)' }}>MASS / WHEELS</span>
        <span style={{ textAlign: 'right' }}>
          {veh.totalMassKg} kg · {veh.groundedWheels}/6
        </span>
        <span style={{ color: 'var(--text-muted)' }}>SUSP (FL/RL)</span>
        <span style={{ textAlign: 'right' }}>
          {Math.round((veh.suspension[0] ?? 0) * 100)}% /{' '}
          {Math.round((veh.suspension[4] ?? 0) * 100)}%
        </span>
        <span style={{ color: 'var(--text-muted)' }}>COND (VEH/ENG/CRG)</span>
        <span style={{ textAlign: 'right' }}>
          {Math.round(veh.vehicleConditionPct)} / {Math.round(veh.engineConditionPct)} /{' '}
          {Math.round(veh.cargoConditionPct)}%
        </span>
      </div>

      <div style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ color: 'var(--text-muted)' }}>FLY SPEED (WHEEL)</span>
          <span>{telemetry.inspectorSpeed} m/s</span>
        </div>
        <input
          type="range"
          min={10}
          max={450}
          step={5}
          value={telemetry.inspectorSpeed}
          onChange={(e) => onSpeedChange(Number(e.target.value))}
          className="range-input"
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5, marginBottom: 6 }}>
        <button
          type="button"
          className={`hud-btn ${wireframe ? 'hud-btn--active' : ''}`}
          onClick={onToggleWireframe}
        >
          Wire
        </button>
        <button
          type="button"
          className={`hud-btn ${showChunkBounds ? 'hud-btn--active' : ''}`}
          onClick={onToggleChunkBounds}
        >
          Chunks
        </button>
        <button
          type="button"
          className={`hud-btn ${showPhysicsDebug ? 'hud-btn--active' : ''}`}
          onClick={onTogglePhysicsDebug}
        >
          Rapier
        </button>
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4, marginBottom: 8 }}
      >
        <button
          type="button"
          className={`hud-btn ${roadDebugFlags.showCenterline ? 'hud-btn--active' : ''}`}
          onClick={() => onToggleRoadDebug('showCenterline')}
        >
          Center
        </button>
        <button
          type="button"
          className={`hud-btn ${roadDebugFlags.showBoundaries ? 'hud-btn--active' : ''}`}
          onClick={() => onToggleRoadDebug('showBoundaries')}
        >
          Bounds
        </button>
        <button
          type="button"
          className={`hud-btn ${roadDebugFlags.showCorridor ? 'hud-btn--active' : ''}`}
          onClick={() => onToggleRoadDebug('showCorridor')}
        >
          Corridor
        </button>
        <button
          type="button"
          className={`hud-btn ${roadDebugFlags.showCheckpoints ? 'hud-btn--active' : ''}`}
          onClick={() => onToggleRoadDebug('showCheckpoints')}
        >
          Chkpts
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 8 }}>
        <button type="button" className="hud-btn" onClick={() => onTeleport('baseCamp')}>
          Road Start
        </button>
        <button type="button" className="hud-btn" onClick={() => onTeleport('testZone')}>
          Test Zone
        </button>
        <button type="button" className="hud-btn" onClick={() => onTeleport('hairpin')}>
          Hairpin
        </button>
        <button type="button" className="hud-btn" onClick={() => onTeleport('midRoute')}>
          Mid Route
        </button>
        <button type="button" className="hud-btn" onClick={() => onTeleport('summit')}>
          Summit
        </button>
        <button type="button" className="hud-btn" onClick={() => onTeleport('aerial')}>
          Aerial Overview
        </button>
      </div>

      <div
        style={{
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: 8,
          marginBottom: 8,
        }}
      >
        <div style={{ color: '#f6a12b', fontWeight: 700, marginBottom: 5 }}>
          PHYSICS DEV CONTROLS &amp; TEST TRACK
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 4,
            marginBottom: 5,
          }}
        >
          {(['empty', 'light', 'medium', 'heavy'] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={`hud-btn ${veh.cargoPreset === id ? 'hud-btn--active' : ''}`}
              onClick={() => onSelectCargoPreset(id)}
            >
              {id}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 6 }}>
          <button type="button" className="hud-btn" onClick={onRefuel}>
            Refuel Tank
          </button>
          <button type="button" className="hud-btn" onClick={onRepair}>
            Repair Truck
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
          <button type="button" className="hud-btn" onClick={() => onTeleportTestSection('flat')}>
            Flat
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => onTeleportTestSection('gentleIncline')}
          >
            6% Up
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => onTeleportTestSection('steepIncline')}
          >
            13% Up
          </button>
          <button type="button" className="hud-btn" onClick={() => onTeleportTestSection('curve')}>
            Curve
          </button>
          <button type="button" className="hud-btn" onClick={() => onTeleportTestSection('uneven')}>
            Bumps
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => onTeleportTestSection('hairpin')}
          >
            H-Pin
          </button>
          <button type="button" className="hud-btn" onClick={() => onTeleportTestSection('gravel')}>
            Gravel
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => onTeleportTestSection('collision')}
          >
            Impact
          </button>
        </div>
      </div>

      <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.35 }}>
        Drag mouse to look · WASD fly · E/Space up · Q/Ctrl down · Shift boost
      </div>

      {onSetWeatherImmediate && onSetTimePreset && (
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 8,
            marginTop: 8,
          }}
        >
          <div style={{ color: '#f6a12b', fontWeight: 700, marginBottom: 4 }}>
            WEATHER &amp; TIME DEV DIAGNOSTICS ({telemetry.weather.formattedTime} ·{' '}
            {telemetry.weather.modeLabel})
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginBottom: 5 }}>
            RAIN {(telemetry.weather.rainIntensity * 100).toFixed(0)}% · SNOW{' '}
            {(telemetry.weather.snowIntensity * 100).toFixed(0)}% · WET{' '}
            {(telemetry.weather.surfaceWetness * 100).toFixed(0)}% · WIND{' '}
            {telemetry.weather.windSpeedKmh} km/h
          </div>
          <select
            aria-label="Dev Weather Preset"
            className="hud-select"
            style={{ width: '100%', marginBottom: 5 }}
            value={telemetry.weather.mode}
            onChange={(e) => onSetWeatherImmediate(e.target.value as WeatherMode)}
          >
            {WEATHER_MODE_ORDER.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
            {(
              [
                { id: 'sunrise', label: '07:00' },
                { id: 'midday', label: '12:00' },
                { id: 'sunset', label: '18:00' },
                { id: 'night', label: '21:00' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                className="hud-btn"
                onClick={() => onSetTimePreset(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {telemetry.traffic && (
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 8,
            marginTop: 8,
          }}
        >
          <div style={{ color: '#f6a12b', fontWeight: 700, marginBottom: 4 }}>
            AI TRAFFIC DIAGNOSTICS ({telemetry.traffic.density} · {telemetry.traffic.activeCount}/
            {telemetry.traffic.targetBudget})
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginBottom: 5 }}>
            POOL {telemetry.traffic.pooledCount} · SPN/DSP {telemetry.traffic.totalSpawned}/
            {telemetry.traffic.totalDespawned} · REC {telemetry.traffic.recoveryEvents} · SIM{' '}
            {telemetry.traffic.simulationMs.toFixed(2)}ms · PHY{' '}
            {telemetry.traffic.activePhysicsBodies} · AUD {telemetry.traffic.activeAudioSources}
          </div>
          {onToggleTrafficLanes && (
            <button
              type="button"
              className={`hud-btn ${trafficLanesDebug ? 'hud-btn--active' : ''}`}
              style={{ width: '100%' }}
              onClick={onToggleTrafficLanes}
            >
              {trafficLanesDebug ? 'Hide Traffic Lane Overlay' : 'Show Traffic Lane Overlay'}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
