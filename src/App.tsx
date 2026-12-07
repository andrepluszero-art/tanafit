import { lazy, Suspense, useEffect } from 'react';

import { AppShell } from '@/app/AppShell';
import { LoadErrorScreen, LoadingScreen } from '@/app/StatusScreens';
import { canPlan } from '@/engine';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { PersonProvider } from '@/features/person/PersonProvider';
import { PlanScreen } from '@/features/plan/PlanScreen';
import { navigate, type OnboardingStep, type Route } from '@/lib/router';
import { needsMinorAck, useAppStore } from '@/store';

// The plan is the landing screen and ships in the main bundle; the other
// screens are loaded when they are first opened.
const SessionScreen = lazy(() =>
  import('@/features/session/SessionScreen').then((m) => ({ default: m.SessionScreen })),
);
const WorkoutScreen = lazy(() =>
  import('@/features/workout/WorkoutScreen').then((m) => ({ default: m.WorkoutScreen })),
);
const CardioScreen = lazy(() =>
  import('@/features/cardio/CardioScreen').then((m) => ({ default: m.CardioScreen })),
);
const StretchingScreen = lazy(() =>
  import('@/features/workout/StretchingScreen').then((m) => ({ default: m.StretchingScreen })),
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
const PairWorkoutScreen = lazy(() =>
  import('@/features/pair/PairWorkoutScreen').then((m) => ({ default: m.PairWorkoutScreen })),
);
const SettingsScreen = lazy(() =>
  import('@/features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })),
);
const ProfileScreen = lazy(() =>
  import('@/features/settings/ProfileScreen').then((m) => ({ default: m.ProfileScreen })),
);

const PartnerScreen = lazy(() =>
  import('@/features/settings/PartnerScreen').then((m) => ({ default: m.PartnerScreen })),
);

const EditPlanScreen = lazy(() =>
  import('@/features/settings/EditPlanScreen').then((m) => ({ default: m.EditPlanScreen })),
);

const PlanEditorScreen = lazy(() =>
  import('@/features/editor/PlanEditorScreen').then((m) => ({ default: m.PlanEditorScreen })),
);

/** The first launch of the partner of couple mode; without an active partner there is nothing to set up. */
function PartnerOnboarding({ step }: { step?: OnboardingStep }) {
  const active = useAppStore((store) => !!store.partner && !!store.state.partner?.active);
  useEffect(() => {
    if (!active) navigate({ name: 'profilo' }, { replace: true });
  }, [active]);
  if (!active) return null;
  return (
    <PersonProvider person="p2">
      <OnboardingScreen requested={step} />
    </PersonProvider>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'plan':
      return <PlanScreen />;
    case 'session':
      return <SessionScreen sessionId={route.sessionId} />;
    case 'allenamento':
      return <WorkoutScreen sessionId={route.sessionId} />;
    case 'coppia':
      return <PairWorkoutScreen sessionId={route.sessionId} />;
    case 'cardio':
      return <CardioScreen />;
    case 'stretching':
      return <StretchingScreen />;
    case 'progress':
      return <ProgressScreen />;
    case 'exercises':
      return <ExercisesScreen mode={route.mode} muscle={route.muscle} />;
    case 'body':
      return <BodyScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'profilo':
      return <ProfileScreen />;
    case 'partner':
      return <PartnerScreen />;
    case 'modifica':
      return <EditPlanScreen />;
    case 'schede':
      return <PlanEditorScreen />;
    case 'benvenuto':
      return route.person === 'p2' ? (
        <PartnerOnboarding step={route.step} />
      ) : (
        <OnboardingScreen requested={route.step} />
      );
  }
}

/**
 * Until the age and the test are known (or while the safety questions block the plan) every
 * screen but the settings gives way to the first-launch flow. Settings stay reachable: backup and
 * restore must work for everyone, and so does the light stretching, which a safety flag does not rule out.
 */
function Gate({ route }: { route: Route }) {
  const needsOnboarding = useAppStore(
    (store) =>
      canPlan(store.state) !== 'ok' ||
      store.state.fitnessTest === null ||
      needsMinorAck(store.state),
  );
  // Light stretching is open during the first launch only to who the safety questions keep from
  // the plan, once the age is known and no parent's confirmation is pending.
  const stretchingOpen = useAppStore(
    (store) => canPlan(store.state) === 'safetyBlocked' && !needsMinorAck(store.state),
  );
  const redirect =
    needsOnboarding &&
    route.name !== 'benvenuto' &&
    route.name !== 'settings' &&
    !(route.name === 'stretching' && stretchingOpen);
  useEffect(() => {
    if (redirect) navigate({ name: 'benvenuto' }, { replace: true });
  }, [redirect]);
  return <Screen route={redirect ? { name: 'benvenuto' } : route} />;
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
          <Gate route={route} />
        </Suspense>
      )}
    </AppShell>
  );
}
