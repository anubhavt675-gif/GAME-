import type { HardwareCapabilities, QualityPreset } from '@/types/graphics';
import { CpuIcon, LayersIcon, MonitorIcon } from './MenuIcons';

interface SystemStatusBarProps {
  hardware: HardwareCapabilities;
  qualityPreset: QualityPreset;
}

export function SystemStatusBar({ hardware, qualityPreset }: SystemStatusBarProps) {
  return (
    <footer className="hm-status-bar" aria-label="System Hardware and Engine Readiness">
      <div className="hm-status-group">
        <div className="hm-status-item">
          <span
            className={`hm-status-dot ${hardware.webgl2Supported ? 'hm-status-dot--ok' : 'hm-status-dot--err'}`}
            aria-hidden="true"
          />
          <span className="hm-status-label">WebGL 2:</span>
          <span
            className={`hm-status-val ${hardware.webgl2Supported ? 'hm-status-val--ok' : 'hm-status-val--err'}`}
          >
            {hardware.webgl2Supported ? 'READY' : 'UNSUPPORTED'}
          </span>
        </div>

        <span className="hm-status-divider" aria-hidden="true" />

        <div className="hm-status-item">
          <span
            className={`hm-status-dot ${hardware.wasmSupported ? 'hm-status-dot--ok' : 'hm-status-dot--err'}`}
            aria-hidden="true"
          />
          <span className="hm-status-label">WASM:</span>
          <span
            className={`hm-status-val ${hardware.wasmSupported ? 'hm-status-val--ok' : 'hm-status-val--err'}`}
          >
            {hardware.wasmSupported ? 'READY' : 'UNSUPPORTED'}
          </span>
        </div>
      </div>

      <div className="hm-status-group hm-status-group--right">
        <div className="hm-status-item">
          <MonitorIcon className="hm-status-icon" />
          <span className="hm-status-label">PRESET:</span>
          <span className="hm-status-val hm-status-val--amber">{qualityPreset}</span>
        </div>

        <span className="hm-status-divider" aria-hidden="true" />

        <div className="hm-status-item">
          <LayersIcon className="hm-status-icon" />
          <span className="hm-status-label">TIER:</span>
          <span className="hm-status-val hm-status-val--amber">{hardware.tier.toUpperCase()}</span>
        </div>

        <span className="hm-status-divider" aria-hidden="true" />

        <div className="hm-status-item">
          <CpuIcon className="hm-status-icon" />
          <span className="hm-status-label">CORES:</span>
          <span className="hm-status-val hm-status-val--amber">{hardware.hardwareConcurrency}</span>
        </div>
      </div>
    </footer>
  );
}
