import { useMemo } from 'react';
import { TouchController } from '@controls/TouchController';
import type { HardwareCapabilities } from '@/types/graphics';
import { detectHardwareCapabilities } from '@utils/webgl';

export interface DeviceCapabilitiesInfo {
  hardware: HardwareCapabilities;
  isTouchDevice: boolean;
}

export function useDeviceCapabilities(): DeviceCapabilitiesInfo {
  return useMemo(
    () => ({
      hardware: detectHardwareCapabilities(),
      isTouchDevice: TouchController.isTouchSupported(),
    }),
    [],
  );
}
