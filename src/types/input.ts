export type InputAction =
  | 'throttle'
  | 'brake'
  | 'steerLeft'
  | 'steerRight'
  | 'handbrake'
  | 'cameraSwitch'
  | 'cameraReset'
  | 'cameraPreset1'
  | 'cameraPreset2'
  | 'cameraPreset3'
  | 'cameraPreset4'
  | 'cameraPreset5'
  | 'cameraPreset6'
  | 'pause'
  | 'resetVehicle'
  | 'toggleDebug'
  | 'toggleInspector'
  | 'toggleIgnition'
  | 'gearUp'
  | 'gearDown'
  | 'horn'
  | 'toggleWipers'
  | 'toggleHeadlights'
  | 'indicatorLeft'
  | 'indicatorRight'
  | 'toggleHazards'
  | 'interact'
  | 'togglePerfPanel';

export type KeyBindings = Record<InputAction, string[]>;

export interface InputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export interface InspectorMoveInput {
  forward: number;
  right: number;
  up: number;
  boost: boolean;
}

export type TouchControlKey = 'throttle' | 'brake' | 'steerLeft' | 'steerRight' | 'handbrake';

export type TouchSteeringStyle = 'buttons' | 'wheel';
