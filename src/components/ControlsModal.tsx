import { useEffect, useState } from 'react';
import { useGameStore } from '@stores/useGameStore';
import type { InputAction } from '@/types/input';

interface ControlsModalProps {
  onClose: () => void;
}

const ACTION_LABELS: Array<{ action: InputAction; label: string }> = [
  { action: 'throttle', label: 'Accelerate / Forward' },
  { action: 'brake', label: 'Brake / Reverse' },
  { action: 'steerLeft', label: 'Steer Left' },
  { action: 'steerRight', label: 'Steer Right' },
  { action: 'handbrake', label: 'Handbrake' },
  { action: 'toggleIgnition', label: 'Engine Ignition' },
  { action: 'interact', label: 'Load Cargo / Yard Service' },
  { action: 'gearUp', label: 'Shift Gear Up (Manual)' },
  { action: 'gearDown', label: 'Shift Gear Down (Manual)' },
  { action: 'horn', label: 'Air Horn' },
  { action: 'toggleWipers', label: 'Cycle Windshield Wipers' },
  { action: 'toggleHeadlights', label: 'Headlights' },
  { action: 'indicatorLeft', label: 'Left Turn Indicator' },
  { action: 'indicatorRight', label: 'Right Turn Indicator' },
  { action: 'toggleHazards', label: 'Hazard Flashers' },
  { action: 'cameraSwitch', label: 'Cycle Camera View' },
  { action: 'cameraReset', label: 'Recenter Cockpit / Orbit View' },
  { action: 'cameraPreset1', label: 'Camera 1 · Cockpit' },
  { action: 'cameraPreset2', label: 'Camera 2 · Chase' },
  { action: 'cameraPreset3', label: 'Camera 3 · Bonnet' },
  { action: 'cameraPreset4', label: 'Camera 4 · Cinematic' },
  { action: 'cameraPreset5', label: 'Camera 5 · Side' },
  { action: 'cameraPreset6', label: 'Camera 6 · Reverse' },
  { action: 'resetVehicle', label: 'Reset Vehicle' },
  { action: 'toggleInspector', label: 'Terrain Inspector (Dev)' },
  { action: 'toggleDebug', label: 'Physics Debug Wireframe' },
  { action: 'togglePerfPanel', label: 'Developer Performance Panel' },
  { action: 'pause', label: 'Pause Simulation' },
];

export function ControlsModal({ onClose }: ControlsModalProps) {
  const keyBindings = useGameStore((s) => s.keyBindings);
  const setKeyBindings = useGameStore((s) => s.setKeyBindings);
  const resetKeyBindings = useGameStore((s) => s.resetKeyBindings);

  const [listeningAction, setListeningAction] = useState<InputAction | null>(null);

  useEffect(() => {
    if (!listeningAction) return;

    const handleKey = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();

      if (event.code === 'Escape') {
        setListeningAction(null);
        return;
      }

      const existing = keyBindings[listeningAction] ?? [];
      const secondary = existing[1] ? [existing[1]] : [];
      setKeyBindings({
        ...keyBindings,
        [listeningAction]: [event.code, ...secondary.filter((c) => c !== event.code)],
      });
      setListeningAction(null);
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [listeningAction, keyBindings, setKeyBindings]);

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Controls">
      <div className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Controls &amp; Bindings</h2>
          <button type="button" className="panel-close-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <p style={{ margin: '0 0 12px 0', fontSize: 12, color: 'var(--text-secondary)' }}>
          Click any primary key binding to rebind it (press Escape to cancel). Standard gamepads and
          touch controls on mobile devices are also supported.
        </p>

        <table className="bindings-table">
          <tbody>
            {ACTION_LABELS.map(({ action, label }) => {
              const codes = keyBindings[action] ?? [];
              const isListening = listeningAction === action;
              return (
                <tr key={action}>
                  <td>{label}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className={`key-cap-btn ${isListening ? 'key-cap-btn--listening' : ''}`}
                      onClick={() => setListeningAction(action)}
                    >
                      {isListening ? 'Press a key...' : codes.join(' / ')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="panel-close-btn" onClick={resetKeyBindings}>
            Restore Default Bindings
          </button>
        </div>
      </div>
    </div>
  );
}
