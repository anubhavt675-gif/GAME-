import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_AUDIO_SETTINGS } from '@audio/AudioConfig';
import { getSharedAudioManager } from '@audio/AudioManager';
import { normalizeAudioSettings } from '@audio/AudioSettings';
import { DEFAULT_KEY_BINDINGS } from '@controls/KeyboardController';
import type { MissionState } from '@gameplay/missions';
import { DEFAULT_TRAFFIC_SETTINGS } from '@gameplay/traffic/TrafficConfig';
import type { TrafficSettings } from '@gameplay/traffic/TrafficTypes';
import {
  DEFAULT_DRIVING_OPTIONS,
  type CargoPresetId,
  type TruckDrivingOptions,
} from '@physics/vehicle/VehiclePhysicsConfig';
import { type CameraSettings, DEFAULT_CAMERA_SETTINGS } from '@rendering/cameras/CameraConfig';
import type { AudioSettings, EngineError, GameStatus } from '@/types/engine';
import type { GraphicsTier, QualityPreset } from '@/types/graphics';
import { GRAPHICS_TIER_SPECS, presetToDefaultTier } from '@optimization/QualityManager';
import type { KeyBindings, TouchSteeringStyle } from '@/types/input';
import { detectHardwareCapabilities } from '@utils/webgl';
import { DEFAULT_MIRROR_SETTINGS, type MirrorSettings } from '@vehicles/interior/MirrorSystem';
import { DEFAULT_WEATHER_PREFERENCES } from '@world/weather/WeatherConfig';
import type { WeatherPreferences } from '@world/weather/WeatherTypes';

export type ActiveModal =
  | 'none'
  | 'settings'
  | 'controls'
  | 'credits'
  | 'contracts'
  | 'garage'
  | 'chapters';

interface GameStoreState {
  // Low-frequency runtime status
  status: GameStatus;
  loadingProgress: number;
  loadingLabel: string;
  error: EngineError | null;
  contextLost: boolean;
  hasSavedSession: boolean;
  startWithIntro: boolean;
  activeModal: ActiveModal;
  missionState: MissionState | null;

  // Persisted player preferences
  qualityPreset: QualityPreset;
  graphicsTier: GraphicsTier;
  manualQualityOverride: boolean;
  autoQuality: boolean;
  audio: AudioSettings;
  keyBindings: KeyBindings;
  showPhysicsDebug: boolean;
  showPerfPanel: boolean;
  drivingOptions: TruckDrivingOptions;
  cargoPreset: CargoPresetId;
  cameraSettings: CameraSettings;
  mirrorSettings: MirrorSettings;
  hudVisible: boolean;
  cockpitMinimalHud: boolean;
  touchSteeringStyle: TouchSteeringStyle;
  touchSensitivity: number;
  forceTouchControls: boolean;
  weatherPreferences: WeatherPreferences;
  trafficSettings: TrafficSettings;

  // Actions
  startSession: () => void;
  setPlaying: () => void;
  setPaused: (paused: boolean) => void;
  returnToMenu: () => void;
  setLoadingProgress: (ratio: number, label: string) => void;
  setError: (error: EngineError | null) => void;
  setContextLost: (lost: boolean) => void;
  setActiveModal: (modal: ActiveModal) => void;
  setQualityPreset: (preset: QualityPreset, manual?: boolean) => void;
  setGraphicsTier: (tier: GraphicsTier, manual?: boolean) => void;
  setAutoQuality: (enabled: boolean) => void;
  setAudioSettings: (patch: Partial<AudioSettings>) => void;
  setKeyBindings: (bindings: KeyBindings) => void;
  resetKeyBindings: () => void;
  setShowPhysicsDebug: (enabled: boolean) => void;
  setShowPerfPanel: (enabled: boolean) => void;
  setHasSavedSession: (hasSave: boolean) => void;
  setStartWithIntro: (withIntro: boolean) => void;
  setDrivingOptions: (patch: Partial<TruckDrivingOptions>) => void;
  setCargoPreset: (preset: CargoPresetId) => void;
  setCameraSettings: (patch: Partial<CameraSettings>) => void;
  setMirrorSettings: (patch: Partial<MirrorSettings>) => void;
  setHudVisible: (visible: boolean) => void;
  setCockpitMinimalHud: (minimal: boolean) => void;
  setTouchSteeringStyle: (style: TouchSteeringStyle) => void;
  setTouchSensitivity: (sensitivity: number) => void;
  setForceTouchControls: (force: boolean) => void;
  setWeatherPreferences: (patch: Partial<WeatherPreferences>) => void;
  resetWeatherPreferences: () => void;
  setTrafficSettings: (patch: Partial<TrafficSettings>) => void;
}

const initialCapabilities = detectHardwareCapabilities();

export const useGameStore = create<GameStoreState>()(
  persist(
    (set) => ({
      status: 'menu',
      loadingProgress: 0,
      loadingLabel: 'Standby',
      error: null,
      contextLost: false,
      hasSavedSession: false,
      startWithIntro: false,
      activeModal: 'none',
      missionState: null,

      qualityPreset: initialCapabilities.recommendedPreset,
      graphicsTier: initialCapabilities.recommendedTier,
      manualQualityOverride: false,
      autoQuality: true,
      audio: { ...DEFAULT_AUDIO_SETTINGS },
      keyBindings: DEFAULT_KEY_BINDINGS,
      showPhysicsDebug: false,
      showPerfPanel: false,
      drivingOptions: DEFAULT_DRIVING_OPTIONS,
      cargoPreset: 'empty',
      cameraSettings: { ...DEFAULT_CAMERA_SETTINGS },
      mirrorSettings: { ...DEFAULT_MIRROR_SETTINGS },
      hudVisible: true,
      cockpitMinimalHud: true,
      touchSteeringStyle: 'buttons',
      touchSensitivity: 1.0,
      forceTouchControls: false,
      weatherPreferences: { ...DEFAULT_WEATHER_PREFERENCES },
      trafficSettings: { ...DEFAULT_TRAFFIC_SETTINGS },

      startSession: () =>
        set({
          status: 'loading',
          loadingProgress: 0.05,
          loadingLabel: 'Preparing engine subsystems...',
          error: null,
          contextLost: false,
          activeModal: 'none',
        }),

      setPlaying: () =>
        set({
          status: 'playing',
          loadingProgress: 1,
          loadingLabel: 'Ready',
        }),

      setPaused: (paused) =>
        set((state) => {
          if (state.status === 'error' || state.status === 'menu') return state;
          return { status: paused ? 'paused' : 'playing' };
        }),

      returnToMenu: () =>
        set({
          status: 'menu',
          loadingProgress: 0,
          loadingLabel: 'Standby',
          error: null,
          contextLost: false,
          activeModal: 'none',
        }),

      setLoadingProgress: (ratio, label) =>
        set({
          loadingProgress: ratio,
          loadingLabel: label,
        }),

      setError: (error) =>
        set((state) => ({
          error,
          status: error ? 'error' : state.status,
        })),

      setContextLost: (lost) => set({ contextLost: lost }),

      setActiveModal: (activeModal) => set({ activeModal }),

      setQualityPreset: (qualityPreset, manual = true) =>
        set({
          qualityPreset,
          graphicsTier: presetToDefaultTier(qualityPreset),
          manualQualityOverride: manual,
        }),

      setGraphicsTier: (graphicsTier, manual = true) =>
        set({
          graphicsTier,
          qualityPreset: GRAPHICS_TIER_SPECS[graphicsTier].basePreset,
          autoQuality: !manual,
          manualQualityOverride: manual,
        }),

      setAutoQuality: (autoQuality) =>
        set((state) => ({
          autoQuality,
          manualQualityOverride: autoQuality ? false : state.manualQualityOverride,
          ...(autoQuality
            ? {
                qualityPreset: initialCapabilities.recommendedPreset,
                graphicsTier: initialCapabilities.recommendedTier,
              }
            : {}),
        })),

      setAudioSettings: (patch) =>
        set((state) => {
          const next = normalizeAudioSettings({
            ...state.audio,
            ...patch,
            ambient:
              patch.ambient ??
              (patch.environment !== undefined || patch.weather !== undefined
                ? ((patch.environment ?? state.audio.environment) +
                    (patch.weather ?? state.audio.weather)) *
                  0.5
                : state.audio.ambient),
          });
          getSharedAudioManager().applySettings(next);
          return { audio: next };
        }),

      setKeyBindings: (keyBindings) => set({ keyBindings }),

      resetKeyBindings: () => set({ keyBindings: DEFAULT_KEY_BINDINGS }),

      setShowPhysicsDebug: (showPhysicsDebug) => set({ showPhysicsDebug }),
      setShowPerfPanel: (showPerfPanel) => set({ showPerfPanel }),
      setHasSavedSession: (hasSavedSession) => set({ hasSavedSession }),
      setStartWithIntro: (startWithIntro) => set({ startWithIntro }),

      setDrivingOptions: (patch) =>
        set((state) => ({
          drivingOptions: { ...state.drivingOptions, ...patch },
        })),

      setCargoPreset: (cargoPreset) => set({ cargoPreset }),

      setCameraSettings: (patch) =>
        set((state) => ({
          cameraSettings: { ...state.cameraSettings, ...patch },
        })),

      setMirrorSettings: (patch) =>
        set((state) => ({
          mirrorSettings: { ...state.mirrorSettings, ...patch },
        })),

      setHudVisible: (hudVisible) => set({ hudVisible }),

      setCockpitMinimalHud: (cockpitMinimalHud) => set({ cockpitMinimalHud }),

      setTouchSteeringStyle: (touchSteeringStyle) => set({ touchSteeringStyle }),

      setTouchSensitivity: (touchSensitivity) => set({ touchSensitivity }),

      setForceTouchControls: (forceTouchControls) => set({ forceTouchControls }),

      setWeatherPreferences: (patch) =>
        set((state) => ({
          weatherPreferences: { ...state.weatherPreferences, ...patch },
        })),

      resetWeatherPreferences: () =>
        set({ weatherPreferences: { ...DEFAULT_WEATHER_PREFERENCES } }),

      setTrafficSettings: (patch) =>
        set((state) => ({
          trafficSettings: { ...state.trafficSettings, ...patch },
        })),
    }),
    {
      name: 'hts3d-preferences-v1',
      partialize: (state) => ({
        qualityPreset: state.qualityPreset,
        graphicsTier: state.graphicsTier,
        manualQualityOverride: state.manualQualityOverride,
        autoQuality: state.autoQuality,
        audio: state.audio,
        keyBindings: state.keyBindings,
        showPhysicsDebug: state.showPhysicsDebug,
        drivingOptions: state.drivingOptions,
        cargoPreset: state.cargoPreset,
        cameraSettings: state.cameraSettings,
        mirrorSettings: state.mirrorSettings,
        hudVisible: state.hudVisible,
        cockpitMinimalHud: state.cockpitMinimalHud,
        touchSteeringStyle: state.touchSteeringStyle,
        touchSensitivity: state.touchSensitivity,
        forceTouchControls: state.forceTouchControls,
        weatherPreferences: state.weatherPreferences,
        trafficSettings: state.trafficSettings,
      }),
      merge: (persisted, current) => {
        const p = (persisted as Partial<GameStoreState> | undefined) ?? {};
        return {
          ...current,
          ...p,
          audio: normalizeAudioSettings(p.audio),
          keyBindings: {
            ...DEFAULT_KEY_BINDINGS,
            ...(p.keyBindings ?? {}),
          },
          drivingOptions: {
            ...DEFAULT_DRIVING_OPTIONS,
            ...(p.drivingOptions ?? {}),
          },
          cameraSettings: {
            ...DEFAULT_CAMERA_SETTINGS,
            ...(p.cameraSettings ?? {}),
          },
          mirrorSettings: {
            ...DEFAULT_MIRROR_SETTINGS,
            ...(p.mirrorSettings ?? {}),
          },
          weatherPreferences: {
            ...DEFAULT_WEATHER_PREFERENCES,
            ...(p.weatherPreferences ?? {}),
          },
          trafficSettings: {
            ...DEFAULT_TRAFFIC_SETTINGS,
            ...(p.trafficSettings ?? {}),
          },
          cargoPreset: p.cargoPreset ?? current.cargoPreset,
        };
      },
    },
  ),
);
