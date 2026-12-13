import { GAME_TAGLINE, GAME_TITLE } from '@gameplay/story/StoryData';

interface LoadingOverlayProps {
  ratio: number;
  label: string;
}

export function LoadingOverlay({ ratio, label }: LoadingOverlayProps) {
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);

  return (
    <div className="overlay-backdrop tlh-loading-backdrop" role="status" aria-live="polite">
      <div className="panel-card tlh-loading-card" style={{ maxWidth: 480 }}>
        <div className="menu-eyebrow" style={{ color: '#f59e0b' }}>
          SHARMA TRANSPORT YARD · NH-58
        </div>
        <h2 className="panel-title" style={{ marginBottom: 4, fontSize: 26, letterSpacing: '0.04em' }}>
          {GAME_TITLE}
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic' }}>
          {GAME_TAGLINE}
        </p>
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
            marginTop: 8,
          }}
        >
          <span>{label}</span>
          <span>{percent}%</span>
        </div>
      </div>
    </div>
  );
}
