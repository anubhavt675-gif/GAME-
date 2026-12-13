import type { InputAction, KeyBindings } from '@/types/input';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  cameraSwitch: ['KeyC'],
  cameraReset: ['KeyX'],
  cameraPreset1: ['Digit1'],
  cameraPreset2: ['Digit2'],
  cameraPreset3: ['Digit3'],
  cameraPreset4: ['Digit4'],
  cameraPreset5: ['Digit5'],
  cameraPreset6: ['Digit6'],
  pause: ['Escape'],
  resetVehicle: ['KeyR'],
  toggleDebug: ['F3'],
  toggleInspector: ['KeyI'],
  toggleIgnition: ['KeyE'],
  gearUp: ['KeyT'],
  gearDown: ['KeyQ'],
  horn: ['KeyG'],
  toggleWipers: ['KeyV'],
  toggleHeadlights: ['KeyL'],
  indicatorLeft: ['BracketLeft'],
  indicatorRight: ['BracketRight'],
  toggleHazards: ['KeyH'],
  interact: ['KeyF'],
  togglePerfPanel: ['F8'],
};

const SCROLL_PREVENT_CODES = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class KeyboardController {
  private bindings: KeyBindings;
  private readonly pressedCodes = new Set<string>();
  private readonly previousTriggerState = new Map<InputAction, boolean>();
  private preventScrollActive = false;
  private attached = false;

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.isTypingIntoField(event.target)) {
      return;
    }

    if (this.preventScrollActive && SCROLL_PREVENT_CODES.has(event.code)) {
      event.preventDefault();
    }

    if (event.code === 'F3' || event.code === 'F8') {
      event.preventDefault();
    }

    this.pressedCodes.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressedCodes.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    this.pressedCodes.clear();
  };

  constructor(bindings: KeyBindings = DEFAULT_KEY_BINDINGS) {
    this.bindings = this.cloneBindings(bindings);
  }

  public attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  public detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.pressedCodes.clear();
    this.previousTriggerState.clear();
  }

  public setPreventScrollActive(active: boolean): void {
    this.preventScrollActive = active;
  }

  public updateBindings(bindings: KeyBindings): void {
    this.bindings = this.cloneBindings(bindings);
  }

  public getBindings(): KeyBindings {
    return this.cloneBindings(this.bindings);
  }

  public isActionHeld(action: InputAction): boolean {
    const codes = this.bindings[action];
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i];
      if (code && this.pressedCodes.has(code)) {
        return true;
      }
    }
    return false;
  }

  public isCodeHeld(code: string): boolean {
    return this.pressedCodes.has(code);
  }

  public consumeActionJustPressed(action: InputAction): boolean {
    const isPressed = this.isActionHeld(action);
    const wasPressed = this.previousTriggerState.get(action) ?? false;
    this.previousTriggerState.set(action, isPressed);
    return isPressed && !wasPressed;
  }

  public clearPressed(): void {
    this.pressedCodes.clear();
  }

  private isTypingIntoField(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private cloneBindings(source: KeyBindings): KeyBindings {
    const out = {} as KeyBindings;
    for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as InputAction[]) {
      const codes = source[action] ?? DEFAULT_KEY_BINDINGS[action];
      out[action] = [...codes];
    }
    return out;
  }
}
