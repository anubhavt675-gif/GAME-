import { memo } from 'react';
import type { EngineTelemetry } from '@/types/engine';

interface PerformanceDebugPanelProps {
  telemetry: EngineTelemetry;
  onClose: () => void;
}

export const PerformanceDebugPanel = memo(function PerformanceDebugPanel({
  telemetry,
  onClose,
}: PerformanceDebugPanelProps) {
  const fpsColor =
    telemetry.fps >= 50 ? '#4ade80' : telemetry.fps >= 30 ? '#facc15' : '#f87171';
  const presetDisplay = telemetry.autoQuality
    ? `AUTO (${telemetry.qualityPreset})`
    : telemetry.qualityPreset;
  const resDisplay =
    telemetry.renderWidth && telemetry.renderHeight
      ? `${telemetry.renderWidth}×${telemetry.renderHeight} (${Math.round(telemetry.renderScale * 100)}%)`
      : `${Math.round(telemetry.renderScale * 100)}%`;
  const memDisplay =
    typeof telemetry.memoryUsedMb === 'number' ? `${telemetry.memoryUsedMb.toFixed(1)} MB` : 'N/A';

  return (
    <aside
      className="perf-debug-panel"
      data-testid="perf-debug-panel"
      aria-label="Developer Performance Panel"
    >
      <div className="perf-debug-header">
        <span>PERFORMANCE PROFILER [F8]</span>
        <button type="button" className="perf-debug-close" onClick={onClose} title="Hide [F8]">
          ×
        </button>
      </div>

      <div className="perf-debug-grid">
        <div className="perf-debug-row">
          <span>Current FPS</span>
          <strong style={{ color: fpsColor }}>{telemetry.fps} FPS</strong>
        </div>
        <div className="perf-debug-row">
          <span>Average FPS</span>
          <strong>{telemetry.avgFps} FPS</strong>
        </div>
        <div className="perf-debug-row">
          <span>Frame Time</span>
          <strong>{telemetry.frameTimeMs.toFixed(1)} ms</strong>
        </div>
        <div className="perf-debug-row">
          <span>Graphics Preset</span>
          <strong>{presetDisplay}</strong>
        </div>
        <div className="perf-debug-row">
          <span>Render Resolution</span>
          <strong>{resDisplay}</strong>
        </div>
        <div className="perf-debug-row">
          <span>Draw Calls</span>
          <strong>{telemetry.drawCalls}</strong>
        </div>
        <div className="perf-debug-row">
          <span>Rendered Triangles</span>
          <strong>{telemetry.triangles.toLocaleString()}</strong>
        </div>
        <div className="perf-debug-row">
          <span>Loaded World Chunks</span>
          <strong>
            {telemetry.loadedChunks} ({telemetry.activeColliders} col)
          </strong>
        </div>
        <div className="perf-debug-row">
          <span>Active Traffic</span>
          <strong>{telemetry.trafficActiveCount} vehicles</strong>
        </div>
        <div className="perf-debug-row">
          <span>JS Heap Memory</span>
          <strong>{memDisplay}</strong>
        </div>
      </div>

      <div className="perf-debug-subsystems">
        <span>PHY {telemetry.physicsMs.toFixed(1)}ms</span>
        <span>TER {telemetry.terrainMs.toFixed(1)}ms</span>
        <span>RD {telemetry.roadMs.toFixed(1)}ms</span>
        <span>VEG {telemetry.vegetationMs.toFixed(1)}ms</span>
        <span>GPU {telemetry.renderMs.toFixed(1)}ms</span>
      </div>
    </aside>
  );
});
