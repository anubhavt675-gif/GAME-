import { Suspense, lazy, useEffect } from 'react';
import { getSharedAudioManager } from '@audio/AudioManager';
import {
  ChevronRightIcon,
  DoubleChevronRightIcon,
  FolderIcon,
  FullscreenExitIcon,
  FullscreenExpandIcon,
  GamepadIcon,
  PlayIcon,
  SettingsIcon,
  UsersIcon,
} from '@components/menu/MenuIcons';
import { SystemStatusBar } from '@components/menu/SystemStatusBar';
import { useDeviceCapabilities } from '@hooks/useDeviceCapabilities';
import { useFullscreen } from '@hooks/useFullscreen';
import { useGameStore } from '@stores/useGameStore';

const SettingsModal = lazy(() =>
  import('@components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ControlsModal = lazy(() =>
  import('@components/ControlsModal').then((m) => ({ default: m.ControlsModal })),
);
const CreditsModal = lazy(() =>
  import('@components/CreditsModal').then((m) => ({ default: m.CreditsModal })),
);

export function MainMenuScreen() {
  const startSession = useGameStore((s) => s.startSession);
  const hasSavedSession = useGameStore((s) => s.hasSavedSession);
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const qualityPreset = useGameStore((s) => s.qualityPreset);
  const audioSettings = useGameStore((s) => s.audio);

  const { isFullscreen, isSupported, toggleFullscreen } = useFullscreen();
  const { hardware } = useDeviceCapabilities();

  useEffect(() => {
    const audioMgr = getSharedAudioManager();
    audioMgr.applySettings(audioSettings);
    audioMgr.startMenuMusic();

    const unlockOnGesture = () => {
      audioMgr.unlock();
      audioMgr.startMenuMusic();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [audioSettings]);

  const handleStartGame = () => {
    const audioMgr = getSharedAudioManager();
    audioMgr.unlock();
    audioMgr.playUi('confirm');
    audioMgr.fadeOutMenuMusic();
    startSession();
  };

  const canStartSimulation = hardware.webgl2Supported && hardware.wasmSupported;

  return (
    <main className="hm-menu-screen">
      <div className="hm-bg-layer" aria-hidden="true" />
      <div className="hm-overlay" aria-hidden="true" />
      <div className="hm-mist-layer" aria-hidden="true" />

      <section className="hm-column" aria-label="Main Menu">
        <header className="hm-brand-header">
          <img
            src="/assets/logos/mountain-logo.svg"
            alt=""
            className="hm-logo"
            width={114}
            height={42}
          />
          <div className="hm-eyebrow-row">
            <span className="hm-eyebrow-line" aria-hidden="true" />
            <span className="hm-eyebrow">PHASE 01 · ENGINE FOUNDATION</span>
            <span className="hm-eyebrow-line hm-eyebrow-line--right" aria-hidden="true" />
          </div>
        </header>

        <div className="hm-title-wrap">
          <span className="hm-title-accent" aria-hidden="true" />
          <h1 className="hm-title">
            Himalayan Truck
            <br />
            Simulator <span className="hm-title-3d">3D</span>
          </h1>
        </div>

        <p className="hm-subtitle">
          A high-altitude browser truck simulation experience with realistic hauling, WebGL 2
          graphics, and deterministic Rapier WebAssembly physics.
        </p>

        <nav className="hm-nav" aria-label="Main Navigation">
          <button
            type="button"
            className="hm-btn hm-btn--primary"
            onClick={handleStartGame}
            disabled={!canStartSimulation}
            data-testid="menu-start-btn"
          >
            <span className="hm-btn-left">
              <PlayIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Start Game</span>
            </span>
            <DoubleChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--disabled"
            disabled={!hasSavedSession}
            title="Save system will be introduced in a future phase"
            data-testid="menu-continue-btn"
          >
            <span className="hm-btn-left">
              <FolderIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Continue Game</span>
            </span>
            <span className="hm-btn-note">SAVE SYSTEM · LATER PHASE</span>
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('settings');
            }}
            data-testid="menu-settings-btn"
          >
            <span className="hm-btn-left">
              <SettingsIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Settings</span>
            </span>
            <ChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('controls');
            }}
            data-testid="menu-controls-btn"
          >
            <span className="hm-btn-left">
              <GamepadIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Controls</span>
            </span>
            <ChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('credits');
            }}
            data-testid="menu-credits-btn"
          >
            <span className="hm-btn-left">
              <UsersIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Credits</span>
            </span>
            <ChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            disabled={!isSupported}
            onClick={() => void toggleFullscreen()}
            data-testid="menu-fullscreen-btn"
          >
            <span className="hm-btn-left">
              {isFullscreen ? (
                <FullscreenExitIcon className="hm-btn-icon" />
              ) : (
                <FullscreenExpandIcon className="hm-btn-icon" />
              )}
              <span className="hm-btn-label">
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </span>
            </span>
            <ChevronRightIcon className="hm-btn-chevron" />
          </button>
        </nav>
      </section>

      <SystemStatusBar hardware={hardware} qualityPreset={qualityPreset} />

      <Suspense fallback={null}>
        {activeModal === 'settings' && <SettingsModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'controls' && <ControlsModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'credits' && <CreditsModal onClose={() => setActiveModal('none')} />}
      </Suspense>
    </main>
  );
}
