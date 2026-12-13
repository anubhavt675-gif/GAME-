import { getSharedAudioManager } from '@audio/AudioManager';
import { TRAFFIC_DENSITY_ORDER } from '@gameplay/traffic/TrafficConfig';
import { GRAPHICS_TIER_ORDER, GRAPHICS_TIER_SPECS } from '@optimization/QualityManager';
import { CARGO_PRESETS, type CargoPresetId } from '@physics/vehicle/VehiclePhysicsConfig';
import { useGameStore } from '@stores/useGameStore';
import type { GraphicsTier } from '@/types/graphics';
import type { MirrorQualitySetting } from '@vehicles/interior/MirrorSystem';
import { TIME_OF_DAY_PRESETS, TIME_SPEED_MULTIPLIERS } from '@world/time/TimeOfDayConfig';
import { formatHour24 } from '@world/time/DayNightCycle';
import { WEATHER_MODE_ORDER, WEATHER_MODE_PROFILES } from '@world/weather/WeatherConfig';
import type { WeatherMode } from '@world/weather/WeatherTypes';

interface SettingsModalProps {
  onClose: () => void;
}

const CARGO_ORDER: CargoPresetId[] = ['empty', 'light', 'medium', 'heavy'];

export function SettingsModal({ onClose }: SettingsModalProps) {
  const graphicsTier = useGameStore((s) => s.graphicsTier);
  const autoQuality = useGameStore((s) => s.autoQuality);
  const audio = useGameStore((s) => s.audio);
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const showPerfPanel = useGameStore((s) => s.showPerfPanel);
  const drivingOptions = useGameStore((s) => s.drivingOptions);
  const cargoPreset = useGameStore((s) => s.cargoPreset);
  const cameraSettings = useGameStore((s) => s.cameraSettings);
  const mirrorSettings = useGameStore((s) => s.mirrorSettings);
  const hudVisible = useGameStore((s) => s.hudVisible);
  const cockpitMinimalHud = useGameStore((s) => s.cockpitMinimalHud);
  const touchSteeringStyle = useGameStore((s) => s.touchSteeringStyle);
  const touchSensitivity = useGameStore((s) => s.touchSensitivity);
  const forceTouchControls = useGameStore((s) => s.forceTouchControls);
  const weatherPreferences = useGameStore((s) => s.weatherPreferences);
  const trafficSettings = useGameStore((s) => s.trafficSettings);

  const setGraphicsTier = useGameStore((s) => s.setGraphicsTier);
  const setAutoQuality = useGameStore((s) => s.setAutoQuality);
  const setAudioSettings = useGameStore((s) => s.setAudioSettings);
  const setShowPhysicsDebug = useGameStore((s) => s.setShowPhysicsDebug);
  const setShowPerfPanel = useGameStore((s) => s.setShowPerfPanel);
  const setDrivingOptions = useGameStore((s) => s.setDrivingOptions);
  const setCargoPreset = useGameStore((s) => s.setCargoPreset);
  const setCameraSettings = useGameStore((s) => s.setCameraSettings);
  const setMirrorSettings = useGameStore((s) => s.setMirrorSettings);
  const setHudVisible = useGameStore((s) => s.setHudVisible);
  const setCockpitMinimalHud = useGameStore((s) => s.setCockpitMinimalHud);
  const setTouchSteeringStyle = useGameStore((s) => s.setTouchSteeringStyle);
  const setTouchSensitivity = useGameStore((s) => s.setTouchSensitivity);
  const setForceTouchControls = useGameStore((s) => s.setForceTouchControls);
  const setWeatherPreferences = useGameStore((s) => s.setWeatherPreferences);
  const setTrafficSettings = useGameStore((s) => s.setTrafficSettings);

  const handleSelectTier = (tier: GraphicsTier): void => {
    setGraphicsTier(tier, true);
  };

  const handleSelectAuto = (): void => {
    setAutoQuality(true);
  };

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Settings</h2>
          <button type="button" className="panel-close-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <span>Graphics Quality Preset</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
              {autoQuality
                ? `AUTO (Intel Arc) · ${GRAPHICS_TIER_SPECS[graphicsTier].shortLabel}`
                : GRAPHICS_TIER_SPECS[graphicsTier].label}
            </span>
          </div>
          <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button
              type="button"
              className={`preset-btn ${autoQuality ? 'preset-btn--active' : ''}`}
              onClick={handleSelectAuto}
            >
              AUTO
            </button>
            {GRAPHICS_TIER_ORDER.map((tier) => (
              <button
                key={tier}
                type="button"
                className={`preset-btn ${!autoQuality && graphicsTier === tier ? 'preset-btn--active' : ''}`}
                onClick={() => handleSelectTier(tier)}
              >
                {GRAPHICS_TIER_SPECS[tier].shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <span>Developer Performance Panel [F8]</span>
          <button
            type="button"
            className={`key-cap-btn ${showPerfPanel ? 'key-cap-btn--listening' : ''}`}
            onClick={() => setShowPerfPanel(!showPerfPanel)}
          >
            {showPerfPanel ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="toggle-row" style={{ marginBottom: 18 }}>
          <span>Physics Collider Debug Wireframes</span>
          <button
            type="button"
            className={`key-cap-btn ${showPhysicsDebug ? 'key-cap-btn--listening' : ''}`}
            onClick={() => setShowPhysicsDebug(!showPhysicsDebug)}
          >
            {showPhysicsDebug ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <span>Transmission Mode</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
              {drivingOptions.transmission === 'automatic' ? 'Automatic (6-Spd)' : 'Manual (Q / T)'}
            </span>
          </div>
          <div className="preset-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {(['automatic', 'manual'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`preset-btn ${drivingOptions.transmission === mode ? 'preset-btn--active' : ''}`}
                onClick={() => setDrivingOptions({ transmission: mode })}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <div className="form-label-row">
            <span>Cargo Load Preset</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
              {(CARGO_PRESETS[cargoPreset].massKg / 1000).toFixed(1)} t payload
            </span>
          </div>
          <div className="preset-grid">
            {CARGO_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={`preset-btn ${cargoPreset === id ? 'preset-btn--active' : ''}`}
                onClick={() => setCargoPreset(id)}
              >
                {CARGO_PRESETS[id].label.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-row">
          <span>Hill-Start Assist</span>
          <button
            type="button"
            className={`key-cap-btn ${drivingOptions.hillStartAssist ? 'key-cap-btn--listening' : ''}`}
            onClick={() => setDrivingOptions({ hillStartAssist: !drivingOptions.hillStartAssist })}
          >
            {drivingOptions.hillStartAssist ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="toggle-row">
          <span>ABS &amp; Traction Stability</span>
          <button
            type="button"
            className={`key-cap-btn ${drivingOptions.absAssist ? 'key-cap-btn--listening' : ''}`}
            onClick={() =>
              setDrivingOptions({
                absAssist: !drivingOptions.absAssist,
                tractionAssist: !drivingOptions.absAssist,
              })
            }
          >
            {drivingOptions.absAssist ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="toggle-row">
          <span>Engine Stall Difficulty</span>
          <button
            type="button"
            className={`key-cap-btn ${drivingOptions.stallEnabled ? 'key-cap-btn--listening' : ''}`}
            onClick={() => setDrivingOptions({ stallEnabled: !drivingOptions.stallEnabled })}
          >
            {drivingOptions.stallEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="toggle-row" style={{ marginBottom: 18 }}>
          <span>Fuel Consumption Simulation</span>
          <button
            type="button"
            className={`key-cap-btn ${drivingOptions.fuelEnabled ? 'key-cap-btn--listening' : ''}`}
            onClick={() => setDrivingOptions({ fuelEnabled: !drivingOptions.fuelEnabled })}
          >
            {drivingOptions.fuelEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div className="form-label-row" style={{ marginBottom: 10 }}>
            <span style={{ color: 'var(--accent-ochre)', fontWeight: 600 }}>
              AUDIO MIXER &amp; ACOUSTICS
            </span>
          </div>

          {(
            [
              { key: 'master', label: 'Master Volume' },
              { key: 'engine', label: 'Diesel Engine' },
              { key: 'effects', label: 'Vehicle Effects (Brakes, Horn, Tyres)' },
              { key: 'environment', label: 'Mountain Environment & Wind' },
              { key: 'weather', label: 'Weather, Rain & Thunder' },
              { key: 'traffic', label: 'AI Traffic Audio' },
              { key: 'music', label: 'Menu Music' },
              { key: 'ui', label: 'Interface Sound Effects' },
            ] as const
          ).map((slider) => (
            <div className="form-group" key={slider.key}>
              <div className="form-label-row">
                <span>{slider.label}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {Math.round(audio[slider.key] * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio[slider.key]}
                aria-label={slider.label}
                onChange={(e) => setAudioSettings({ [slider.key]: Number(e.target.value) })}
                className="range-input"
              />
            </div>
          ))}

          <div className="form-group">
            <div className="form-label-row">
              <span>Truck Horn Style</span>
            </div>
            <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {(
                [
                  { id: 'air', label: 'INDIAN AIR HORN' },
                  { id: 'city', label: 'ELECTRIC HORN' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`preset-btn ${audio.hornStyle === opt.id ? 'preset-btn--active' : ''}`}
                  onClick={() => {
                    getSharedAudioManager().playUi('toggle');
                    setAudioSettings({ hornStyle: opt.id });
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="toggle-row">
            <span>Cockpit Interior Acoustic Filter</span>
            <button
              type="button"
              className={`key-cap-btn ${audio.interiorEffects ? 'key-cap-btn--listening' : ''}`}
              onClick={() => {
                getSharedAudioManager().playUi('toggle');
                setAudioSettings({ interiorEffects: !audio.interiorEffects });
              }}
            >
              {audio.interiorEffects ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="toggle-row">
            <span>Spatial 3D Audio</span>
            <button
              type="button"
              className={`key-cap-btn ${audio.spatialAudio ? 'key-cap-btn--listening' : ''}`}
              onClick={() => {
                getSharedAudioManager().playUi('toggle');
                setAudioSettings({ spatialAudio: !audio.spatialAudio });
              }}
            >
              {audio.spatialAudio ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="toggle-row" style={{ borderBottom: 'none' }}>
            <span>Mute All Audio</span>
            <button
              type="button"
              className={`key-cap-btn ${audio.muted ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setAudioSettings({ muted: !audio.muted })}
            >
              {audio.muted ? 'MUTED' : 'ACTIVE'}
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div className="form-label-row" style={{ marginBottom: 10 }}>
            <span style={{ color: 'var(--accent-ochre)', fontWeight: 600 }}>
              CAMERA, COCKPIT &amp; HUD
            </span>
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Default Driving Camera</span>
            </div>
            <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {(
                [
                  { id: 'chase', label: 'CHASE' },
                  { id: 'cockpit', label: 'COCKPIT' },
                  { id: 'hood', label: 'BONNET' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`preset-btn ${cameraSettings.defaultMode === opt.id ? 'preset-btn--active' : ''}`}
                  onClick={() => setCameraSettings({ defaultMode: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Camera Field of View (FOV)</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {Math.round(cameraSettings.fov)}°
              </span>
            </div>
            <input
              type="range"
              min={45}
              max={75}
              step={1}
              value={cameraSettings.fov}
              onChange={(e) => setCameraSettings({ fov: Number(e.target.value) })}
              className="range-input"
            />
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Look &amp; Orbit Sensitivity</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {cameraSettings.sensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={cameraSettings.sensitivity}
              onChange={(e) => setCameraSettings({ sensitivity: Number(e.target.value) })}
              className="range-input"
            />
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Chase Camera Distance</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {cameraSettings.chaseDistance.toFixed(1)} m
              </span>
            </div>
            <input
              type="range"
              min={9.5}
              max={22.0}
              step={0.5}
              value={cameraSettings.chaseDistance}
              onChange={(e) => setCameraSettings({ chaseDistance: Number(e.target.value) })}
              className="range-input"
            />
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Cabin Vibration Intensity</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {Math.round(cameraSettings.shakeIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={cameraSettings.shakeIntensity}
              onChange={(e) => setCameraSettings({ shakeIntensity: Number(e.target.value) })}
              className="range-input"
            />
          </div>

          <div className="toggle-row">
            <span>Cockpit Head Inertia</span>
            <button
              type="button"
              className={`key-cap-btn ${cameraSettings.headMovement ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setCameraSettings({ headMovement: !cameraSettings.headMovement })}
            >
              {cameraSettings.headMovement ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="toggle-row">
            <span>Auto-Recenter Look &amp; Orbit</span>
            <button
              type="button"
              className={`key-cap-btn ${cameraSettings.autoRecenter ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setCameraSettings({ autoRecenter: !cameraSettings.autoRecenter })}
            >
              {cameraSettings.autoRecenter ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="toggle-row">
            <span>Invert Camera Pitch (Look Y)</span>
            <button
              type="button"
              className={`key-cap-btn ${cameraSettings.invertLook ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setCameraSettings({ invertLook: !cameraSettings.invertLook })}
            >
              {cameraSettings.invertLook ? 'INVERTED' : 'NORMAL'}
            </button>
          </div>

          <div className="form-group" style={{ marginTop: 14 }}>
            <div className="form-label-row">
              <span>Cockpit Mirror Quality</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {mirrorSettings.quality}
              </span>
            </div>
            <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
              {(['AUTO', 'HIGH', 'MEDIUM', 'LOW', 'OFF'] as MirrorQualitySetting[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`preset-btn ${mirrorSettings.quality === q ? 'preset-btn--active' : ''}`}
                  onClick={() => setMirrorSettings({ enabled: q !== 'OFF', quality: q })}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="toggle-row">
            <span>Minimal HUD Inside Cockpit</span>
            <button
              type="button"
              className={`key-cap-btn ${cockpitMinimalHud ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setCockpitMinimalHud(!cockpitMinimalHud)}
            >
              {cockpitMinimalHud ? 'MINIMAL' : 'FULL'}
            </button>
          </div>

          <div className="toggle-row">
            <span>Show Driving HUD</span>
            <button
              type="button"
              className={`key-cap-btn ${hudVisible ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setHudVisible(!hudVisible)}
            >
              {hudVisible ? 'VISIBLE' : 'HIDDEN'}
            </button>
          </div>

          <div className="form-group" style={{ marginTop: 14 }}>
            <div className="form-label-row">
              <span>Mobile Touch Steering</span>
            </div>
            <div className="preset-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {(
                [
                  { id: 'buttons', label: 'ARROWS' },
                  { id: 'wheel', label: 'WHEEL' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`preset-btn ${touchSteeringStyle === opt.id ? 'preset-btn--active' : ''}`}
                  onClick={() => setTouchSteeringStyle(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <span>Touch Steering Sensitivity</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {touchSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.1}
              value={touchSensitivity}
              onChange={(e) => setTouchSensitivity(Number(e.target.value))}
              className="range-input"
            />
          </div>

          <div className="toggle-row" style={{ borderBottom: 'none' }}>
            <span>Always Show On-Screen Touch Controls</span>
            <button
              type="button"
              className={`key-cap-btn ${forceTouchControls ? 'key-cap-btn--listening' : ''}`}
              onClick={() => setForceTouchControls(!forceTouchControls)}
            >
              {forceTouchControls ? 'ON' : 'AUTO'}
            </button>
          </div>

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="menu-eyebrow" style={{ marginBottom: 10 }}>
              Weather &amp; Day-Night Environment
            </div>

            <div className="toggle-row">
              <span>Automatic Weather Progression</span>
              <button
                type="button"
                className={`key-cap-btn ${weatherPreferences.autoWeather ? 'key-cap-btn--listening' : ''}`}
                onClick={() =>
                  setWeatherPreferences({ autoWeather: !weatherPreferences.autoWeather })
                }
              >
                {weatherPreferences.autoWeather ? 'AUTO' : 'MANUAL'}
              </button>
            </div>

            <div className="form-group" style={{ marginTop: 10 }}>
              <div className="form-label-row">
                <span>Weather Condition Preset</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {WEATHER_MODE_PROFILES[weatherPreferences.manualWeatherMode].label}
                </span>
              </div>
              <select
                aria-label="Weather Condition"
                className="hud-select"
                style={{ width: '100%', padding: '7px 10px' }}
                value={weatherPreferences.manualWeatherMode}
                onChange={(e) =>
                  setWeatherPreferences({
                    autoWeather: false,
                    manualWeatherMode: e.target.value as WeatherMode,
                  })
                }
              >
                {WEATHER_MODE_ORDER.map((mode) => (
                  <option key={mode} value={mode}>
                    {WEATHER_MODE_PROFILES[mode].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <div className="form-label-row">
                <span>Time of Day</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {formatHour24(weatherPreferences.timeOfDayHours)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={23.95}
                step={0.25}
                value={weatherPreferences.timeOfDayHours}
                onChange={(e) => setWeatherPreferences({ timeOfDayHours: Number(e.target.value) })}
                className="range-input"
              />
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginTop: 8,
                }}
              >
                {TIME_OF_DAY_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${Math.abs(weatherPreferences.timeOfDayHours - p.hour24) < 0.35 ? 'preset-btn--active' : ''}`}
                    style={{ fontSize: 10, padding: '4px 7px' }}
                    onClick={() => setWeatherPreferences({ timeOfDayHours: p.hour24 })}
                  >
                    {p.formattedTime}
                  </button>
                ))}
              </div>
            </div>

            <div className="toggle-row">
              <span>Continuous Day-Night Cycle</span>
              <button
                type="button"
                className={`key-cap-btn ${weatherPreferences.cycleTimeOfDay ? 'key-cap-btn--listening' : ''}`}
                onClick={() =>
                  setWeatherPreferences({ cycleTimeOfDay: !weatherPreferences.cycleTimeOfDay })
                }
              >
                {weatherPreferences.cycleTimeOfDay ? 'ON' : 'PAUSED'}
              </button>
            </div>

            <div className="form-group" style={{ marginTop: 10 }}>
              <div className="form-label-row">
                <span>Day-Night Time Speed</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {weatherPreferences.timeSpeedMultiplier}x
                </span>
              </div>
              <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
                {TIME_SPEED_MULTIPLIERS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`preset-btn ${weatherPreferences.timeSpeedMultiplier === spd ? 'preset-btn--active' : ''}`}
                    onClick={() => setWeatherPreferences({ timeSpeedMultiplier: spd })}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {(
              [
                { key: 'rainScale', label: 'Rain Intensity Scale' },
                { key: 'snowScale', label: 'Snowfall Intensity Scale' },
                { key: 'fogScale', label: 'Mountain Fog Intensity' },
                { key: 'windScale', label: 'Wind Force Intensity' },
              ] as const
            ).map((row) => (
              <div className="form-group" key={row.key}>
                <div className="form-label-row">
                  <span>{row.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                    {Math.round(weatherPreferences[row.key] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.4}
                  step={0.1}
                  value={weatherPreferences[row.key]}
                  onChange={(e) => setWeatherPreferences({ [row.key]: Number(e.target.value) })}
                  className="range-input"
                />
              </div>
            ))}

            <div className="toggle-row">
              <span>Thunderstorm Lightning Flashes</span>
              <button
                type="button"
                className={`key-cap-btn ${weatherPreferences.lightningEnabled ? 'key-cap-btn--listening' : ''}`}
                onClick={() =>
                  setWeatherPreferences({
                    lightningEnabled: !weatherPreferences.lightningEnabled,
                  })
                }
              >
                {weatherPreferences.lightningEnabled ? 'ON' : 'REDUCED'}
              </button>
            </div>

            <div className="toggle-row" style={{ borderBottom: 'none' }}>
              <span>Cockpit Windshield Rain Effects</span>
              <button
                type="button"
                className={`key-cap-btn ${weatherPreferences.windshieldEffectsEnabled ? 'key-cap-btn--listening' : ''}`}
                onClick={() =>
                  setWeatherPreferences({
                    windshieldEffectsEnabled: !weatherPreferences.windshieldEffectsEnabled,
                  })
                }
              >
                {weatherPreferences.windshieldEffectsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="menu-eyebrow" style={{ marginBottom: 10 }}>
              AI Highway Traffic
            </div>

            <div className="toggle-row">
              <span>AI Traffic Simulation</span>
              <button
                type="button"
                className={`key-cap-btn ${trafficSettings.enabled ? 'key-cap-btn--listening' : ''}`}
                onClick={() => setTrafficSettings({ enabled: !trafficSettings.enabled })}
              >
                {trafficSettings.enabled ? 'ENABLED' : 'OFF'}
              </button>
            </div>

            <div className="form-group" style={{ marginTop: 10 }}>
              <div className="form-label-row">
                <span>Traffic Density</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {trafficSettings.density}
                </span>
              </div>
              <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                {TRAFFIC_DENSITY_ORDER.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`preset-btn ${trafficSettings.density === d ? 'preset-btn--active' : ''}`}
                    onClick={() => setTrafficSettings({ density: d, enabled: d !== 'OFF' })}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <div className="form-label-row">
                <span>AI Vehicle Detail</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {trafficSettings.vehicleDetail}
                </span>
              </div>
              <div className="preset-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {(['LOW', 'MEDIUM', 'HIGH'] as const).map((det) => (
                  <button
                    key={det}
                    type="button"
                    className={`preset-btn ${trafficSettings.vehicleDetail === det ? 'preset-btn--active' : ''}`}
                    onClick={() => setTrafficSettings({ vehicleDetail: det })}
                  >
                    {det}
                  </button>
                ))}
              </div>
            </div>

            <div className="toggle-row" style={{ borderBottom: 'none' }}>
              <span>AI Vehicle Night Headlights</span>
              <button
                type="button"
                className={`key-cap-btn ${trafficSettings.headlightsEnabled ? 'key-cap-btn--listening' : ''}`}
                onClick={() =>
                  setTrafficSettings({ headlightsEnabled: !trafficSettings.headlightsEnabled })
                }
              >
                {trafficSettings.headlightsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
