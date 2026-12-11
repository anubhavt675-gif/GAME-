interface GearIndicatorProps {
  gearLabel: string;
  transmissionMode: 'automatic' | 'manual';
  shifting: boolean;
}

export function GearIndicator({ gearLabel, transmissionMode, shifting }: GearIndicatorProps) {
  return (
    <div
      className={`hud-gear-box ${shifting ? 'hud-gear-box--shifting' : ''}`}
      data-testid="hud-gear"
    >
      <span className="hud-gear-value">{gearLabel}</span>
      <span className="hud-gear-mode">{transmissionMode === 'automatic' ? 'AUTO' : 'MAN'}</span>
    </div>
  );
}
