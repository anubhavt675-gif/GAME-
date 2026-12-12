import { memo, useEffect, useRef } from 'react';
import { GameEngine } from '@core/GameEngine';
import { useGameStore } from '@stores/useGameStore';
import type { EngineTelemetry } from '@/types/engine';

interface GameCanvasProps {
  onEngineMount: (engine: GameEngine | null) => void;
  onTelemetry: (telemetry: EngineTelemetry) => void;
}

export const GameCanvas = memo(function GameCanvas({
  onEngineMount,
  onTelemetry,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onEngineMountRef = useRef(onEngineMount);
  const onTelemetryRef = useRef(onTelemetry);

  useEffect(() => {
    onEngineMountRef.current = onEngineMount;
    onTelemetryRef.current = onTelemetry;
  }, [onEngineMount, onTelemetry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialState = useGameStore.getState();

    const engine = new GameEngine({
      canvas,
      initialQualityPreset: initialState.qualityPreset,
      autoQuality: initialState.autoQuality,
      manualQualityOverride: initialState.manualQualityOverride,
      audioSettings: initialState.audio,
      keyBindings: initialState.keyBindings,
      showPhysicsDebug: initialState.showPhysicsDebug,
      drivingOptions: initialState.drivingOptions,
      cargoPreset: initialState.cargoPreset,
      cameraSettings: initialState.cameraSettings,
      mirrorSettings: initialState.mirrorSettings,
      touchSensitivity: initialState.touchSensitivity,
      weatherPreferences: initialState.weatherPreferences,
      trafficSettings: initialState.trafficSettings,
      onProgress: (progress) => {
        useGameStore.getState().setLoadingProgress(progress.ratio, progress.label);
      },
      onReady: () => {
        useGameStore.getState().setPlaying();
      },
      onTelemetry: (snapshot) => {
        onTelemetryRef.current(snapshot);
      },
      onPausedChange: (paused) => {
        useGameStore.getState().setPaused(paused);
      },
      onError: (err) => {
        useGameStore.getState().setError(err);
      },
      onContextLossChange: (lost) => {
        useGameStore.getState().setContextLost(lost);
      },
      onQualityAutoChanged: (preset) => {
        useGameStore.getState().setQualityPreset(preset, false);
      },
      onPhysicsDebugToggle: (enabled) => {
        useGameStore.getState().setShowPhysicsDebug(enabled);
      },
    });

    onEngineMountRef.current(engine);
    void engine.init();

    // Imperative preference subscriptions so React never re-renders the canvas
    let prevQuality = initialState.qualityPreset;
    let prevAuto = initialState.autoQuality;
    let prevManual = initialState.manualQualityOverride;
    let prevAudio = initialState.audio;
    let prevBindings = initialState.keyBindings;
    let prevDebug = initialState.showPhysicsDebug;
    let prevDriving = initialState.drivingOptions;
    let prevCargo = initialState.cargoPreset;
    let prevCamSettings = initialState.cameraSettings;
    let prevMirrorSettings = initialState.mirrorSettings;
    let prevTouchSens = initialState.touchSensitivity;
    let prevWeather = initialState.weatherPreferences;
    let prevTraffic = initialState.trafficSettings;

    const unsubStore = useGameStore.subscribe((state) => {
      if (state.qualityPreset !== prevQuality || state.manualQualityOverride !== prevManual) {
        prevQuality = state.qualityPreset;
        prevManual = state.manualQualityOverride;
        engine.setQualityPreset(state.qualityPreset, state.manualQualityOverride);
      }
      if (state.autoQuality !== prevAuto) {
        prevAuto = state.autoQuality;
        engine.setAutoQuality(state.autoQuality);
      }
      if (state.audio !== prevAudio) {
        prevAudio = state.audio;
        engine.setAudioSettings(state.audio);
      }
      if (state.keyBindings !== prevBindings) {
        prevBindings = state.keyBindings;
        engine.setKeyBindings(state.keyBindings);
      }
      if (state.showPhysicsDebug !== prevDebug) {
        prevDebug = state.showPhysicsDebug;
        engine.setPhysicsDebug(state.showPhysicsDebug);
      }
      if (state.drivingOptions !== prevDriving) {
        prevDriving = state.drivingOptions;
        engine.setDrivingOptions(state.drivingOptions);
      }
      if (state.cargoPreset !== prevCargo) {
        prevCargo = state.cargoPreset;
        engine.setCargoPreset(state.cargoPreset);
      }
      if (state.cameraSettings !== prevCamSettings) {
        prevCamSettings = state.cameraSettings;
        engine.setCameraSettings(state.cameraSettings);
      }
      if (state.mirrorSettings !== prevMirrorSettings) {
        prevMirrorSettings = state.mirrorSettings;
        engine.setMirrorSettings(state.mirrorSettings);
      }
      if (state.touchSensitivity !== prevTouchSens) {
        prevTouchSens = state.touchSensitivity;
        engine.setTouchSensitivity(state.touchSensitivity);
      }
      if (state.weatherPreferences !== prevWeather) {
        prevWeather = state.weatherPreferences;
        engine.setWeatherPreferences(state.weatherPreferences);
      }
      if (state.trafficSettings !== prevTraffic) {
        prevTraffic = state.trafficSettings;
        engine.setTrafficSettings(state.trafficSettings);
      }
    });

    return () => {
      unsubStore();
      onEngineMountRef.current(null);
      engine.dispose();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="game-canvas"
      tabIndex={0}
      aria-label="3D Simulation Canvas"
    />
  );
});
