import { getSharedAudioManager } from '@audio/AudioManager';
import {
  TRANSPORT_CONTRACTS,
  formatInr,
  type TransportContract,
} from '@gameplay/story/StoryData';
import { useCareerStore } from '@stores/useCareerStore';

interface ContractsModalProps {
  onClose: () => void;
  onAcceptContract: (contractId: string) => void;
}

export function ContractsModal({ onClose, onAcceptContract }: ContractsModalProps) {
  const completedDeliveries = useCareerStore((s) => s.completedDeliveries);
  const completedContractIds = useCareerStore((s) => s.completedContractIds);
  const selectedContractId = useCareerStore((s) => s.selectedContractId);
  const moneyInr = useCareerStore((s) => s.moneyInr);

  const handleSelect = (contract: TransportContract) => {
    getSharedAudioManager().playUi('confirm');
    onAcceptContract(contract.id);
  };

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Transport Contracts">
      <div className="panel-card" style={{ maxWidth: 680 }}>
        <div className="panel-header">
          <div>
            <div className="menu-eyebrow" style={{ marginBottom: 2 }}>
              SHARMA TRANSPORT CO. · DISPATCH BOARD
            </div>
            <h2 className="panel-title">Transport Contracts</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="tlh-pill tlh-pill--gold">{formatInr(moneyInr)}</span>
            <button type="button" className="panel-close-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="tlh-card-list">
          {TRANSPORT_CONTRACTS.map((contract) => {
            const unlocked = completedDeliveries >= contract.requiredDeliveries;
            const done = completedContractIds.includes(contract.id);
            const isSelected = selectedContractId === contract.id;

            return (
              <div
                key={contract.id}
                className={`tlh-contract-card ${!unlocked ? 'tlh-contract-card--locked' : ''} ${
                  isSelected ? 'tlh-contract-card--active' : ''
                }`}
              >
                <div className="tlh-contract-top">
                  <div>
                    <div className="tlh-contract-meta">
                      <span>CHAPTER {contract.chapter}</span>
                      <span>·</span>
                      <span>{contract.distanceKm.toFixed(1)} KM</span>
                      <span>·</span>
                      <span>{(contract.cargoWeightKg / 1000).toFixed(1)} t</span>
                      {done && <span className="tlh-tag-done">COMPLETED</span>}
                    </div>
                    <h3 className="tlh-contract-title">{contract.title}</h3>
                  </div>
                  <div className="tlh-contract-payout">{formatInr(contract.rewardInr)}</div>
                </div>

                <div className="tlh-contract-route">
                  <span>{contract.originLabel}</span>
                  <span className="tlh-route-arrow">→</span>
                  <strong>{contract.destinationLabel}</strong>
                </div>

                <p className="tlh-contract-desc">
                  <strong>Cargo:</strong> {contract.cargoName} — {contract.briefing}
                </p>

                <div className="tlh-contract-footer">
                  <span className="tlh-contract-client">Client: {contract.customer}</span>
                  {unlocked ? (
                    <button
                      type="button"
                      className="menu-btn menu-btn--primary"
                      style={{ width: 'auto', padding: '8px 16px', fontSize: 12 }}
                      onClick={() => handleSelect(contract)}
                    >
                      {isSelected ? 'Drive Contract' : 'Accept & Drive'}
                    </button>
                  ) : (
                    <span className="tlh-lock-badge">
                      Requires {contract.requiredDeliveries} deliveries
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
