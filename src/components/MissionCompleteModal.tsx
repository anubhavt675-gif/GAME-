import { getSharedAudioManager } from '@audio/AudioManager';
import type { MissionCompletionSummary } from '@gameplay/missions';
import { formatInr, getContractById } from '@gameplay/story/StoryData';
import { useCareerStore } from '@stores/useCareerStore';

interface MissionCompleteModalProps {
  summary: MissionCompletionSummary;
  nextContractId: string | null;
  newChapterUnlocked: number | null;
  onStartNextContract: (contractId: string) => void;
  onOpenGarage: () => void;
  onContinueFreeDrive: () => void;
  onReturnToMenu: () => void;
}

export function MissionCompleteModal({
  summary,
  nextContractId,
  newChapterUnlocked,
  onStartNextContract,
  onOpenGarage,
  onContinueFreeDrive,
  onReturnToMenu,
}: MissionCompleteModalProps) {
  const moneyInr = useCareerStore((s) => s.moneyInr);
  const playerLevel = useCareerStore((s) => s.playerLevel);
  const reputation = useCareerStore((s) => s.reputation);
  const nextContract = nextContractId ? getContractById(nextContractId) : null;

  const mins = Math.floor(summary.elapsedSeconds / 60);
  const secs = summary.elapsedSeconds % 60;

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Mission Complete"
      data-testid="mission-complete-modal"
    >
      <div className="panel-card" style={{ maxWidth: 520 }}>
        <div className="menu-eyebrow" style={{ color: '#4ade80' }}>
          DELIVERY VERIFIED · SHARMA TRANSPORT CO.
        </div>
        <h2 className="panel-title" style={{ marginBottom: 4 }}>
          {summary.contractTitle} Complete
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
          {summary.cargoName} delivered safely to <strong>{summary.destinationLabel}</strong> (
          {summary.customer}).
        </p>

        {newChapterUnlocked && (
          <div className="tlh-chapter-banner">
            NEW STORY CHAPTER UNLOCKED · CHAPTER {newChapterUnlocked}
          </div>
        )}

        <div className="tlh-receipt">
          <div className="tlh-receipt-row">
            <span>Contract Base Pay</span>
            <strong>{formatInr(summary.baseRewardInr)}</strong>
          </div>
          <div className="tlh-receipt-row">
            <span>Safe Cargo Integrity Bonus ({summary.cargoIntegrityPct}%)</span>
            <strong style={{ color: '#4ade80' }}>+{formatInr(summary.conditionBonusInr)}</strong>
          </div>
          <div className="tlh-receipt-row">
            <span>Distance / Time</span>
            <strong>
              {summary.distanceKm.toFixed(1)} km · {mins}m {secs}s
            </strong>
          </div>
          <div className="tlh-receipt-row">
            <span>Fuel Consumed</span>
            <strong>{summary.fuelUsedPct.toFixed(1)}%</strong>
          </div>
          <div className="tlh-receipt-row">
            <span>Career Progress</span>
            <strong>
              +{summary.xpGain} XP (Lv.{playerLevel}) · Rep {reputation}/100
            </strong>
          </div>
          <div className="tlh-receipt-total">
            <span>TOTAL EARNED (BALANCE: {formatInr(moneyInr)})</span>
            <strong>{formatInr(summary.totalPayoutInr)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {nextContract && (
            <button
              type="button"
              className="menu-btn menu-btn--primary"
              onClick={() => {
                getSharedAudioManager().playUi('confirm');
                onStartNextContract(nextContract.id);
              }}
            >
              Next Contract: {nextContract.title} ({formatInr(nextContract.rewardInr)})
            </button>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="menu-btn"
              onClick={() => {
                getSharedAudioManager().playUi('click');
                onOpenGarage();
              }}
            >
              My Garage &amp; Upgrades
            </button>
            <button
              type="button"
              className="menu-btn"
              onClick={() => {
                getSharedAudioManager().playUi('click');
                onContinueFreeDrive();
              }}
            >
              Continue Driving
            </button>
          </div>
          <button
            type="button"
            className="menu-btn"
            onClick={() => {
              getSharedAudioManager().playUi('click');
              onReturnToMenu();
            }}
          >
            Return to Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
