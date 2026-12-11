interface LoadingOverlayProps {
  ratio: number;
  label: string;
}

export function LoadingOverlay({ ratio, label }: LoadingOverlayProps) {
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);

  return (
    <div className="overlay-backdrop" role="status" aria-live="polite">
      <div className="panel-card" style={{ maxWidth: 440 }}>
        <div className="menu-eyebrow">INITIALIZING PHASE 01 ENGINE</div>
        <h2 className="panel-title" style={{ marginBottom: 6 }}>
          Himalayan Truck Simulator 3D
        </h2>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            color: 'var(--text-secondary)',
          }}
        >
          <span>{label}</span>
          <span>{percent}%</span>
        </div>
      </div>
    </div>
  );
}
