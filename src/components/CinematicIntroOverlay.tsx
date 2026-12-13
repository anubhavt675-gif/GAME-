import { useEffect, useState } from 'react';
import { getSharedAudioManager } from '@audio/AudioManager';
import {
  COMPANY_NAME,
  GAME_TAGLINE,
  GAME_TITLE,
  PROTAGONIST_NAME,
  STARTING_YARD_NAME,
  formatInr,
  type TransportContract,
} from '@gameplay/story/StoryData';

interface CinematicIntroOverlayProps {
  contract: TransportContract;
  onComplete: () => void;
}

const INTRO_BEATS = [
  {
    eyebrow: `${STARTING_YARD_NAME.toUpperCase()} · CHAPTER 1`,
    title: 'A New Beginning',
    body: `Your father built ${COMPANY_NAME} from a single lorry and a gravel yard beside NH-58. Now the keys—and the debts—belong to you, ${PROTAGONIST_NAME}.`,
  },
  {
    eyebrow: 'YOUR TRUCK · SHER-E-HIGHWAY',
    title: 'Old Steel, Honest Diesel',
    body: 'The truck is parked in Bay 1. Money is tight, but the engine still pulls strong. Every safe delivery brings in rupees for fuel, repairs, and upgrades.',
  },
  {
    eyebrow: 'FIRST CONTRACT · RAMPUR GENERAL STORE',
    title: 'The First Delivery',
    body: 'Mr. Ramesh Gupta needs 2.5 tonnes of grocery supplies delivered 5 km up the highway to Rampur General Store. Payout: ₹2,500.',
  },
  {
    eyebrow: 'CABIN BRIEFING · CONTROLS',
    title: 'Ready to Roll',
    body: 'Press [E] to start the engine · [W/A/S/D] to drive · [Space] Handbrake · [F] Load Cargo at the Warehouse · [C] Switch Camera. Exit the Security Gate to begin!',
  },
] as const;

export function CinematicIntroOverlay({ contract, onComplete }: CinematicIntroOverlayProps) {
  const [beatIndex, setBeatIndex] = useState(0);

  const handleFinish = () => {
    getSharedAudioManager().playUi('confirm');
    onComplete();
  };

  const handleNext = () => {
    getSharedAudioManager().playUi('click');
    if (beatIndex < INTRO_BEATS.length - 1) {
      setBeatIndex((i) => i + 1);
    } else {
      handleFinish();
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onComplete();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        setBeatIndex((prev) => {
          if (prev < INTRO_BEATS.length - 1) return prev + 1;
          onComplete();
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onComplete]);

  const beat = INTRO_BEATS[beatIndex] ?? INTRO_BEATS[0]!;

  return (
    <div className="tlh-intro-overlay" data-testid="cinematic-intro">
      <div className="tlh-letterbox tlh-letterbox--top">
        <div className="tlh-intro-brand">
          <strong>{GAME_TITLE}</strong>
          <span>{GAME_TAGLINE}</span>
        </div>
        <button
          type="button"
          className="hud-btn"
          onClick={handleFinish}
          data-testid="skip-intro-btn"
        >
          Skip Intro [ESC]
        </button>
      </div>

      <div className="tlh-letterbox tlh-letterbox--bottom">
        <div className="tlh-intro-card">
          <div className="tlh-intro-eyebrow">{beat.eyebrow}</div>
          <h2 className="tlh-intro-title">{beat.title}</h2>
          <p className="tlh-intro-body">{beat.body}</p>

          {beatIndex === 2 && (
            <div className="tlh-intro-contract-pill">
              <span>
                {contract.originLabel} → {contract.destinationLabel}
              </span>
              <strong>
                {contract.distanceKm.toFixed(1)} km · {formatInr(contract.rewardInr)}
              </strong>
            </div>
          )}

          <div className="tlh-intro-actions">
            <div className="tlh-intro-dots">
              {INTRO_BEATS.map((_, idx) => (
                <span
                  key={idx}
                  className={`tlh-dot ${idx === beatIndex ? 'tlh-dot--active' : ''}`}
                />
              ))}
            </div>
            <button
              type="button"
              className="menu-btn menu-btn--primary"
              style={{ width: 'auto', padding: '10px 22px' }}
              onClick={handleNext}
              data-testid="intro-next-btn"
            >
              {beatIndex < INTRO_BEATS.length - 1 ? 'Continue [Enter]' : 'Start Shift'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
