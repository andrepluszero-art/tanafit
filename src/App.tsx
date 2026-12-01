import { lazy, Suspense } from 'react';

import { AppShell } from '@/app/AppShell';
import { LoadErrorScreen, LoadingScreen } from '@/app/StatusScreens';
import { PlanScreen } from '@/features/plan/PlanScreen';
import type { Route } from '@/lib/router';
import { useAppStore } from '@/store';

// The plan is the landing screen and ships in the main bundle; the other
// screens are loaded when they are first opened.
const SessionScreen = lazy(() =>
  import('@/features/session/SessionScreen').then((m) => ({ default: m.SessionScreen })),
);
const CardioScreen = lazy(() =>
  import('@/features/cardio/CardioScreen').then((m) => ({ default: m.CardioScreen })),
);
const ProgressScreen = lazy(() =>
  import('@/features/progress/ProgressScreen').then((m) => ({ default: m.ProgressScreen })),
);
const ExercisesScreen = lazy(() =>
  import('@/features/exercises/ExercisesScreen').then((m) => ({ default: m.ExercisesScreen })),
);
const BodyScreen = lazy(() =>
  import('@/features/body/BodyScreen').then((m) => ({ default: m.BodyScreen })),
);
const SettingsScreen = lazy(() =>
  import('@/features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })),
);

const PlanEditorScreen = lazy(() =>
  import('@/features/editor/PlanEditorScreen').then((m) => ({ default: m.PlanEditorScreen })),
);

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'plan':
      return <PlanScreen />;
    case 'session':
      return <SessionScreen sessionId={route.sessionId} />;
    case 'cardio':
      return <CardioScreen />;
    case 'progress':
      return <ProgressScreen />;
    case 'exercises':
      return <ExercisesScreen mode={route.mode} muscle={route.muscle} />;
    case 'body':
      return <BodyScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'schede':
      return <PlanEditorScreen />;
  }
}

export function App() {
  const status = useAppStore((store) => store.status);
  const loadError = useAppStore((store) => store.loadError);

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'error') return <LoadErrorScreen message={loadError} />;
  return (
    <AppShell>
      {(route) => (
        <Suspense fallback={null}>
          <Screen route={route} />
        </Suspense>
      )}
    </AppShell>
  );
}
