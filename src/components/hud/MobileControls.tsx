import { useRef, useState } from 'react';
import type { TouchControlKey, TouchSteeringStyle } from '@/types/input';

interface MobileControlsProps {
  steeringStyle: TouchSteeringStyle;
  handbrakeActive: boolean;
  headlightsOn: boolean;
  onTouchControl: (key: TouchControlKey, active: boolean) => void;
  onAnalogSteer: (value: number | null) => void;
  onToggleHandbrake?: () => void;
  onHorn: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onCycleCamera: () => void;
  onPause: () => void;
}

export function MobileControls({
  steeringStyle,
  handbrakeActive,
  headlightsOn,
  onTouchControl,
  onAnalogSteer,
  onHorn,
  onToggleHeadlights,
  onToggleWipers,
  onCycleCamera,
  onPause,
}: MobileControlsProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const wheelPointerIdRef = useRef<number | null>(null);
  const [wheelAngleDeg, setWheelAngleDeg] = useState(0);

  const bindPad = (key: TouchControlKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events in tests may omit pointer capture
      }
      onTouchControl(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchControl(key, false);
    },
    onPointerCancel: () => onTouchControl(key, false),
    onLostPointerCapture: () => onTouchControl(key, false),
  });

  const updateWheelFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    // Top is 0 deg; left/right tilt [-110, 110] deg maps smoothly to [-1, 1] steering
    const rawDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const clampedDeg = Math.max(-110, Math.min(110, rawDeg));
    setWheelAngleDeg(clampedDeg);
    onAnalogSteer(clampedDeg / 110);
  };

  const releaseWheel = () => {
    wheelPointerIdRef.current = null;
    setWheelAngleDeg(0);
    onAnalogSteer(null);
  };

  return (
    <div className="touch-controls" aria-label="Touch Controls" data-testid="touch-controls">
      <div className="touch-left-dock">
        {steeringStyle === 'wheel' ? (
          <div
            ref={wheelRef}
            className="touch-wheel"
            role="slider"
            aria-label="Virtual Steering Wheel"
            aria-valuemin={-100}
            aria-valuemax={100}
            aria-valuenow={Math.round((wheelAngleDeg / 110) * 100)}
            onPointerDown={(e) => {
              e.preventDefault();
              wheelPointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore in synthetic tests
              }
              updateWheelFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (wheelPointerIdRef.current !== e.pointerId) return;
              updateWheelFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (wheelPointerIdRef.current === e.pointerId) releaseWheel();
            }}
            onPointerCancel={releaseWheel}
            onLostPointerCapture={releaseWheel}
          >
            <div
              className="touch-wheel-rim"
              style={{ transform: `rotate(${wheelAngleDeg.toFixed(1)}deg)` }}
            >
              <span className="touch-wheel-spoke-h" />
              <span className="touch-wheel-spoke-v" />
              <span className="touch-wheel-marker" />
            </div>
          </div>
        ) : (
          <div className="touch-cluster">
            <button type="button" className="touch-pad-btn" {...bindPad('steerLeft')}>
              ◀ LEFT
            </button>
            <button type="button" className="touch-pad-btn" {...bindPad('steerRight')}>
              RIGHT ▶
            </button>
          </div>
        )}

        <div className="touch-utility-row">
          <button type="button" className="touch-mini-btn" onClick={onHorn}>
            HORN
          </button>
          <button
            type="button"
            className={`touch-mini-btn ${headlightsOn ? 'touch-mini-btn--active' : ''}`}
            onClick={onToggleHeadlights}
          >
            LIGHTS
          </button>
          <button type="button" className="touch-mini-btn" onClick={onToggleWipers}>
            WIPER
          </button>
          <button type="button" className="touch-mini-btn" onClick={onCycleCamera}>
            CAM
          </button>
          <button type="button" className="touch-mini-btn" onClick={onPause}>
            ||
          </button>
        </div>
      </div>

      <div className="touch-cluster touch-pedals">
        <button
          type="button"
          className={`touch-pad-btn ${handbrakeActive ? 'touch-pad-btn--active' : ''}`}
          {...bindPad('handbrake')}
        >
          PARK
        </button>
        <button type="button" className="touch-pad-btn touch-pad-btn--brake" {...bindPad('brake')}>
          BRAKE
        </button>
        <button type="button" className="touch-pad-btn touch-pad-btn--gas" {...bindPad('throttle')}>
          GAS
        </button>
      </div>
    </div>
  );
}
