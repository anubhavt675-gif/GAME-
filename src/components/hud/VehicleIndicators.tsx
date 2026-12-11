import type { WiperSpeedMode } from '@vehicles/interior/WiperAnimator';
import type { HeadlightMode } from '@vehicles/TruckLighting';
import type { TurnSignalState } from '@vehicles/TruckConfig';

interface VehicleIndicatorsProps {
  engineRunning: boolean;
  engineStalled: boolean;
  handbrake: boolean;
  hillHoldActive: boolean;
  shifting: boolean;
  headlightsOn: boolean;
  headlightMode?: HeadlightMode;
  turnSignal: TurnSignalState;
  hazardLightsOn: boolean;
  wiperMode: WiperSpeedMode;
  hornActive: boolean;
  physicsTestMode: boolean;
}

export function VehicleIndicators({
  engineRunning,
  engineStalled,
  handbrake,
  hillHoldActive,
  shifting,
  headlightsOn,
  headlightMode = 'low',
  turnSignal,
  hazardLightsOn,
  wiperMode,
  hornActive,
  physicsTestMode,
}: VehicleIndicatorsProps) {
  const engineStateLabel = engineStalled ? 'STALLED' : engineRunning ? 'ENG ON' : 'ENG OFF';
  const leftTurnOn = hazardLightsOn || turnSignal === 'left';
  const rightTurnOn = hazardLightsOn || turnSignal === 'right';

  return (
    <div className="hud-status-strip">
      <span
        className={`hud-pill ${engineRunning ? 'hud-pill--ok' : 'hud-pill--warn'}`}
        data-testid="hud-engine"
      >
        {engineStateLabel}
      </span>

      {handbrake && (
        <span className="hud-pill hud-pill--amber" data-testid="hud-handbrake">
          PARK
        </span>
      )}

      <span className={`hud-pill ${headlightsOn ? 'hud-pill--ok' : ''}`}>
        {headlightsOn ? `LIGHTS ${headlightMode.toUpperCase()}` : 'LIGHTS OFF'}
      </span>

      {leftTurnOn && <span className="hud-pill hud-pill--blink">◀ IND</span>}
      {rightTurnOn && <span className="hud-pill hud-pill--blink">IND ▶</span>}

      {wiperMode !== 'off' && (
        <span className="hud-pill hud-pill--ok">WIPER {wiperMode.toUpperCase()}</span>
      )}

      {hornActive && <span className="hud-pill hud-pill--amber">HORN</span>}
      {hillHoldActive && <span className="hud-pill hud-pill--amber">HILL HOLD</span>}
      {shifting && <span className="hud-pill hud-pill--amber">SHIFT</span>}
      {physicsTestMode && <span className="hud-pill hud-pill--amber">TEST TRACK</span>}
    </div>
  );
}
