interface CreditsModalProps {
  onClose: () => void;
}

export function CreditsModal({ onClose }: CreditsModalProps) {
  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Credits">
      <div className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Credits &amp; Architecture</h2>
          <button type="button" className="panel-close-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
          <p style={{ marginTop: 0 }}>
            <strong style={{ color: 'var(--text-primary)' }}>Himalayan Truck Simulator 3D</strong> —
            Phase 01 Core Game Engine &amp; Technical Architecture.
          </p>
          <p>
            Original fictional Himalayan-inspired mountain haulage simulation engineered for desktop
            and mobile web browsers with zero external installation.
          </p>

          <div
            style={{
              marginTop: 14,
              padding: 12,
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
            }}
          >
            <div>RENDERING: Three.js (WebGL 2, ACES Filmic, GLSL Sky)</div>
            <div>PHYSICS: Rapier.js WebAssembly (1/60s Fixed Timestep)</div>
            <div>WORKERS: Comlink + Simplex Noise Procedural Pipeline</div>
            <div>AUDIO: Howler.js Channel Mixer</div>
            <div>UI / STATE: React 19 + TypeScript Strict + Zustand</div>
          </div>
        </div>
      </div>
    </div>
  );
}
