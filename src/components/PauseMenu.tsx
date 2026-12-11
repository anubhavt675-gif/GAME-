import { getSharedAudioManager } from '@audio/AudioManager';
import { QUALITY_PRESET_ORDER } from '@optimization/QualityManager';
import type { QualityPreset } from '@/types/graphics';

interface PauseMenuProps {
  qualityPreset: QualityPreset;
  showPhysicsDebug: boolean;
  onResume: () => void;
  onResetVehicle: () => void;
  onSelectQuality: (preset: QualityPreset) => void;
  onTogglePhysicsDebug: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onReturnToMenu: () => void;
}

export function PauseMenu({
  qualityPreset,
  showPhysicsDebug,
  onResume,
  onResetVehicle,
  onSelectQuality,
  onTogglePhysicsDebug,
  onOpenSettings,
  onOpenControls,
  onReturnToMenu,
}: PauseMenuProps) {
  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Simulation Paused"
    >
      <div className="panel-card" style={{ maxWidth: 420 }}>
        <div className="panel-header">
          <h2 className="panel-title">Simulation Paused</h2>
          <span className="menu-btn-note">ESC TO RESUME</span>
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <span>Graphics Quality Preset</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{qualityPreset}</span>
          </div>
          <div className="preset-grid">
            {QUALITY_PRESET_ORDER.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`preset-btn ${qualityPreset === preset ? 'preset-btn--active' : ''}`}
                onClick={() => onSelectQuality(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row" style={{ marginBottom: 18 }}>
          <span>Rapier Physics Wireframes</span>
          <button
            type="button"
            className={`key-cap-btn ${showPhysicsDebug ? 'key-cap-btn--listening' : ''}`}
            onClick={onTogglePhysicsDebug}
          >
            {showPhysicsDebug ? 'ENABLED' : 'DISABLED'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="menu-btn menu-btn--primary"
            onClick={() => {
              getSharedAudioManager().playUi('confirm');
              onResume();
            }}
            data-testid="pause-resume-btn"
          >
            Resume Simulation
          </button>
          <button
            type="button"
            className="menu-btn"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              onResetVehicle();
            }}
          >
            Reset Vehicle Position
          </button>
          <button
            type="button"
            className="menu-btn"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              onOpenSettings();
            }}
          >
            Settings
          </button>
          <button
            type="button"
            className="menu-btn"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              onOpenControls();
            }}
          >
            Controls
          </button>
          <button
            type="button"
            className="menu-btn"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              onReturnToMenu();
            }}
            data-testid="pause-main-menu-btn"
          >
            Return to Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
