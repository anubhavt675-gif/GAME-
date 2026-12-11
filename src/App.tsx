import { Suspense, lazy } from 'react';
import { ErrorBoundary } from '@components/ErrorBoundary';
import { LoadingOverlay } from '@components/LoadingOverlay';
import { MainMenuScreen } from '@screens/MainMenuScreen';
import { useGameStore } from '@stores/useGameStore';

const GameplayScreen = lazy(() =>
  import('@screens/GameplayScreen').then((m) => ({ default: m.GameplayScreen })),
);

export function App() {
  const status = useGameStore((s) => s.status);

  return (
    <ErrorBoundary>
      {status === 'menu' ? (
        <MainMenuScreen />
      ) : (
        <Suspense fallback={<LoadingOverlay ratio={0.1} label="Loading simulation module..." />}>
          <GameplayScreen />
        </Suspense>
      )}
    </ErrorBoundary>
  );
}

export default App;
