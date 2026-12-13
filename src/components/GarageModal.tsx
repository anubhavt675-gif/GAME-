import { getSharedAudioManager } from '@audio/AudioManager';
import {
  PAINT_LIVERIES,
  TRUCK_UPGRADE_SPECS,
  formatInr,
  getReputationRank,
} from '@gameplay/story/StoryData';
import { useCareerStore } from '@stores/useCareerStore';

interface GarageModalProps {
  onClose: () => void;
  onSyncVehicleVitals?: () => void;
}

export function GarageModal({ onClose, onSyncVehicleVitals }: GarageModalProps) {
  const moneyInr = useCareerStore((s) => s.moneyInr);
  const playerLevel = useCareerStore((s) => s.playerLevel);
  const reputation = useCareerStore((s) => s.reputation);
  const completedDeliveries = useCareerStore((s) => s.completedDeliveries);
  const totalDistanceKm = useCareerStore((s) => s.totalDistanceKm);
  const truckFuelPct = useCareerStore((s) => s.truckFuelPct);
  const truckConditionPct = useCareerStore((s) => s.truckConditionPct);
  const upgrades = useCareerStore((s) => s.upgrades);

  const purchaseUpgrade = useCareerStore((s) => s.purchaseUpgrade);
  const selectOrBuyLivery = useCareerStore((s) => s.selectOrBuyLivery);
  const refuelTruck = useCareerStore((s) => s.refuelTruck);
  const repairTruck = useCareerStore((s) => s.repairTruck);

  const refuelCost = truckFuelPct >= 99 ? 0 : Math.max(150, Math.round((100 - truckFuelPct) * 12));
  const repairCost =
    truckConditionPct >= 99 ? 0 : Math.max(200, Math.round((100 - truckConditionPct) * 18));

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="My Garage">
      <div className="panel-card" style={{ maxWidth: 680 }}>
        <div className="panel-header">
          <div>
            <div className="menu-eyebrow" style={{ marginBottom: 2 }}>
              SHARMA TRANSPORT YARD · FLEET GARAGE
            </div>
            <h2 className="panel-title">My Garage &amp; Truck Upgrades</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="tlh-pill tlh-pill--gold">{formatInr(moneyInr)}</span>
            <button type="button" className="panel-close-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="tlh-stats-grid">
          <div className="tlh-stat-box">
            <span>LEVEL / RANK</span>
            <strong>
              Lv.{playerLevel} · {getReputationRank(reputation)}
            </strong>
          </div>
          <div className="tlh-stat-box">
            <span>DELIVERIES</span>
            <strong>{completedDeliveries} completed</strong>
          </div>
          <div className="tlh-stat-box">
            <span>ODOMETER</span>
            <strong>{totalDistanceKm.toFixed(1)} km</strong>
          </div>
          <div className="tlh-stat-box">
            <span>REPUTATION</span>
            <strong>{reputation} / 100</strong>
          </div>
        </div>

        <div className="tlh-service-row">
          <div className="tlh-service-card">
            <div>
              <div className="tlh-service-label">DIESEL FUEL LEVEL</div>
              <div className="tlh-service-val">{truckFuelPct}%</div>
            </div>
            <button
              type="button"
              className="menu-btn"
              style={{ width: 'auto', padding: '8px 14px', fontSize: 12 }}
              disabled={refuelCost === 0 || moneyInr < refuelCost}
              onClick={() => {
                if (refuelTruck(refuelCost)) {
                  getSharedAudioManager().playUi('confirm');
                  onSyncVehicleVitals?.();
                }
              }}
            >
              {refuelCost === 0 ? 'Tank Full' : `Refuel (${formatInr(refuelCost)})`}
            </button>
          </div>

          <div className="tlh-service-card">
            <div>
              <div className="tlh-service-label">TRUCK CONDITION</div>
              <div className="tlh-service-val">{truckConditionPct}%</div>
            </div>
            <button
              type="button"
              className="menu-btn"
              style={{ width: 'auto', padding: '8px 14px', fontSize: 12 }}
              disabled={repairCost === 0 || moneyInr < repairCost}
              onClick={() => {
                if (repairTruck(repairCost)) {
                  getSharedAudioManager().playUi('confirm');
                  onSyncVehicleVitals?.();
                }
              }}
            >
              {repairCost === 0 ? 'Mint Condition' : `Repair (${formatInr(repairCost)})`}
            </button>
          </div>
        </div>

        <h3 className="tlh-section-heading">Mechanical Upgrades</h3>
        <div className="tlh-upgrade-grid">
          {TRUCK_UPGRADE_SPECS.map((spec) => {
            const levelKey = `${spec.category}Level` as
              | 'engineLevel'
              | 'brakesLevel'
              | 'suspensionLevel'
              | 'fuelTankLevel';
            const level = upgrades[levelKey];
            const isMax = level >= spec.maxLevel;
            const cost = isMax ? 0 : (spec.costsInr[level] ?? 0);

            return (
              <div key={spec.category} className="tlh-upgrade-card">
                <div className="tlh-upgrade-head">
                  <strong>{spec.label}</strong>
                  <span className="tlh-pill">
                    Lv.{level}/{spec.maxLevel}
                  </span>
                </div>
                <p className="tlh-upgrade-desc">{spec.description}</p>
                <div className="tlh-upgrade-foot">
                  <span className="tlh-upgrade-bonus">{spec.bonusPerLevelLabel}</span>
                  <button
                    type="button"
                    className="menu-btn menu-btn--primary"
                    style={{ width: 'auto', padding: '6px 12px', fontSize: 11 }}
                    disabled={isMax || moneyInr < cost}
                    onClick={() => {
                      if (purchaseUpgrade(spec.category)) {
                        getSharedAudioManager().playUi('confirm');
                      }
                    }}
                  >
                    {isMax ? 'MAXED' : `Upgrade · ${formatInr(cost)}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <h3 className="tlh-section-heading">Indian Highway Paint Liveries</h3>
        <div className="tlh-livery-grid">
          {PAINT_LIVERIES.map((liv) => {
            const owned = upgrades.ownedLiveries.includes(liv.id);
            const active = upgrades.paintLivery === liv.id;
            return (
              <button
                key={liv.id}
                type="button"
                className={`tlh-livery-btn ${active ? 'tlh-livery-btn--active' : ''}`}
                disabled={!owned && moneyInr < liv.costInr}
                onClick={() => {
                  if (selectOrBuyLivery(liv.id)) {
                    getSharedAudioManager().playUi('click');
                  }
                }}
              >
                <span className="tlh-swatch" style={{ backgroundColor: liv.swatch }} />
                <span className="tlh-livery-name">{liv.name}</span>
                <span className="tlh-livery-price">
                  {active ? 'EQUIPPED' : owned ? 'APPLY' : formatInr(liv.costInr)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
