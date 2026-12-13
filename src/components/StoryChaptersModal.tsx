import { STORY_CHAPTERS } from '@gameplay/story/StoryData';
import { useCareerStore } from '@stores/useCareerStore';

interface StoryChaptersModalProps {
  onClose: () => void;
}

export function StoryChaptersModal({ onClose }: StoryChaptersModalProps) {
  const currentChapter = useCareerStore((s) => s.currentChapter);
  const completedDeliveries = useCareerStore((s) => s.completedDeliveries);

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Story Chapters">
      <div className="panel-card" style={{ maxWidth: 640 }}>
        <div className="panel-header">
          <div>
            <div className="menu-eyebrow" style={{ marginBottom: 2 }}>
              THE LAST HIGHWAY · STORY CAMPAIGN
            </div>
            <h2 className="panel-title">Story Chapters</h2>
          </div>
          <button type="button" className="panel-close-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 14px', lineHeight: 1.5 }}>
          Rebuild Sharma Transport Co. across six Indian highway chapters. Complete contracts to
          unlock new regions, mountain passes, and night shifts.
        </p>

        <div className="tlh-card-list">
          {STORY_CHAPTERS.map((ch) => {
            const unlocked = currentChapter >= ch.number;
            const isCurrent = currentChapter === ch.number;
            return (
              <div
                key={ch.id}
                className={`tlh-contract-card ${!unlocked ? 'tlh-contract-card--locked' : ''} ${
                  isCurrent ? 'tlh-contract-card--active' : ''
                }`}
              >
                <div className="tlh-contract-top">
                  <div>
                    <div className="tlh-contract-meta">
                      <span>{ch.subtitle.toUpperCase()}</span>
                      <span>·</span>
                      <span>{ch.locationLabel}</span>
                    </div>
                    <h3 className="tlh-contract-title">{ch.title}</h3>
                  </div>
                  <span className={`tlh-pill ${isCurrent ? 'tlh-pill--gold' : ''}`}>
                    {isCurrent
                      ? 'ACTIVE'
                      : unlocked
                        ? 'UNLOCKED'
                        : `${completedDeliveries}/${ch.requiredDeliveries} DELIVERIES`}
                  </span>
                </div>
                <p className="tlh-contract-desc">{ch.synopsis}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
