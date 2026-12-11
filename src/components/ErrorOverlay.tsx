import type { EngineError } from '@/types/engine';

interface ErrorOverlayProps {
  error: EngineError;
  onRetry: () => void;
  onReturnToMenu: () => void;
}

export function ErrorOverlay({ error, onRetry, onReturnToMenu }: ErrorOverlayProps) {
  return (
    <div className="overlay-backdrop" role="alertdialog" aria-modal="true">
      <div className="panel-card" style={{ maxWidth: 460 }}>
        <div className="menu-eyebrow" style={{ color: 'var(--status-error)' }}>
          ERROR · {error.code}
        </div>
        <h2 className="panel-title" style={{ marginBottom: 10 }}>
          {error.title}
        </h2>
        <p
          style={{
            margin: '0 0 20px 0',
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--text-secondary)',
          }}
        >
          {error.message}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {error.recoverable && (
            <button type="button" className="menu-btn menu-btn--primary" onClick={onRetry}>
              Retry Initialization
            </button>
          )}
          <button type="button" className="menu-btn" onClick={onReturnToMenu}>
            Return to Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
