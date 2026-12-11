import type { TimeOfDayPreset } from './TimeOfDayTypes';

/**
 * Default time-of-day presets for Himalayan Truck Simulator 3D.
 * One virtual 24h cycle at 1x speed runs over 24 real-time minutes (1 min/hr).
 */
export const TIME_OF_DAY_PRESETS: readonly TimeOfDayPreset[] = [
  { id: 'earlyMorning', label: 'Early Morning', hour24: 5.5, formattedTime: '05:30' },
  { id: 'sunrise', label: 'Sunrise', hour24: 7.0, formattedTime: '07:00' },
  { id: 'midday', label: 'Midday', hour24: 12.0, formattedTime: '12:00' },
  { id: 'afternoon', label: 'Afternoon', hour24: 16.0, formattedTime: '16:00' },
  { id: 'sunset', label: 'Sunset', hour24: 18.0, formattedTime: '18:00' },
  { id: 'night', label: 'Night', hour24: 21.0, formattedTime: '21:00' },
  { id: 'midnight', label: 'Midnight', hour24: 0.0, formattedTime: '00:00' },
];

export const TIME_SPEED_MULTIPLIERS = [0, 0.5, 1, 4, 12, 30] as const;

export const DEFAULT_DAY_DURATION_SECONDS = 1440; // 24 real-world minutes at 1x speed (1 min = 1 game hour)
export const DEFAULT_START_HOUR = 15.25; // Crisp late-afternoon Himalayan daylight matching Phase 08 baseline
