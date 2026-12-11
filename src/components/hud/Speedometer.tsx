interface SpeedometerProps {
  speedKmh: number;
  maxSpeedKmh?: number;
}

export function Speedometer({ speedKmh, maxSpeedKmh = 95 }: SpeedometerProps) {
  const rounded = Math.max(0, Math.round(speedKmh));
  const fillPct = Math.min(100, (rounded / Math.max(1, maxSpeedKmh)) * 100);

  return (
    <div className="hud-speed-block" data-testid="hud-speedometer">
      <div className="hud-speed-readout">
        <span className="hud-speed-number" data-testid="hud-speed">
          {rounded}
        </span>
        <span className="hud-speed-unit">KM/H</span>
      </div>
      <div className="hud-bar-track hud-bar-track--thin">
        <div className="hud-bar-fill hud-bar-fill--speed" style={{ width: `${fillPct}%` }} />
      </div>
    </div>
  );
}
