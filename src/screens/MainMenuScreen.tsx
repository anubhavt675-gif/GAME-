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
import {
  COMPANY_NAME,
  GAME_TAGLINE,
  formatInr,
  getReputationRank,
} from '@gameplay/story/StoryData';
import { useDeviceCapabilities } from '@hooks/useDeviceCapabilities';
import { useFullscreen } from '@hooks/useFullscreen';
import { useCareerStore } from '@stores/useCareerStore';
import { useGameStore } from '@stores/useGameStore';

const SettingsModal = lazy(() =>
  import('@components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ControlsModal = lazy(() =>
  import('@components/ControlsModal').then((m) => ({ default: m.ControlsModal })),
);
const ContractsModal = lazy(() =>
  import('@components/ContractsModal').then((m) => ({ default: m.ContractsModal })),
);
const GarageModal = lazy(() =>
  import('@components/GarageModal').then((m) => ({ default: m.GarageModal })),
);
const StoryChaptersModal = lazy(() =>
  import('@components/StoryChaptersModal').then((m) => ({ default: m.StoryChaptersModal })),
);

export function MainMenuScreen() {
  const startSession = useGameStore((s) => s.startSession);
  const setStartWithIntro = useGameStore((s) => s.setStartWithIntro);
  const setHasSavedSession = useGameStore((s) => s.setHasSavedSession);
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const qualityPreset = useGameStore((s) => s.qualityPreset);
  const audioSettings = useGameStore((s) => s.audio);

  const hasSave = useCareerStore((s) => s.hasSave);
  const moneyInr = useCareerStore((s) => s.moneyInr);
  const currentChapter = useCareerStore((s) => s.currentChapter);
  const completedDeliveries = useCareerStore((s) => s.completedDeliveries);
  const reputation = useCareerStore((s) => s.reputation);
  const startNewCareer = useCareerStore((s) => s.startNewCareer);
  const selectContract = useCareerStore((s) => s.selectContract);

  const { isFullscreen, isSupported, toggleFullscreen } = useFullscreen();
  const { hardware } = useDeviceCapabilities();

  useEffect(() => {
    setHasSavedSession(hasSave);
  }, [hasSave, setHasSavedSession]);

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

  const launchGameplay = (withIntro: boolean) => {
    const audioMgr = getSharedAudioManager();
    audioMgr.unlock();
    audioMgr.playUi('confirm');
    audioMgr.fadeOutMenuMusic();
    setStartWithIntro(withIntro);
    startSession();
  };

  const handleContinueJourney = () => {
    if (!hasSave) return;
    launchGameplay(false);
  };

  const handleNewGame = () => {
    startNewCareer();
    launchGameplay(true);
  };

  const handleAcceptContract = (contractId: string) => {
    selectContract(contractId);
    setActiveModal('none');
    launchGameplay(false);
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
            width={108}
            height={38}
          />
          <div className="hm-eyebrow-row">
            <span className="hm-eyebrow-line" aria-hidden="true" />
            <span className="hm-eyebrow">INDIAN TRUCK SIMULATOR · {COMPANY_NAME.toUpperCase()}</span>
            <span className="hm-eyebrow-line hm-eyebrow-line--right" aria-hidden="true" />
          </div>
        </header>

        <div className="hm-title-wrap">
          <span className="hm-title-accent" aria-hidden="true" />
          <h1 className="hm-title">
            THE LAST
            <br />
            <span className="hm-title-3d">HIGHWAY</span>
          </h1>
        </div>

        <p className="hm-subtitle">
          {GAME_TAGLINE}{' '}
          {hasSave && (
            <span style={{ display: 'block', marginTop: 4, color: '#facc15', fontSize: 12 }}>
              Chapter {currentChapter} · {formatInr(moneyInr)} · {completedDeliveries} Deliveries ·{' '}
              {getReputationRank(reputation)}
            </span>
          )}
        </p>

        <nav className="hm-nav" aria-label="Main Navigation">
          <button
            type="button"
            className={`hm-btn ${hasSave ? 'hm-btn--primary' : 'hm-btn--disabled'}`}
            onClick={handleContinueJourney}
            disabled={!hasSave || !canStartSimulation}
            data-testid="menu-continue-btn"
          >
            <span className="hm-btn-left">
              <PlayIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Continue Journey</span>
            </span>
            {hasSave ? (
              <DoubleChevronRightIcon className="hm-btn-chevron" />
            ) : (
              <span className="hm-btn-note">NO SAVE YET</span>
            )}
          </button>

          <button
            type="button"
            className={`hm-btn ${!hasSave ? 'hm-btn--primary' : 'hm-btn--secondary'}`}
            onClick={handleNewGame}
            disabled={!canStartSimulation}
            data-testid="menu-start-btn"
          >
            <span className="hm-btn-left">
              <FolderIcon className="hm-btn-icon" />
              <span className="hm-btn-label">New Game</span>
            </span>
            <DoubleChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('contracts');
            }}
            data-testid="menu-contracts-btn"
          >
            <span className="hm-btn-left">
              <FolderIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Transport Contracts</span>
            </span>
            <ChevronRightIcon className="hm-btn-chevron" />
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('garage');
            }}
            data-testid="menu-garage-btn"
          >
            <span className="hm-btn-left">
              <SettingsIcon className="hm-btn-icon" />
              <span className="hm-btn-label">My Garage</span>
            </span>
            <span className="hm-btn-note">{formatInr(moneyInr)}</span>
          </button>

          <button
            type="button"
            className="hm-btn hm-btn--secondary"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              setActiveModal('chapters');
            }}
            data-testid="menu-chapters-btn"
          >
            <span className="hm-btn-left">
              <UsersIcon className="hm-btn-icon" />
              <span className="hm-btn-label">Story Chapters</span>
            </span>
            <span className="hm-btn-note">CH. {currentChapter} / 6</span>
          </button>

          <div className="tlh-menu-row-split">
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
            </button>

            {isSupported && (
              <button
                type="button"
                className="hm-btn hm-btn--secondary"
                onClick={() => void toggleFullscreen()}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                data-testid="menu-fullscreen-btn"
              >
                <span className="hm-btn-left">
                  {isFullscreen ? (
                    <FullscreenExitIcon className="hm-btn-icon" />
                  ) : (
                    <FullscreenExpandIcon className="hm-btn-icon" />
                  )}
                </span>
              </button>
            )}
          </div>
        </nav>
      </section>

      <SystemStatusBar hardware={hardware} qualityPreset={qualityPreset} />

      <Suspense fallback={null}>
        {activeModal === 'contracts' && (
          <ContractsModal
            onClose={() => setActiveModal('none')}
            onAcceptContract={handleAcceptContract}
          />
        )}
        {activeModal === 'garage' && <GarageModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'chapters' && <StoryChaptersModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'settings' && <SettingsModal onClose={() => setActiveModal('none')} />}
        {activeModal === 'controls' && <ControlsModal onClose={() => setActiveModal('none')} />}
      </Suspense>
    </main>
  );
}
