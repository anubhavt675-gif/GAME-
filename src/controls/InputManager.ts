import type { EventBus } from '@core/EventBus';
import type { InputState, InspectorMoveInput, KeyBindings, TouchControlKey } from '@/types/input';
import { clamp, damp } from '@utils/math';
import { DEFAULT_KEY_BINDINGS, KeyboardController } from './KeyboardController';
import { TouchController } from './TouchController';

export class InputManager {
  public readonly keyboard: KeyboardController;
  public readonly touch: TouchController;
  private readonly eventBus: EventBus | null;

  private readonly state: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
  };

  private readonly inspectorMove: InspectorMoveInput = {
    forward: 0,
    right: 0,
    up: 0,
    boost: false,
  };

  private inspectorMode = false;
  private gamepadSteer = 0;
  private gamepadThrottle = 0;
  private gamepadBrake = 0;
  private gamepadHandbrake = false;

  constructor(eventBus: EventBus | null = null, bindings: KeyBindings = DEFAULT_KEY_BINDINGS) {
    this.eventBus = eventBus;
    this.keyboard = new KeyboardController(bindings);
    this.touch = new TouchController();
  }

  public attach(): void {
    this.keyboard.attach();
  }

  public detach(): void {
    this.keyboard.detach();
    this.touch.clear();
    this.resetState();
  }

  public setGameplayInputActive(active: boolean): void {
    this.keyboard.setPreventScrollActive(active);
    if (!active) {
      this.touch.clear();
    }
  }

  public setInspectorMode(enabled: boolean): void {
    this.inspectorMode = enabled;
    if (enabled) {
      this.resetState();
    }
  }

  public updateBindings(bindings: KeyBindings): void {
    this.keyboard.updateBindings(bindings);
  }

  public setTouchControl(key: TouchControlKey, active: boolean): void {
    this.touch.setControl(key, active);
  }

  public setTouchAnalogSteer(value: number | null): void {
    this.touch.setAnalogSteer(value);
  }

  public setTouchSensitivity(sensitivity: number): void {
    this.touch.setSensitivity(sensitivity);
  }

  public isHornHeld(): boolean {
    return this.keyboard.isActionHeld('horn');
  }

  public update(dt: number, gameplayActive: boolean): InputState {
    if (this.keyboard.consumeActionJustPressed('pause')) {
      this.eventBus?.emit('input:action', { action: 'pause' });
    }
    if (this.keyboard.consumeActionJustPressed('toggleDebug')) {
      this.eventBus?.emit('input:action', { action: 'toggleDebug' });
    }
    if (this.keyboard.consumeActionJustPressed('togglePerfPanel')) {
      this.eventBus?.emit('input:action', { action: 'togglePerfPanel' });
    }

    if (!gameplayActive) {
      this.resetState();
      this.resetInspectorMove();
      return this.state;
    }

    if (this.keyboard.consumeActionJustPressed('toggleInspector')) {
      this.eventBus?.emit('input:action', { action: 'toggleInspector' });
    }

    if (this.inspectorMode) {
      this.resetState();
      const fwd =
        (this.keyboard.isActionHeld('throttle') ? 1 : 0) -
        (this.keyboard.isActionHeld('brake') ? 1 : 0);
      const right =
        (this.keyboard.isActionHeld('steerRight') ? 1 : 0) -
        (this.keyboard.isActionHeld('steerLeft') ? 1 : 0);
      const up =
        (this.keyboard.isCodeHeld('KeyE') || this.keyboard.isCodeHeld('Space') ? 1 : 0) -
        (this.keyboard.isCodeHeld('KeyQ') || this.keyboard.isCodeHeld('ControlLeft') ? 1 : 0);
      this.inspectorMove.forward = fwd;
      this.inspectorMove.right = right;
      this.inspectorMove.up = up;
      this.inspectorMove.boost =
        this.keyboard.isCodeHeld('ShiftLeft') || this.keyboard.isCodeHeld('ShiftRight');
      return this.state;
    }

    this.resetInspectorMove();

    if (this.keyboard.consumeActionJustPressed('cameraSwitch')) {
      this.eventBus?.emit('input:action', { action: 'cameraSwitch' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraReset')) {
      this.eventBus?.emit('input:action', { action: 'cameraReset' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset1')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset1' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset2')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset2' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset3')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset3' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset4')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset4' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset5')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset5' });
    }
    if (this.keyboard.consumeActionJustPressed('cameraPreset6')) {
      this.eventBus?.emit('input:action', { action: 'cameraPreset6' });
    }
    if (this.keyboard.consumeActionJustPressed('resetVehicle')) {
      this.eventBus?.emit('input:action', { action: 'resetVehicle' });
    }
    if (this.keyboard.consumeActionJustPressed('toggleIgnition')) {
      this.eventBus?.emit('input:action', { action: 'toggleIgnition' });
    }
    if (this.keyboard.consumeActionJustPressed('interact')) {
      this.eventBus?.emit('input:action', { action: 'interact' });
    }
    if (this.keyboard.consumeActionJustPressed('gearUp')) {
      this.eventBus?.emit('input:action', { action: 'gearUp' });
    }
    if (this.keyboard.consumeActionJustPressed('gearDown')) {
      this.eventBus?.emit('input:action', { action: 'gearDown' });
    }
    if (this.keyboard.consumeActionJustPressed('horn')) {
      this.eventBus?.emit('input:action', { action: 'horn' });
    }
    if (this.keyboard.consumeActionJustPressed('toggleWipers')) {
      this.eventBus?.emit('input:action', { action: 'toggleWipers' });
    }
    if (this.keyboard.consumeActionJustPressed('toggleHeadlights')) {
      this.eventBus?.emit('input:action', { action: 'toggleHeadlights' });
    }
    if (this.keyboard.consumeActionJustPressed('indicatorLeft')) {
      this.eventBus?.emit('input:action', { action: 'indicatorLeft' });
    }
    if (this.keyboard.consumeActionJustPressed('indicatorRight')) {
      this.eventBus?.emit('input:action', { action: 'indicatorRight' });
    }
    if (this.keyboard.consumeActionJustPressed('toggleHazards')) {
      this.eventBus?.emit('input:action', { action: 'toggleHazards' });
    }

    this.pollGamepad();

    const keyThrottle =
      this.keyboard.isActionHeld('throttle') || this.touch.getControl('throttle') ? 1 : 0;
    const keyBrake = this.keyboard.isActionHeld('brake') || this.touch.getControl('brake') ? 1 : 0;
    const keyLeft =
      this.keyboard.isActionHeld('steerLeft') || this.touch.getControl('steerLeft') ? 1 : 0;
    const keyRight =
      this.keyboard.isActionHeld('steerRight') || this.touch.getControl('steerRight') ? 1 : 0;

    const targetThrottle = clamp(Math.max(keyThrottle, this.gamepadThrottle), 0, 1);
    const targetBrake = clamp(Math.max(keyBrake, this.gamepadBrake), 0, 1);
    const touchAnalog = this.touch.getAnalogSteer();
    const keySteer = keyRight - keyLeft;
    const targetSteer = clamp(
      touchAnalog !== null
        ? touchAnalog
        : Math.abs(keySteer) > 0.05
          ? keySteer *
            (this.touch.getControl('steerLeft') || this.touch.getControl('steerRight')
              ? this.touch.getSensitivity()
              : 1)
          : this.gamepadSteer,
      -1,
      1,
    );

    this.state.throttle = damp(this.state.throttle, targetThrottle, 14, dt);
    this.state.brake = damp(this.state.brake, targetBrake, 16, dt);
    this.state.steer = damp(this.state.steer, targetSteer, 11, dt);
    this.state.handbrake =
      this.keyboard.isActionHeld('handbrake') ||
      this.touch.getControl('handbrake') ||
      this.gamepadHandbrake;

    return this.state;
  }

  public getState(): InputState {
    return this.state;
  }

  public getInspectorMove(): InspectorMoveInput {
    return this.inspectorMove;
  }

  private resetState(): void {
    this.state.throttle = 0;
    this.state.brake = 0;
    this.state.steer = 0;
    this.state.handbrake = false;
  }

  private resetInspectorMove(): void {
    this.inspectorMove.forward = 0;
    this.inspectorMove.right = 0;
    this.inspectorMove.up = 0;
    this.inspectorMove.boost = false;
  }

  private pollGamepad(): void {
    this.gamepadSteer = 0;
    this.gamepadThrottle = 0;
    this.gamepadBrake = 0;
    this.gamepadHandbrake = false;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }

    const pads = navigator.getGamepads();
    const pad = pads?.[0];
    if (!pad || !pad.connected) return;

    const rawSteer = pad.axes[0] ?? 0;
    this.gamepadSteer = Math.abs(rawSteer) > 0.12 ? rawSteer : 0;
    this.gamepadThrottle = pad.buttons[7]?.value ?? 0;
    this.gamepadBrake = pad.buttons[6]?.value ?? 0;
    this.gamepadHandbrake = Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);
  }
}
