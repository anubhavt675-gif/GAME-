interface TachometerProps {
  rpm: number;
  maxRpm: number;
  redlineRpm?: number;
}

export function Tachometer({ rpm, maxRpm, redlineRpm }: TachometerProps) {
  const safeMax = Math.max(1, maxRpm);
  const pct = Math.min(100, Math.max(0, (rpm / safeMax) * 100));
  const redThreshold = redlineRpm ?? safeMax * 0.84;
  const inRedline = rpm >= redThreshold;

  return (
    <div className="hud-rpm-section">
      <div className="hud-rpm-header">
        <span className="hud-label">RPM</span>
        <span className={`hud-rpm-val ${inRedline ? 'hud-text-danger' : ''}`} data-testid="hud-rpm">
          {Math.round(rpm)}
        </span>
      </div>
      <div className="hud-bar-track">
        <div
          className={`hud-bar-fill ${inRedline ? 'hud-bar-fill--warn' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
