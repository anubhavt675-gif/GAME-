import { useCallback, useEffect, useState } from 'react';

export function useFullscreen() {
  const isSupported =
    typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );

  useEffect(() => {
    const onChange = (): void => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (!isSupported) return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen if invoked outside direct user gesture
    }
  }, [isSupported]);

  return { isFullscreen, isSupported, toggleFullscreen };
}
