interface FuelIndicatorProps {
  fuelPct: number;
  fuelLiters: number;
  fuelLow: boolean;
  vehicleConditionPct: number;
  cargoKg: number;
  surface: string;
}

export function FuelIndicator({
  fuelPct,
  fuelLiters,
  fuelLow,
  vehicleConditionPct,
  cargoKg,
  surface,
}: FuelIndicatorProps) {
  const pctRounded = Math.round(fuelPct);
  const condRounded = Math.round(vehicleConditionPct);

  return (
    <div className="hud-vitals-grid">
      <div className="hud-vital">
        <span className="hud-label">FUEL</span>
        <span className={`hud-vital-val ${fuelLow ? 'hud-text-warn' : ''}`} data-testid="hud-fuel">
          {pctRounded}% ({Math.round(fuelLiters)}L)
        </span>
      </div>

      <div className="hud-vital">
        <span className="hud-label">COND</span>
        <span
          className={`hud-vital-val ${condRounded < 65 ? 'hud-text-warn' : ''}`}
          data-testid="hud-condition"
        >
          {condRounded}%
        </span>
      </div>

      <div className="hud-vital">
        <span className="hud-label">CARGO</span>
        <span className="hud-vital-val" data-testid="hud-cargo">
          {cargoKg > 0 ? `${(cargoKg / 1000).toFixed(1)}t` : 'EMPTY'}
        </span>
      </div>

      <div className="hud-vital">
        <span className="hud-label">SURFACE</span>
        <span className="hud-vital-val" style={{ textTransform: 'uppercase' }}>
          {surface}
        </span>
      </div>
    </div>
  );
}
